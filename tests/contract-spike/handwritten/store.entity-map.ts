// Hand-written with ONLY the entity map and builtins (no schemas): what a user gets without validators.
import { defineApi } from "@apixa/core";

export type Role = "admin" | "member" | "guest";
export type User = {
  id: number;
  email: string;
  name: string;
  nickname?: string;
  deletedAt: string | null;
  role: Role;
};
export type Product = { id: number; name: string; price: number; dims?: [number, number] };
export type Category = { id: number; name: string; children: Category[] };
export interface MapStoreApi {
  users: User;
  products: Product;
  categories: Category;
}

export const mapStore = defineApi<MapStoreApi>()({
  baseURL: "https://api.store.test",
  resources: {
    users: {
      path: "/users",
      operations: { preset: "crud", archive: { method: "POST", path: "/:id/archive" } },
    },
    products: { path: "/products", operations: ["getAll", "getById"] },
    categories: { path: "/categories", operations: ["getAll", "getById"] },
  },
});
