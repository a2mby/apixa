// A universal contract describes the WIRE representation. Core validates `schema.*` at fixed pipeline stages, some of which
// see client-shaped (transformed) data. This test records exactly which shape each validator sees, with `transforms` on.
// Finding: no Core change is needed, but a contract-derived schema is only correct for the wire when no key transform is
// configured, so the generator must not emit `transforms` and an app that adds them owns the consequences.
import { defineApi } from "@apixa/core";
import type { StandardSchemaV1 } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";
import { fromJsonSchemaValidator } from "./support/standard-schema-adapter.js";
import * as V from "./generated/validators.mjs";
import { storeConfig } from "./generated/store.api.js";

/** A schema that records the shape it was given and accepts it. */
function spy(seen: unknown[]): StandardSchemaV1 {
  return {
    "~standard": { version: 1, vendor: "spy", validate: (value) => (seen.push(value), { value }) },
  };
}

describe("which shape does each Core schema stage see when `transforms` are configured?", () => {
  const transforms = { request: { keys: "snake_case" }, response: { keys: "camelCase" } } as const;

  it("body/query: CLIENT shape (before the request transform); response: CLIENT shape (after); error: WIRE shape", async () => {
    const seen = {
      body: [] as unknown[],
      query: [] as unknown[],
      response: [] as unknown[],
      error: [] as unknown[],
    };
    let wireBody: unknown;
    let wireUrl = "";
    const transport = createFakeTransport((request) => {
      if (request.method === "POST") wireBody = request.body;
      else wireUrl = request.url;
      return request.method === "POST"
        ? { status: 201, body: { product_id: 1, product_name: "Pen" } }
        : { status: 500, body: { error_code: "E1" } };
    });
    const api = defineApi({
      baseURL: "https://api.test",
      transport,
      transforms,
      resources: {
        items: {
          path: "/items",
          schema: { error: spy(seen.error) },
          operations: {
            preset: [],
            create: { schema: { body: spy(seen.body), response: spy(seen.response) } },
            getAll: { schema: { query: spy(seen.query) } },
          },
        },
      },
    } as never) as never as {
      items: { create(body: unknown): Promise<unknown>; getAll(o: unknown): Promise<unknown> };
    };

    await api.items.create({ productName: "Pen" });
    await api.items.getAll({ query: { minPrice: 2 } }).catch(() => undefined);

    expect(seen.body).toEqual([{ productName: "Pen" }]); // client names
    expect(wireBody).toBe('{"product_name":"Pen"}'); // wire names
    expect(seen.query).toEqual([{ minPrice: 2 }]); // client names
    expect(wireUrl).toContain("min_price=2"); // wire names
    expect(seen.response).toEqual([{ productId: 1, productName: "Pen" }]); // transformed to client names
    expect(seen.error).toEqual([{ errorCode: "E1" }]); // transformed to client names
  });

  it("a wire-shaped contract schema therefore FAILS on the response once a response key transform is on", async () => {
    // The generated contract has camelCase wire names, so simulate a snake_case wire contract by transforming the
    // other way round: the API speaks camelCase on the wire; the app asks Core to convert responses to snake_case.
    const transport = createFakeTransport(() => ({
      body: { id: 7, email: "a@b.co", name: "A", deletedAt: null, role: "admin" },
    }));
    const api = defineApi({
      ...storeConfig,
      transport,
      transforms: { response: { keys: "snake_case" } },
    } as never) as never as { users: { getById(id: number): Promise<unknown> } };
    await expect(api.users.getById(7)).rejects.toMatchObject({ phase: "response" });
  });

  it("without transforms the same schema validates the same payload (wire == client)", async () => {
    const transport = createFakeTransport(() => ({
      body: { id: 7, email: "a@b.co", name: "A", deletedAt: null, role: "admin" },
    }));
    const api = defineApi({ ...storeConfig, transport } as never) as never as {
      users: { getById(id: number): Promise<unknown> };
    };
    await expect(api.users.getById(7)).resolves.toMatchObject({ id: 7 });
    expect(V.User({ id: 7, email: "a@b.co", name: "A", deletedAt: null, role: "admin" })).toBe(
      true,
    );
    expect(fromJsonSchemaValidator(V.User)["~standard"].version).toBe(1);
  });
});
