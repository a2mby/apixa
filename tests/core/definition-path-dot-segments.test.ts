import { ConfigError, defineApi, defineApis } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

// F-060: a `..` segment in a definition path made the URL parser resolve the request out of the
// `baseURL` prefix (`http://x/api` + `/items/../../admin` became `http://x/admin`). Construction
// now rejects it. Path parameter *values* are a separate item (G-5, #172).

const baseURL = "http://x/api";

function recorder() {
  const calls: string[] = [];
  const transport = createFakeTransport((request) => {
    calls.push(request.url);
    return { body: [] };
  });
  return { calls, transport };
}

function construct(resourcePath: string, operationPath?: string) {
  const { calls, transport } = recorder();
  const build = () =>
    defineApi({
      baseURL,
      transport,
      resources: {
        items: {
          path: resourcePath,
          operations:
            operationPath === undefined
              ? { preset: ["getAll"] }
              : { preset: [], go: { method: "GET", path: operationPath } },
        },
      },
    } as never);
  return { build, calls };
}

function thrown(build: () => unknown): unknown {
  try {
    build();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("definition paths reject .. segments", () => {
  it.each([
    "/../../admin",
    "/x/..",
    "/x/../y",
    "/.%2e/admin",
    "/%2e./admin",
    "/%2E%2E/admin",
    "/x\\..\\admin",
  ])("an operation path %j is a ConfigError naming the key and the path", (path) => {
    const { build, calls } = construct("/items", path);
    const error = thrown(build);
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toContain("resources.items.operations.go.path");
    expect((error as Error).message).toContain(JSON.stringify(path));
    expect(calls).toHaveLength(0);
  });

  it.each(["/../admin", "/items/..", "/a/%2e%2e"])(
    "a resource path %j is a ConfigError naming the key and the path",
    (path) => {
      const error = thrown(construct(path).build);
      expect(error).toBeInstanceOf(ConfigError);
      expect((error as Error).message).toContain("resources.items.path");
      expect((error as Error).message).toContain(JSON.stringify(path));
    },
  );

  it("defineApis rejects it the same way", () => {
    expect(() =>
      defineApis({
        main: {
          baseURL,
          transport: recorder().transport,
          resources: { items: { path: "/items/../admin" } },
        },
      } as never),
    ).toThrow(ConfigError);
  });

  it.each(["/v1..2", "/a.b", "/x/.../y", "/files/..hidden", "/x/%2e", "/x?next=../y"])(
    "a path %j without a .. segment is accepted",
    (path) => {
      expect(construct("/items", path).build).not.toThrow();
      expect(construct(path).build).not.toThrow();
    },
  );
});
