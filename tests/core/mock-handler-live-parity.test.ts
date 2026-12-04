import { defineApi, SchemaValidationError, type TransportRequest } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * One declarative operation, executed against a fake HTTP transport and against an inline
 * mock. Both use the same body, query, and response schemas. The comparison is the logical
 * input and the caller-facing output. Mock JSON responses do not carry the transport's
 * content-type header, so headers are left out of the comparison.
 */
type Row = { id: number; name: string };
const seed = (): Row[] => [
  { id: 1, name: "Ada" },
  { id: 2, name: "Bob" },
];

const Body = z.object({ label: z.string() });
const Query = z.object({ note: z.string() });
const Response = z.object({ id: z.number(), label: z.string(), note: z.string() });

type Seen = { params: unknown; query: unknown; body: unknown };

function build(mocked: boolean) {
  const sent: TransportRequest[] = [];
  const seen: Seen[] = [];
  const api = defineApi({
    baseURL: "https://x.dev",
    transport: createFakeTransport((request) => {
      sent.push(request);
      const url = new URL(request.url);
      const id = Number(url.pathname.split("/").at(-2));
      const body = JSON.parse(String(request.body)) as { label: string };
      return { body: { id, label: body.label, note: url.searchParams.get("note") } };
    }),
    resources: {
      users: {
        path: "/users",
        ...(mocked ? { mock: seed() } : {}),
        operations: {
          label: {
            kind: "write",
            method: "POST",
            path: "/:id/label",
            schema: { body: Body, query: Query, response: Response },
            mock: ({ params, query, body, store }) => {
              seen.push({ params: { ...params }, query: { ...query }, body });
              const parsed = body as { label: string };
              store.patch(params.id, { name: parsed.label });
              return { id: Number(params.id), label: parsed.label, note: String(query.note) };
            },
          },
        },
      },
    },
  });
  return { api, sent, seen };
}

const call = { params: { id: 1 }, query: { note: "ok" } };

describe("one custom operation on a live transport and an inline mock", () => {
  it("accepts the same input and returns the same output", async () => {
    const live = build(false);
    const mocked = build(true);
    const fromHttp = await live.api.users.label({ label: "vip" }, call);
    const fromMock = await mocked.api.users.label({ label: "vip" }, call);
    expect(fromMock).toEqual(fromHttp);
    expect(fromHttp).toEqual({ id: 1, label: "vip", note: "ok" });

    expect(live.sent).toHaveLength(1);
    expect(mocked.sent).toEqual([]);
    expect(live.seen).toEqual([]);
    expect(mocked.seen).toEqual([
      { params: { id: 1 }, query: { note: "ok" }, body: { label: "vip" } },
    ]);
    const request = live.sent[0]!;
    expect(request.method).toBe("POST");
    expect(request.url).toBe("https://x.dev/users/1/label?note=ok");
    expect(JSON.parse(String(request.body))).toEqual(mocked.seen[0]!.body);
    expect(((await mocked.api.users.getById(1)) as { name: string }).name).toBe("vip");
  });

  it("reports the same status and data on the full response", async () => {
    const live = build(false);
    const mocked = build(true);
    const fromHttp = await live.api.users.label({ label: "vip" }, { ...call, full: true });
    const fromMock = await mocked.api.users.label({ label: "vip" }, { ...call, full: true });
    expect(fromMock.status).toBe(fromHttp.status);
    expect(fromMock.status).toBe(200);
    expect(fromMock.data).toEqual(fromHttp.data);
    expect(fromHttp.request.mocked).toBe(false);
    expect(fromMock.request.mocked).toBe(true);
  });

  it("rejects an invalid body before the transport or the handler runs", async () => {
    const live = build(false);
    const mocked = build(true);
    const bad = { label: 1 } as never;
    const fromHttp = await live.api.users.label(bad, call).catch((error: unknown) => error);
    const fromMock = await mocked.api.users.label(bad, call).catch((error: unknown) => error);
    expect(fromHttp).toBeInstanceOf(SchemaValidationError);
    expect(fromMock).toBeInstanceOf(SchemaValidationError);
    const httpError = fromHttp as SchemaValidationError;
    const mockError = fromMock as SchemaValidationError;
    expect(mockError.phase).toBe(httpError.phase);
    expect(mockError.phase).toBe("body");
    expect(mockError.resource).toBe("users");
    expect(mockError.operation).toBe("label");
    expect(mockError.message).toBe(httpError.message);
    expect(live.sent).toEqual([]);
    expect(mocked.seen).toEqual([]);
    expect(((await mocked.api.users.getById(1)) as { name: string }).name).toBe("Ada");
  });

  it("rejects an invalid query before the transport or the handler runs", async () => {
    const live = build(false);
    const mocked = build(true);
    const options = { params: { id: 1 }, query: { note: 1 } } as never;
    const fromHttp = await live.api.users
      .label({ label: "vip" }, options)
      .catch((error: unknown) => error);
    const fromMock = await mocked.api.users
      .label({ label: "vip" }, options)
      .catch((error: unknown) => error);
    expect(fromHttp).toBeInstanceOf(SchemaValidationError);
    expect(fromMock).toBeInstanceOf(SchemaValidationError);
    expect((fromMock as SchemaValidationError).phase).toBe("query");
    expect((fromMock as SchemaValidationError).message).toBe(
      (fromHttp as SchemaValidationError).message,
    );
    expect(live.sent).toEqual([]);
    expect(mocked.seen).toEqual([]);
    expect(((await mocked.api.users.getById(1)) as { name: string }).name).toBe("Ada");
  });
});
