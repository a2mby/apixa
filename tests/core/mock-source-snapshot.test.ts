import { ConfigError, defineApi, resetMock } from "@apixa/core";
import { describe, expect, it, vi } from "vitest";

/** DS-04: inline arrays are captured when the client is built; the store itself still seeds lazily. */
const config = (mock: unknown) =>
  ({ baseURL: "https://example.test", resources: { users: { path: "/users", mock } } }) as never;

describe("inline mock arrays are snapshotted at client construction", () => {
  it("ignores records pushed after defineApi() but before the first operation", async () => {
    const initial = [{ id: 1, name: "Adam" }];
    const api = defineApi(config(initial)) as never as {
      users: { getAll(): Promise<unknown[]>; getById(id: number): Promise<{ name: string }> };
    };
    initial.push({ id: 2, name: "Sara" });
    expect(await api.users.getAll()).toEqual([{ id: 1, name: "Adam" }]);
  });

  it("ignores in-place edits to existing records made before the first operation", async () => {
    const initial = [{ id: 1, name: "Adam" }];
    const api = defineApi(config(initial)) as never as {
      users: { getById(id: number): Promise<{ name: string }> };
    };
    initial[0]!.name = "Mutated";
    expect((await api.users.getById(1)).name).toBe("Adam");
  });

  it("applies to the { data, idKey } form too", async () => {
    const initial = [{ uuid: "a", name: "Adam" }];
    const api = defineApi({
      baseURL: "https://example.test",
      resources: {
        users: { path: "/users", idKey: "uuid", mock: { data: initial, idKey: "uuid" } },
      },
    } as never) as never as { users: { getAll(): Promise<unknown[]> } };
    initial.push({ uuid: "b", name: "Sara" });
    initial[0]!.name = "Mutated";
    expect(await api.users.getAll()).toEqual([{ uuid: "a", name: "Adam" }]);
  });

  it("applies to the { data, seed } form and keeps seed limits relative to the snapshot", async () => {
    const initial = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const api = defineApi(config({ data: initial, seed: { limit: 2 } })) as never as {
      users: { getAll(): Promise<unknown[]> };
    };
    initial.shift();
    expect(await api.users.getAll()).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it("keeps the same snapshot as the reset baseline", async () => {
    const initial = [{ id: 1, name: "Adam" }];
    const api = defineApi(config(initial)) as never as {
      users: {
        getAll(): Promise<unknown[]>;
        create(body: unknown): Promise<unknown>;
      };
    };
    initial.push({ id: 2, name: "Sara" });
    await api.users.create({ name: "Lee" });
    expect(await api.users.getAll()).toHaveLength(2);
    resetMock(api as never);
    expect(await api.users.getAll()).toEqual([{ id: 1, name: "Adam" }]);
  });

  it("gives separate clients over one array separate snapshots", async () => {
    const initial = [{ id: 1, name: "Adam" }];
    const one = defineApi(config(initial)) as never as {
      users: {
        patch(id: number, body: unknown): Promise<unknown>;
        getById(id: number): Promise<{ name: string }>;
      };
    };
    const two = defineApi(config(initial)) as never as typeof one;
    await one.users.patch(1, { name: "One" });
    expect((await two.users.getById(1)).name).toBe("Adam");
    expect(initial[0]!.name).toBe("Adam");
  });

  it("does not hand the caller's array to the store: mutating after first use is still isolated", async () => {
    const initial = [{ id: 1, name: "Adam" }];
    const api = defineApi(config(initial)) as never as {
      users: { getById(id: number): Promise<{ name: string }>; count(): Promise<number> };
    };
    await api.users.count();
    initial[0]!.name = "Late";
    initial.push({ id: 2, name: "Late" });
    expect((await api.users.getById(1)).name).toBe("Adam");
    expect(await api.users.count()).toBe(1);
  });

  it("reports unclonable records when the client is built, naming the resource", () => {
    expect(() => defineApi(config([{ id: 1, run: () => 1 }]))).toThrow(ConfigError);
    expect(() => defineApi(config([{ id: 1, run: () => 1 }]))).toThrow(/resources\.users\.mock/);
  });
});

describe("initialization stays lazy", () => {
  it("does not call a provider while constructing or reading definitions", async () => {
    const provider = vi.fn(() => [{ id: 1 }]);
    const api = defineApi(config(provider)) as never as { users: { getAll(): Promise<unknown[]> } };
    expect(provider).not.toHaveBeenCalled();
    expect(await api.users.getAll()).toEqual([{ id: 1 }]);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it("does not call a provider inside { data } while constructing", async () => {
    const provider = vi.fn(async () => [{ id: 1 }]);
    const api = defineApi(config({ data: provider })) as never as {
      users: { count(): Promise<number> };
    };
    expect(provider).not.toHaveBeenCalled();
    expect(await api.users.count()).toBe(1);
  });

  it("reset restores the initially loaded provider snapshot without calling the provider again", async () => {
    let calls = 0;
    const provider = () => {
      calls++;
      return [{ id: calls, name: `load-${calls}` }];
    };
    const api = defineApi(config(provider)) as never as {
      users: { getAll(): Promise<unknown[]>; delete(id: number): Promise<void> };
    };
    expect(await api.users.getAll()).toEqual([{ id: 1, name: "load-1" }]);
    await api.users.delete(1);
    expect(await api.users.getAll()).toEqual([]);
    resetMock(api as never);
    expect(await api.users.getAll()).toEqual([{ id: 1, name: "load-1" }]);
    expect(calls).toBe(1);
  });
});
