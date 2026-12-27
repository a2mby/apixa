// The contract of the runtime check: every backend `apixa generate -b` supports serves it to this same client.
import { defineApi } from "apixa";
import { z } from "zod";

const User = z.object({
  id: z.string().max(40),
  name: z.string().max(40),
  mail: z.email().max(80),
  age: z.number().int().min(0).max(200).nullable(),
  role: z.enum(["admin", "member"]),
  address: z.object({ city: z.string().max(40), zip: z.string().max(10).optional() }).optional(),
  tags: z.array(z.string().max(20)).max(5),
  // `offset`: Python and PHP write UTC as +00:00, which `z.iso.datetime()` alone refuses.
  createdAt: z.iso.datetime({ offset: true }).max(40),
});
const NewUser = User.omit({ id: true, createdAt: true });

export default defineApi({
  baseURL: process.env.SHOP_URL ?? "https://api.example.com",
  resources: {
    users: {
      path: "/users",
      schema: { response: User, error: { 404: z.object({ message: z.string().max(200) }) } },
      operations: {
        getAll: {
          schema: { query: z.object({ limit: z.number().int().min(1).max(100).optional() }) },
        },
        getById: true,
        create: { schema: { body: NewUser } },
        update: { schema: { body: NewUser } },
        delete: true,
      },
    },
  },
});
