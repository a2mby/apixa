// Hand-written Store API the way an existing Apixa user writes it today: Zod schemas + defineApi<ApiState>().
import { defineApi } from "@apixa/core";
import { z } from "zod";

const Role = z.enum(["admin", "member", "guest"]);
export const UserSchema = z.object({
  id: z.number(),
  email: z.string(),
  name: z.string(),
  nickname: z.string().optional(),
  deletedAt: z.string().nullable(),
  role: Role,
});
export const ProductSchema = z.object({
  id: z.number(),
  name: z.string(),
  price: z.number(),
  dims: z.tuple([z.number(), z.number()]).optional(),
});
export type Category = { id: number; name: string; children: Category[] };
export const CategorySchema: z.ZodType<Category, Category> = z.lazy(() =>
  z.object({ id: z.number(), name: z.string(), children: z.array(CategorySchema) }),
);
const CreateUser = z.object({
  email: z.string(),
  name: z.string(),
  nickname: z.string().optional(),
  role: Role,
});
const UpdateUser = z.object({
  email: z.string().optional(),
  name: z.string().optional(),
  nickname: z.string().optional(),
  role: Role.optional(),
});
const ListQuery = z.object({ limit: z.number().optional(), search: z.string().optional() });
const ArchiveRequest = z.object({ reason: z.string(), notify: z.boolean().optional() });
const ArchiveResponse = z.object({ archivedAt: z.string(), user: UserSchema });

export interface ZodStoreApi {
  users: z.infer<typeof UserSchema>;
  products: z.infer<typeof ProductSchema>;
  categories: Category;
}

export const zodStore = defineApi<ZodStoreApi>()({
  baseURL: "https://api.store.test",
  resources: {
    users: {
      path: "/users",
      schema: { response: UserSchema },
      operations: {
        preset: "crud",
        getAll: { schema: { query: ListQuery } },
        create: { idempotency: true, schema: { body: CreateUser } },
        update: { schema: { body: UpdateUser } },
        archive: {
          method: "POST",
          path: "/:id/archive",
          schema: { body: ArchiveRequest, response: ArchiveResponse },
        },
      },
    },
    products: {
      path: "/products",
      schema: { response: ProductSchema },
      operations: ["getAll", "getById"],
    },
    categories: {
      path: "/categories",
      schema: { response: CategorySchema },
      operations: ["getAll", "getById"],
    },
  },
});
