import { createResource, defineApi } from "apixa";

export type Todo = { id: string; title: string; done: boolean };

const todos = createResource<Todo>()({
  path: "/todos",
  // In-memory records, so the template runs without a backend.
  // Remove `mock` to send real requests to `baseURL`.
  mock: [
    { id: "1", title: "Define the API once", done: true },
    { id: "2", title: "Call it from the UI", done: false },
  ],
});

export const api = defineApi({
  baseURL: "https://api.example.com",
  resources: { todos },
});
