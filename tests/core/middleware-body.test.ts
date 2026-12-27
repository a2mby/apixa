import { defineApi, SchemaValidationError, type ApiRequest } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeTransport } from "../helpers/fake-transport.js";

type Hook = (request: ApiRequest) => unknown;

/** A client whose `create` body schema counts its runs, and the bodies that reach the transport. */
function setup(hooks: Hook[], options: { edition?: "next"; at?: "body" | "input" } = {}) {
  const sent: unknown[] = [];
  const runs: unknown[] = [];
  const Input = z.object({
    name: z.string().min(2),
    nick: z.string().optional(),
    age: z.number().nullable(),
  });
  const counted = {
    "~standard": {
      ...Input["~standard"],
      validate: (value: unknown) => {
        runs.push(value);
        return Input["~standard"].validate(value);
      },
    },
  } as unknown as typeof Input;
  const at = options.at ?? "body";
  const api = defineApi({
    baseURL: "https://x.dev",
    ...(options.edition ? { edition: options.edition } : {}),
    middleware: { onRequest: hooks },
    transport: createFakeTransport((request) => {
      sent.push(request.body && JSON.parse(request.body as string));
      return { body: { id: "1" } };
    }),
    resources: {
      users: {
        path: "/users",
        ...(at === "input" ? { schema: { input: counted } } : {}),
        operations: { create: at === "body" ? { schema: { body: counted } } : true },
      },
    },
  } as never) as unknown as { users: { create(body: unknown): Promise<unknown> } };
  return { create: (body: unknown) => api.users.create(body), sent, runs };
}
const valid = { name: "Ada", age: null };
const failure = (call: Promise<unknown>) =>
  call.then(
    () => undefined,
    (error: unknown) => error,
  );

/** The two places a body schema can stand, and whether each checks what middleware returns (#235). */
const placements = [
  ["schema.body", { at: "body" }, true],
  ["schema.body in edition next", { at: "body", edition: "next" }, true],
  ["schema.input", { at: "input" }, false],
  ["schema.input in edition next", { at: "input", edition: "next" }, true],
] as const;

describe.each(placements)(
  "a body that middleware replaces: %s",
  (_, options, checksReplacement) => {
    it("an unchanged body is validated once and sent as parsed", async () => {
      const { create, sent, runs } = setup([() => undefined, (request) => request], options);
      await create({ ...valid, unknown: 1 });
      expect(runs).toHaveLength(1);
      expect(sent).toEqual([valid]);
    });

    it("an invalid body fails before any middleware runs", async () => {
      let ran = false;
      const { create, sent } = setup([() => void (ran = true)], options);
      expect(await failure(create({ name: "A", age: null }))).toBeInstanceOf(SchemaValidationError);
      expect([ran, sent]).toEqual([false, []]);
    });

    it("a valid replacement is sent, after one more validation", async () => {
      const { create, sent, runs } = setup(
        [(request) => ({ ...request, body: { name: "Grace", age: 7, nick: "G" } })],
        options,
      );
      await create(valid);
      expect(sent).toEqual([{ name: "Grace", age: 7, nick: "G" }]);
      expect(runs).toHaveLength(checksReplacement ? 2 : 1);
    });

    it.each([
      ["replaced", (request: ApiRequest) => ({ ...request, body: { name: "A", age: null } })],
      ["changed in place", (request: ApiRequest) => void ((request.body as any).name = "A")],
      [
        "replaced later",
        async (request: ApiRequest) => ({ ...request, body: { name: 1, age: 1 } }),
      ],
      ["removed", (request: ApiRequest) => ({ ...request, body: undefined })],
      [
        "without a required nullable field",
        (request: ApiRequest) => ({ ...request, body: { name: "Ada" } }),
      ],
    ])("an invalid body (%s) never reaches the transport where it is checked", async (__, hook) => {
      const { create, sent } = setup([hook], options);
      const error = await failure(create(valid));
      if (!checksReplacement) return expect(sent).toHaveLength(1);
      expect(error).toBeInstanceOf(SchemaValidationError);
      expect((error as Error).message).toContain("users.create");
      expect(sent).toEqual([]);
    });

    it("several hooks each see the last body, and only the result is validated", async () => {
      const { create, sent, runs } = setup(
        [
          async (request) => ({ ...request, body: { ...(request.body as object), name: "x" } }),
          (request) => {
            expect((request.body as { name: string }).name).toBe("x");
            return { ...request, body: { ...(request.body as object), name: "Final" } };
          },
        ],
        options,
      );
      await create(valid);
      expect(sent).toEqual([{ name: "Final", age: null }]);
      expect(runs).toHaveLength(checksReplacement ? 2 : 1);
    });

    it("an error thrown by a hook is the error of the call", async () => {
      const { create, sent } = setup([() => Promise.reject(new RangeError("no"))], options);
      expect(await failure(create(valid))).toMatchObject({ name: "RangeError", message: "no" });
      expect(sent).toEqual([]);
    });
  },
);

describe("a schema that changes its input", () => {
  const create = async (body: z.ZodType, hook: Hook) => {
    const sent: unknown[] = [];
    const api = defineApi({
      baseURL: "https://x.dev",
      middleware: { onRequest: [hook] },
      transport: createFakeTransport((request) => {
        sent.push(request.body && JSON.parse(request.body as string));
        return { body: { id: "1" } };
      }),
      resources: { users: { path: "/users", operations: { create: { schema: { body } } } } },
    } as never) as unknown as { users: { create(body: unknown): Promise<unknown> } };
    const error = await failure(api.users.create({ age: "7" }));
    return { sent, error };
  };
  const Text = z.object({ age: z.string().transform(Number), by: z.string().optional() });
  const addBy: Hook = (request) => ({ ...request, body: { ...(request.body as object), by: "m" } });

  it("runs once when no middleware touches the body", async () => {
    expect(await create(Text, () => undefined)).toEqual({ sent: [{ age: 7 }], error: undefined });
  });

  it("must accept its own output when middleware replaces the body", async () => {
    // The replacement is a new input: the parsed 7 is no string, so the call fails instead of sending an unchecked body.
    const { sent, error } = await create(Text, addBy);
    expect([sent, error]).toEqual([[], expect.any(SchemaValidationError)]);
    const Coerced = z.object({ age: z.coerce.number(), by: z.string().optional() });
    expect((await create(Coerced, addBy)).sent).toEqual([{ age: 7, by: "m" }]);
  });
});
