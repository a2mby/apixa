import { defineApi } from "@apixa/core";
import { describe, expect, it } from "vitest";

/**
 * `ctx.records` reads `store.list()`, which clones every row. Each access is a new array
 * of new rows. Editing one copy leaves the store alone. A later access in the same call
 * sees the draft after `store` writes, and a later call sees the committed store.
 */
type Row = { id: number; name: string; profile: { city: string } };
const seed = (): Row[] => [
  { id: 1, name: "Ada", profile: { city: "London" } },
  { id: 2, name: "Bob", profile: { city: "Paris" } },
];

function client() {
  return defineApi({
    baseURL: "https://x.dev",
    resources: {
      users: {
        path: "/users",
        mock: seed(),
        operations: {
          probe: {
            kind: "write",
            method: "POST",
            path: "/probe",
            hasBody: false,
            // `records` must be read from the context on every access: destructuring it would
            // evaluate the getter once and reuse that single copy.
            mock: (ctx) => {
              const { store } = ctx;
              const first = ctx.records as Row[];
              const second = ctx.records as Row[];
              const third = ctx.records as Row[];
              first[0]!.name = "copy";
              first[0]!.profile.city = "Nowhere";
              first.push({ id: 99, name: "extra", profile: { city: "X" } });
              const beforeWrite = {
                distinctArrays: first !== second && second !== third && first !== third,
                distinctRows: first[0] !== second[0] && second[0] !== third[0],
                distinctProfiles: first[0]!.profile !== second[0]!.profile,
                secondName: second[0]!.name,
                thirdCity: third[0]!.profile.city,
                lengths: [first.length, second.length, third.length],
              };
              store.patch(1, { name: "Committed", profile: { city: "Paris" } });
              const fresh = ctx.records as Row[];
              return {
                ...beforeWrite,
                freshName: fresh[0]!.name,
                freshCity: fresh[0]!.profile.city,
                freshLength: fresh.length,
                staleName: first[0]!.name,
                staleCity: first[0]!.profile.city,
              };
            },
          },
          read: {
            kind: "read",
            method: "GET",
            path: "/read",
            mock: ({ records }) => ({
              name: records[0]?.name,
              city: records[0]?.profile.city,
              length: records.length,
            }),
          },
        },
      },
    },
  });
}

describe("ctx.records", () => {
  it("returns a fresh deep copy on every access, including after a store write", async () => {
    const api = client();
    await expect(api.users.probe()).resolves.toEqual({
      distinctArrays: true,
      distinctRows: true,
      distinctProfiles: true,
      secondName: "Ada",
      thirdCity: "London",
      lengths: [3, 2, 2],
      freshName: "Committed",
      freshCity: "Paris",
      freshLength: 2,
      staleName: "copy",
      staleCity: "Nowhere",
    });
  });

  it("keeps the committed store, which the next read observes", async () => {
    const api = client();
    await api.users.probe();
    await expect(api.users.getById(1)).resolves.toEqual({
      id: 1,
      name: "Committed",
      profile: { city: "Paris" },
    });
    await expect(api.users.getById(2)).resolves.toEqual(seed()[1]);
    await expect(api.users.read()).resolves.toEqual({
      name: "Committed",
      city: "Paris",
      length: 2,
    });
  });
});
