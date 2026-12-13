// Compile-time checks (made real by `pnpm typecheck`) that the corrected generator emits the RIGHT types for the
// EDGE contract: an optional body is `T | undefined`, a required one is not, ranges/aliases resolve, nested pointers
// resolve. A failing line here is a type error, not a test failure.
import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { edgeConfig } from "./generated/edge/edge.api.js";
import type { EdgeApi, Item, NewItem, NewNote, Note } from "./generated/edge/edge.api.js";
import type { Equal, Expect } from "./support/equal.js";

const edge = defineApi<EdgeApi>()(edgeConfig);

type CreateBody = Parameters<typeof edge.items.create>[0];
export type OptionalBodyIncludesUndefined = Expect<Equal<CreateBody, NewItem | undefined>>;
export type RequiredBodyDoesNot = Expect<Equal<Parameters<typeof edge.items.addNote>[0], NewNote>>;
export type AddNoteResponse = Expect<Equal<Awaited<ReturnType<typeof edge.items.addNote>>, Note>>;
export type RangeSuccessIsTheEntity = Expect<
  Equal<Awaited<ReturnType<typeof edge.items.getById>>, Item>
>;
export type CreateResponse = Expect<Equal<Awaited<ReturnType<typeof edge.items.create>>, Item>>;
export type NestedPointerIsTheRoleUnion = Expect<
  Equal<Awaited<ReturnType<typeof edge.items.readRole>>, "admin" | "member">
>;

// Inline schemas: these expressions exist only as `operations["tagItem"]...` strings in the generated validators.d.mts;
// they are proven by real openapi-typescript output through tsc (an invalid index would be a type error there).
type TagBody = Parameters<typeof edge.items.tagItem>[0];
export type InlineOptionalBodyAcceptsUndefined = Expect<
  Equal<undefined extends TagBody ? true : false, true>
>;
export type InlineBodyTag = Expect<Equal<NonNullable<TagBody>["tag"], string>>;
export type Inline2XXResponse = Expect<
  Equal<Awaited<ReturnType<typeof edge.items.tagItem>>["ok"], boolean>
>;

describe("edge client types", () => {
  it("are checked at compile time (see the exported type aliases)", () => {
    expect(typeof edge.items.create).toBe("function");
  });
});
