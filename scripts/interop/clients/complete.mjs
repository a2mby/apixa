// A client whose overlay (complete.overlay.json) supplies everything Core does not know: title and version, licence and
// contact, a security scheme and a summary for every operation. Redocly's DEFAULT ("recommended") ruleset must pass on its
// export with no error and no warning (G-4). The same client with only the title and version is the negative control.
import { defineApi } from "apixa";
import { z } from "zod";

const Task = z.object({ id: z.string().max(40), title: z.string().max(120), done: z.boolean() });
const NewTask = z.object({ title: z.string().max(120) });
const Problem = z.object({ title: z.string().max(200), code: z.string().max(40) });

export default defineApi({
  baseURL: "https://api.acme.test/v1",
  resources: {
    tasks: {
      path: "/tasks",
      schema: { response: Task, error: { 404: Problem, default: Problem } },
      operations: {
        getAll: true,
        getById: true,
        create: { schema: { body: NewTask } },
        delete: true,
      },
    },
  },
});
