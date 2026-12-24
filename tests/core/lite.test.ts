import { ConfigError, defineApi as fullDefineApi, HttpError } from "apixa";
import { defineApi, withPlugins } from "apixa/lite";
import { mock, resetMock } from "apixa/plugins/mock";
import { strapi } from "apixa/plugins/presets/strapi";
import { transfers } from "apixa/plugins/transfers";
import { describe, expect, expectTypeOf, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

// F-061 (ADR 014 Tier 2, cluster C11): the same engine with fewer registered capabilities.
const baseURL = "https://api.example.com";
type Item = { id: number; name: string };
const reply = (body: unknown, status = 200) => createFakeTransport(() => ({ status, body }));

describe("apixa/lite", () => {
  it("runs requests with the types and the errors of apixa", async () => {
    const config = { baseURL, transport: reply([{ id: 1, name: "a" }]) };
    const api = defineApi<{ items: Item }>()({
      ...config,
      resources: { items: { path: "/items" } },
    });
    const items = await api.items.getAll();
    expectTypeOf(items).toEqualTypeOf<Item[]>();
    expect(items).toEqual([{ id: 1, name: "a" }]);
    expectTypeOf(defineApi).toEqualTypeOf<typeof fullDefineApi>();
    const failing = defineApi({
      baseURL,
      transport: reply({}, 500),
      resources: { items: { path: "/items", fileFields: ["photo"] } },
    });
    await expect(failing.items.getAll()).rejects.toBeInstanceOf(HttpError);
  });

  it("names the plugin an option needs, when the client is built", () => {
    const build = (resource: object) => () =>
      defineApi({ baseURL, resources: { items: { path: "/items", ...resource } } } as never);
    expect(build({ mock: [] })).toThrow(ConfigError);
    expect(build({ mock: [] })).toThrow(/apixa\/plugins\/mock/);
    expect(build({ fileFields: { photo: { maxSize: 5 } } })).toThrow(/apixa\/plugins\/transfers/);
    expect(build({ fileLimits: { maxFiles: 1 } })).toThrow(/apixa\/plugins\/transfers/);
    expect(
      build({ operations: { create: { transfer: { strategy: "chunked", source: "file" } } } }),
    ).toThrow(/apixa\/plugins\/transfers/);
    expect(build({ paginationConfig: "strapi" })).toThrow(/apixa\/plugins\/presets\/strapi/);
    expect(build({ paginationConfig: "page", fileFields: { photo: { name: "p" } } })).not.toThrow();
  });

  it("gets each capability back from its plugin, and only that one", async () => {
    const mocked = withPlugins(mock)({
      baseURL,
      resources: { items: { path: "/items", mock: [{ id: 1, name: "a" }] } },
    });
    await mocked.items.delete(1);
    expect(await mocked.items.getAll()).toEqual([]);
    resetMock(mocked.items);
    expect(await mocked.items.getAll()).toHaveLength(1);

    const paged = withPlugins(
      mock,
      strapi,
    )({
      baseURL,
      transport: reply({ data: [], meta: { pagination: { total: 0, page: 1, pageSize: 5 } } }),
      resources: { items: { path: "/items", paginationConfig: "strapi" } },
    });
    expect((await paged.items.getAll()).total).toBe(0);
    expect(() =>
      withPlugins(strapi)({
        baseURL,
        resources: { items: { path: "/items", paginationConfig: "laravel" } },
      }),
    ).toThrow(/one of|a preset \(strapi\)/);

    const files = withPlugins(transfers)({
      baseURL,
      transport: reply({}),
      resources: { items: { path: "/items", fileFields: { photo: { maxSize: 1 } } } },
    });
    await expect(files.items.create({ photo: new File(["xx"], "a.png") })).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });
});
