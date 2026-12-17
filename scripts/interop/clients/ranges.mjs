// A client for the interoperability gate (G-4) whose success and error responses are status RANGES (`2XX`, `4XX`) and a
// `default`, as Apixa exports them with no overlay. OpenAPI Generator 7.28.0 `php-laravel` cannot turn a range into PHP.
// It imports the package by its own name, so it runs against the built `dist/` exactly as a consumer would.
import { defineApi } from "apixa";
import { z } from "zod";

const User = z.object({
  id: z.string().max(40),
  name: z.string().max(80),
  age: z.number().int().min(0).max(150).optional(),
});
const NewUser = z.object({ name: z.string().max(80) });
const Search = z.object({
  q: z.string().max(80),
  limit: z.number().int().min(1).max(100).optional(),
});
const NotFound = z.object({ missing: z.string().max(80) });
const Problem = z.object({ title: z.string().max(200), code: z.string().max(40) });

export default defineApi({
  baseURL: "https://api.example.com/v1",
  resources: {
    users: {
      path: "/users",
      schema: { response: User, error: { 404: NotFound, "4XX": Problem, default: Problem } },
      operations: {
        getAll: true,
        getById: true,
        create: { schema: { body: NewUser } },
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
