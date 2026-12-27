import { describe, expect, it } from "vitest";
import { defineApi, SerializationError, ValidationError } from "apixa";

/** Half of a surrogate pair, as `"👍".slice(0, 1)` gives. `encodeURIComponent` throws a plain `URIError` for it. */
const half = "👍".slice(0, 1);

const build = () => {
  const sent: string[] = [];
  const users = {
    path: "/orgs/:org/users",
    operations: { preset: "all", getBy: { path: "/by/:field/:value", verify: false } },
  };
  const api = defineApi({
    baseURL: "https://x.dev",
    transport: {
      request: async ({ url }: { url: string }) => {
        sent.push(url);
        return { status: 200, headers: new Headers(), body: null, raw: new Response() };
      },
    },
    resources: { users, notes: { path: "/notes", mock: [{ id: 1 }] } },
  } as never) as unknown as Record<string, Record<string, (...args: unknown[]) => Promise<any>>>;
  return { users: api.users!, notes: api.notes!, sent };
};
const at = (org: string) => ({ params: { org } });

describe("text that a URL cannot hold", () => {
  it("is refused with an Apixa error that names the place, and nothing is sent", async () => {
    const { users, notes, sent } = build();
    for (const call of [
      () => users.getById!(half, at("a")),
      () => users.getAll!(at(half)),
      () => users.getBy!("name", half, at("a")),
      () => notes.getById!(half),
    ]) {
      const error = await call().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as Error).message).toMatch(/"(id|org|value)".*not valid Unicode/);
    }
    for (const query of [{ q: half }, { f: { a: [half] } }, { [half]: 1 }]) {
      const error = await users.getAll!({ ...at("a"), query }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(SerializationError);
    }
    expect(sent).toEqual([]);
  });

  it("a getBy template refuses a dot segment and an empty value, like every other path", async () => {
    const { users, sent } = build();
    for (const value of ["..", ".", ""]) {
      await expect(users.getBy!("name", value, at("a"))).rejects.toBeInstanceOf(ValidationError);
    }
    expect(sent).toEqual([]);
    await users.getBy!("name", "a/b:c", at("x"));
    expect(sent).toEqual(["https://x.dev/orgs/x/users/by/name/a%2Fb%3Ac"]);
  });
});
