import { ConfigError, ValidationError, defineApi, defineApis } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

// Gate G-5 of the Phase 3 plan (ADR 009 decision 10, ported from the contract spike's probe).
// PRE-1 (#171): a resource or operation named `__proto__`, `constructor` or `prototype` swapped the
// client's prototype or shadowed Object.prototype. PRE-2 (#172): a path-parameter value of `.` or
// `..` became a dot segment the URL parser resolves. PRE-3 (#173): literal substitution is pinned.

const baseURL = "http://x/api";
const UNSAFE = ["__proto__", "constructor", "prototype"] as const;

function recorder() {
  const calls: string[] = [];
  const transport = createFakeTransport((request) => {
    calls.push(request.url);
    return { body: { id: 1 } };
  });
  return { calls, transport };
}

function thrown(build: () => unknown): unknown {
  try {
    build();
  } catch (error) {
    return error;
  }
  return undefined;
}

// JSON.parse makes `__proto__` an own key, as a contract-generated or JSON-loaded config would.
function fromJson(resources: string): unknown {
  return JSON.parse(`{"baseURL":"${baseURL}","resources":${resources}}`);
}

describe("PRE-1: unsafe resource and operation names", () => {
  it.each(UNSAFE)("a resource named %j is a ConfigError in defineApi()", (name) => {
    const config = fromJson(`{"${name}":{"path":"/x"}}`);
    const error = thrown(() => defineApi(config as never));
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toContain(`resources.${name}`);
    expect((error as Error).message).toContain("not allowed");
  });

  it.each(UNSAFE)("an operation named %j is a ConfigError in defineApi()", (name) => {
    const config = fromJson(
      `{"items":{"path":"/items","operations":{"${name}":{"method":"GET","path":"/a"}}}}`,
    );
    const error = thrown(() => defineApi(config as never));
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toContain(`resources.items.operations.${name}`);
  });

  it.each(UNSAFE)("a resource or operation named %j is a ConfigError in defineApis()", (name) => {
    expect(() => defineApis({ main: fromJson(`{"${name}":{"path":"/x"}}`) } as never)).toThrow(
      ConfigError,
    );
    expect(() =>
      defineApis({
        main: fromJson(
          `{"items":{"path":"/items","operations":{"${name}":{"method":"GET","path":"/a"}}}}`,
        ),
      } as never),
    ).toThrow(ConfigError);
  });

  it.each(UNSAFE)("an idKey of %j is a ConfigError, on the resource and on its mock", (name) => {
    for (const resource of [
      `{"path":"/x","idKey":"${name}"}`,
      `{"path":"/x","mock":{"data":[],"idKey":"${name}"}}`,
    ]) {
      const error = thrown(() => defineApi(fromJson(`{"items":${resource}}`) as never));
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as Error).message).toContain("idKey");
      expect((error as Error).message).toContain("not allowed");
    }
  });

  it.each(UNSAFE)("an API named %j is a ConfigError in defineApis()", (name) => {
    const configs = JSON.parse(`{"${name}":{"baseURL":"${baseURL}","resources":{}}}`);
    const error = thrown(() => defineApis(configs as never));
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toContain(name);
  });

  it("a built client keeps its own prototype and every resource key", () => {
    const api = defineApi(fromJson(`{"users":{"path":"/users"}}`) as never) as object;
    expect(Object.getPrototypeOf(api)).toBe(Object.prototype);
    expect(Object.keys(api)).toEqual(["users"]);
  });

  it.each(["proto", "_proto_", "Constructor", "prototypes", "toString"])(
    "the near name %j is accepted",
    (name) => {
      expect(() => defineApi(fromJson(`{"${name}":{"path":"/x"}}`) as never)).not.toThrow();
    },
  );
});

describe("PRE-2: dot-segment path-parameter values", () => {
  function users(mock = false) {
    const { calls, transport } = recorder();
    const api = defineApi({
      baseURL,
      transport,
      resources: {
        users: mock
          ? { path: "/users", mock: { data: [{ id: 1 }] } }
          : {
              path: "/users",
              operations: { preset: ["getById"], posts: { method: "GET", path: "/:id/posts" } },
            },
      },
    } as never) as unknown as {
      users: {
        getById(id: unknown): Promise<unknown>;
        posts(options: { params: Record<string, unknown> }): Promise<unknown>;
      };
    };
    return { api, calls };
  }

  it.each([".", "..", "%2e", "%2E", "%2e%2e", ".%2E", "%2e.", "%2E%2e"])(
    "the value %j is a ValidationError and no request is sent",
    async (value) => {
      const { api, calls } = users();
      const error = await api.users.getById(value).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as Error).message).toContain('"id"');
      expect((error as Error).message).toContain(JSON.stringify(value));
      expect(calls).toHaveLength(0);
    },
  );

  it("a custom operation's path parameter is refused the same way", async () => {
    const { api, calls } = users();
    await expect(api.users.posts({ params: { id: ".." } })).rejects.toBeInstanceOf(ValidationError);
    expect(calls).toHaveLength(0);
  });

  it("a mocked resource refuses it too", async () => {
    const { api } = users(true);
    await expect(api.users.getById("..")).rejects.toBeInstanceOf(ValidationError);
  });

  it.each(["...", ".a", "a.", "v1.2", "..x", "x..", "%2e%2e%2e"])(
    "the value %j is sent, encoded",
    async (value) => {
      const { api, calls } = users();
      await api.users.getById(value);
      expect(calls).toEqual([`${baseURL}/users/${encodeURIComponent(value)}`]);
    },
  );
});

describe("PRE-3: literal substitution", () => {
  async function sent(value: string): Promise<string> {
    const { calls, transport } = recorder();
    const api = defineApi({
      baseURL,
      transport,
      resources: { users: { path: "/users", operations: ["getById"] } },
    } as never) as unknown as { users: { getById(id: unknown): Promise<unknown> } };
    await api.users.getById(value);
    return calls[0]!;
  }

  it("a literal {id} is encoded, not interpreted", async () => {
    expect(await sent("{id}")).toBe(`${baseURL}/users/%7Bid%7D`);
  });

  it("a literal :id is encoded, not substituted again", async () => {
    expect(await sent(":id")).toBe(`${baseURL}/users/%3Aid`);
  });

  it("%2e%2e inside a longer value is encoded", async () => {
    expect(await sent("a%2e%2eb")).toBe(`${baseURL}/users/a%252e%252eb`);
    expect(await sent("%2e%2e/admin")).toBe(`${baseURL}/users/%252e%252e%2Fadmin`);
  });

  it("a slash or backslash in a value cannot add a segment", async () => {
    expect(await sent("../admin")).toBe(`${baseURL}/users/..%2Fadmin`);
    expect(await sent("..\\admin")).toBe(`${baseURL}/users/..%5Cadmin`);
    expect(new URL(await sent("../admin")).pathname).toBe("/api/users/..%2Fadmin");
  });
});
