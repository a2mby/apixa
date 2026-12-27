/** @vitest-environment jsdom */
import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import {
  createResourceInfiniteQueryOptions,
  createResourceQueryOptions,
} from "../../packages/react/src/query-options.js";

const signed = "https://signed.example/secret?X-Amz-Signature=abc";
const cdn = "https://cdn.example/files/report.pdf";

function docs() {
  return defineApi<{ docs: { id: string } }>()({
    baseURL: "https://x.dev",
    resources: { docs: { path: "/docs" } },
  }).docs;
}

const paging = {
  initialPageParam: 0,
  getNextPageParam: () => undefined,
};

function list(resource: ReturnType<typeof docs>, keyParts: unknown[]) {
  return createResourceQueryOptions(resource, {
    queryKey: ["docs"],
    operation: "getById",
    args: ["1"],
    keyParts,
  });
}

function infinite(resource: ReturnType<typeof docs>, keyParts: unknown[]) {
  return createResourceInfiniteQueryOptions(resource, {
    queryKey: ["docs"],
    keyParts,
    infinite: paging,
  });
}

const binaries: Array<[string, () => unknown]> = [
  ["Blob/File", () => new Blob(["a"])],
  ["Blob/File", () => new File(["a"], "a.txt")],
  ["ArrayBuffer", () => new ArrayBuffer(4)],
  ["FormData", () => new FormData()],
  ["ReadableStream", () => new ReadableStream()],
];

describe("keyParts identity", () => {
  it.each(binaries)("normal queries reject a %s in keyParts", (kind, make) => {
    expect(() => list(docs(), [make()])).toThrow(new RegExp(kind.replace("/", "\\/")));
  });

  it.each(binaries)("infinite queries reject a %s in keyParts", (kind, make) => {
    expect(() => infinite(docs(), [make()])).toThrow(new RegExp(kind.replace("/", "\\/")));
  });

  it("rejects a binary nested inside keyParts", () => {
    const nested = [{ wrapper: { file: new Blob(["secret"]) } }];
    expect(() => list(docs(), nested)).toThrow(/Blob\/File/);
    expect(() => infinite(docs(), nested)).toThrow(/Blob\/File/);
  });

  it("rejects a presigned URL copied into keyParts and keeps a safe file id", () => {
    const resource = docs();
    const presigned = { presigned: { url: signed } };
    expect(() =>
      createResourceQueryOptions(resource, {
        queryKey: ["docs"],
        operation: "getById",
        args: ["1", presigned],
        keyParts: [signed],
      }),
    ).toThrow(/without signed URLs/);
    expect(() =>
      createResourceQueryOptions(resource, {
        queryKey: ["docs"],
        operation: "getById",
        args: ["1", presigned],
        keyParts: [{ src: signed }],
      }),
    ).toThrow(/without signed URLs/);

    const safe = createResourceQueryOptions(resource, {
      queryKey: ["docs"],
      operation: "getById",
      args: ["1", presigned],
      keyParts: ["file-1"],
    });
    expect(safe.queryKey).toEqual(["docs", "docs:/docs", "detail", "file-1"]);
    expect(JSON.stringify(safe.queryKey)).not.toContain(signed);
  });

  it("does not reject an unrelated URL or a Uint8Array", () => {
    const resource = docs();
    const cdnKey = createResourceQueryOptions(resource, {
      queryKey: ["docs"],
      operation: "getById",
      args: ["1", { presigned: { url: signed } }],
      keyParts: [cdn],
    });
    expect(cdnKey.queryKey).toEqual(["docs", "docs:/docs", "detail", cdn]);

    const bytes = new Uint8Array([1, 2, 3]);
    expect(() => list(resource, [bytes])).not.toThrow();
    expect(() => infinite(resource, [bytes])).not.toThrow();
  });

  it("accepts cyclic keyParts that contain no binary", () => {
    const resource = docs();
    const cycle: unknown[] = ["file-1"];
    cycle.push(cycle);
    expect(() => list(resource, cycle)).not.toThrow();
    expect(() => infinite(resource, cycle)).not.toThrow();
    expect(infinite(resource, ["feed"]).queryKey).toEqual([
      "docs",
      "docs:/docs",
      "infinite",
      "getAll",
      "feed",
    ]);
  });

  it("still rejects a binary in generated identity and a presigned call without keyParts", () => {
    const resource = docs();
    expect(() =>
      createResourceQueryOptions(resource, {
        queryKey: ["docs"],
        operation: "getById",
        args: [new Blob(["a"])],
      } as never),
    ).toThrow(/Blob\/File/);
    expect(() =>
      createResourceQueryOptions(resource, {
        queryKey: ["docs"],
        operation: "getById",
        args: ["1", { presigned: { url: signed } }],
      }),
    ).toThrow(/without signed URLs/);
  });
});
