import { defineApi, resetMock } from "@apixa/core";
import { describe, expect, it } from "vitest";
import { createFakeTransport } from "../helpers/fake-transport.js";

/**
 * One `defineApi()` client can hold several mocked resources and a live one. Each mocked
 * resource is registered with its own store. `resetMock` walks that registration: one
 * resource, or every mocked resource on the client. A live resource is not in the list.
 */
type User = { id: number; name: string };
type Product = { id: number; sku: string };
const payment = { id: "pay-1", amount: 10 };

const userSeed = (): User[] => [
  { id: 1, name: "Ada" },
  { id: 2, name: "Bob" },
];
const productSeed = (): Product[] => [
  { id: 1, sku: "pen" },
  { id: 2, sku: "book" },
];

function client(shared?: { users: User[]; products: Product[] }) {
  const users = shared?.users ?? userSeed();
  const products = shared?.products ?? productSeed();
  const sent: string[] = [];
  const api = defineApi({
    baseURL: "https://x.dev",
    transport: createFakeTransport((request) => {
      sent.push(`${request.method} ${request.url}`);
      return { body: [payment] };
    }),
    resources: {
      users: { path: "/users", mock: users },
      products: { path: "/products", mock: products },
      payments: { path: "/payments" },
    },
  });
  return { api, sent, users, products };
}

const names = async (api: ReturnType<typeof client>["api"]) =>
  (await api.users.getAll()).map((user) => user.name);
const skus = async (api: ReturnType<typeof client>["api"]) =>
  (await api.products.getAll()).map((product) => product.sku);

describe("mocked and live resources in one client", () => {
  it("gives each mocked resource its own store and leaves the live one on HTTP", async () => {
    const { api, sent } = client();
    await api.users.patch(1, { name: "Changed" });
    await api.users.create({ name: "Cy" });
    await api.products.delete(2);

    expect(await names(api)).toEqual(["Changed", "Bob", "Cy"]);
    expect(await skus(api)).toEqual(["pen"]);
    expect(await api.payments.getAll()).toEqual([payment]);
    expect(sent).toEqual(["GET https://x.dev/payments"]);
  });

  it("resetting one mocked resource leaves the other mock and the live resource", async () => {
    const { api, sent } = client();
    await api.users.delete(1);
    await api.products.patch(1, { sku: "pencil" });
    const before = sent.length;

    resetMock(api.users);

    expect(await names(api)).toEqual(["Ada", "Bob"]);
    expect(await skus(api)).toEqual(["pencil", "book"]);
    expect(await api.payments.getAll()).toEqual([payment]);
    expect(sent).toHaveLength(before + 1);
    expect(sent.at(-1)).toBe("GET https://x.dev/payments");
  });

  it("resetting the client restores every mocked resource and does not reset HTTP", async () => {
    const { api, sent } = client();
    await api.users.delete(2);
    await api.products.create({ sku: "desk" });
    await api.payments.getAll();

    resetMock(api);

    expect(await names(api)).toEqual(["Ada", "Bob"]);
    expect(await skus(api)).toEqual(["pen", "book"]);
    expect(await api.payments.getAll()).toEqual([payment]);
    expect(sent).toEqual(["GET https://x.dev/payments", "GET https://x.dev/payments"]);
  });

  it("reset before the first read still serves the seed", async () => {
    const { api, sent } = client();
    resetMock(api.users);
    resetMock(api);

    expect(await api.users.getAll()).toEqual(userSeed());
    expect(await api.products.getAll()).toEqual(productSeed());
    expect(sent).toEqual([]);
    expect(await api.payments.getAll()).toEqual([payment]);
    expect(sent).toEqual(["GET https://x.dev/payments"]);
  });
});

describe("separate clients", () => {
  it("two clients over the same source arrays do not share writes or resets", async () => {
    const users = userSeed();
    const products = productSeed();
    const usersSnapshot = structuredClone(users);
    const productsSnapshot = structuredClone(products);
    const a = client({ users, products });
    const b = client({ users, products });

    await a.api.users.patch(1, { name: "A" });
    await a.api.products.delete(1);
    await b.api.users.patch(1, { name: "B" });

    expect(await names(a.api)).toEqual(["A", "Bob"]);
    expect(await skus(a.api)).toEqual(["book"]);
    expect(await names(b.api)).toEqual(["B", "Bob"]);
    expect(await skus(b.api)).toEqual(["pen", "book"]);
    expect(users).toEqual(usersSnapshot);
    expect(products).toEqual(productsSnapshot);

    resetMock(a.api.users);
    expect(await names(a.api)).toEqual(["Ada", "Bob"]);
    expect(await skus(a.api)).toEqual(["book"]);
    expect(await names(b.api)).toEqual(["B", "Bob"]);

    resetMock(a.api);
    expect(await skus(a.api)).toEqual(["pen", "book"]);
    expect(await names(b.api)).toEqual(["B", "Bob"]);
    expect(await b.api.payments.getAll()).toEqual([payment]);
    expect(b.sent).toEqual(["GET https://x.dev/payments"]);
    expect(a.sent).toEqual([]);
  });
});
