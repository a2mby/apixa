// The definition the round trip starts from: an ordinary defineApi() client with Zod schemas.
import { defineApi } from "@apixa/core";
import type { Transport } from "@apixa/core";
import { z } from "zod";
import type { ExportOverlay } from "@apixa/contract";

export const User = z.object({ id: z.string().max(40), name: z.string().max(80) });
export const NewUser = z.object({ name: z.string().max(80) });
export const Search = z.object({
  q: z.string().max(80),
  limit: z.int().min(1).max(100).optional(),
});
export const NotFound = z.object({ missing: z.string().max(80) });
export const Problem = z.object({ title: z.string().max(200), status: z.int() });

export function createOriginal(transport: Transport) {
  return defineApi({
    baseURL: "https://api.example.com/v1",
    transport,
    resources: {
      users: {
        path: "/users",
        schema: { response: User, error: { 404: NotFound, default: Problem } },
        operations: {
          getAll: true,
          getById: true,
          create: { schema: { body: NewUser }, idempotency: true },
          delete: true,
          search: {
            method: "GET",
            path: "/search",
            schema: { query: Search, response: z.array(User), error: false },
          },
        },
      },
    },
  });
}

export const overlay: ExportOverlay = {
  info: { title: "Users API", version: "1.0.0" },
  operations: { "users.create": { status: "201", summary: "Create a user" } },
};
