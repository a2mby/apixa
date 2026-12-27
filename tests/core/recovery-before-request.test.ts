import { defineApi, ResponseShapeError } from "@apixa/core";
import { describe, expect, it } from "vitest";

/** `onError` may recover a call that failed before its request was built (#235). */
describe("recovery of a call that failed before its request existed", () => {
  const api = (recovered: unknown) =>
    defineApi({
      baseURL: "http://x",
      middleware: { onError: [() => recovered] },
      resources: { items: { path: "/orgs/:org/items" } },
    });

  it("accepts a valid result", async () => {
    await expect(api([{ id: 1 }]).items.getAll({} as never)).resolves.toEqual([{ id: 1 }]);
  });

  it("names the operation when the recovered result has the wrong shape", async () => {
    const error = await api({ id: 1 })
      .items.getAll({} as never)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ResponseShapeError);
    expect((error as Error).message).toBe("items.getAll: expected an array response.");
  });

  it("does the same for a full response without a request", async () => {
    const full = { data: { id: 1 }, status: 200, headers: new Headers() };
    const error = await api(full)
      .items.getAll({ full: true } as never)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ResponseShapeError);
  });
});
