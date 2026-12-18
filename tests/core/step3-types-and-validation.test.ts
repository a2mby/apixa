import {
  defineApi,
  defineApis,
  type ConfigTypeError,
  type TransferEvent,
  type TransferObserver,
} from "@apixa/core";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { createFakeTransport } from "../helpers/fake-transport.js";

const baseURL = "https://api.example.com";

describe("an omitted query validates as {} (F-045)", () => {
  function client(query: unknown) {
    const calls: string[] = [];
    const transport = createFakeTransport((request) => {
      calls.push(request.url);
      return { status: 200, body: { ok: 1 } };
    });
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        usage: {
          path: "/usage",
          operations: { preset: [], get: { method: "GET", path: "", schema: { query } } },
        },
      },
    } as never) as unknown as { usage: { get(options?: unknown): Promise<unknown> } };
    return { api, calls };
  }

  it("sends a call without query when every field is optional", async () => {
    const { api, calls } = client(z.object({ metric: z.string().optional() }));
    await expect(api.usage.get()).resolves.toEqual({ ok: 1 });
    expect(calls).toEqual([`${baseURL}/usage`]);
  });

  it("keeps defaults of an all-optional schema", async () => {
    const { api, calls } = client(z.object({ unit: z.string().default("kb") }));
    await api.usage.get();
    expect(calls).toEqual([`${baseURL}/usage?unit=kb`]);
  });

  it("still rejects an omitted query when a field is required, naming the field", async () => {
    const { api, calls } = client(z.object({ metric: z.string() }));
    const error = (await api.usage.get().catch((e: unknown) => e)) as {
      name: string;
      phase: string;
      issues: { path?: unknown }[];
    };
    expect(error).toMatchObject({ name: "SchemaValidationError", phase: "query" });
    expect(JSON.stringify(error.issues[0]?.path)).toContain("metric");
    expect(calls).toEqual([]);
  });

  it("keeps the result of a schema that accepts undefined itself", async () => {
    const { api, calls } = client(z.object({ metric: z.string() }).optional());
    await api.usage.get();
    expect(calls).toEqual([`${baseURL}/usage`]);
  });
});

describe("TransferObserver accepts any return (F-029)", () => {
  it("accepts a concise arrow that returns a value", () => {
    const phases: string[] = [];
    const observer: TransferObserver = (event) => phases.push(event.phase);
    observer({ phase: "start" } as TransferEvent);
    expect(phases).toEqual(["start"]);
    expectTypeOf<ReturnType<TransferObserver>>().toBeUnknown();
  });
});

describe("settings.middleware in defineApis is contextually typed (F-044)", () => {
  it("types inline hooks like defineApi({ middleware })", async () => {
    const seen: string[] = [];
    const transport = createFakeTransport(() => ({ status: 200, body: [] }));
    const apis = defineApis(
      {
        a: { baseURL: "http://a.test", transport, resources: { x: { path: "/x" } } },
        b: { baseURL: "http://b.test", transport, resources: { y: { path: "/y" } } },
      },
      {
        settings: {
          middleware: {
            onAttempt: [
              ({ request }) => {
                expectTypeOf(request.url).toBeString();
                seen.push(request.url);
              },
            ],
          },
        },
      },
    );
    await apis.a.x.getAll();
    await apis.b.y.getAll();
    expect(seen).toEqual(["http://a.test/x", "http://b.test/y"]);
  });

  it("keeps validation.strict working through the same parameter", () => {
    const transport = createFakeTransport(() => ({ status: 200, body: [] }));
    const apis = defineApis(
      { a: { baseURL: "http://a.test", transport, resources: { x: { path: "/x" } } } },
      { settings: { validation: { strict: false } } },
    );
    expectTypeOf(apis.a.x.getAll).toBeFunction();
  });
});

describe("a config type error names its reason first (F-003)", () => {
  it("puts the reason in the property name and keeps the old property", () => {
    type E = ConfigTypeError<'Unknown option "schema"'>;
    expectTypeOf<keyof E>().toEqualTypeOf<
      'apixa config error: Unknown option "schema"' | "apixa config error"
    >();
    expectTypeOf<E["apixa config error"]>().toEqualTypeOf<'Unknown option "schema"'>();
  });
});
