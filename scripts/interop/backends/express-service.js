// Handlers for the generated Express server: replaces services/DefaultService.js.
const Service = require("./Service");

const users = new Map();
const save = (id, body) => {
  const user = { ...body, id, createdAt: "2026-01-01T00:00:00Z" };
  users.set(id, user);
  return Service.successResponse(user);
};
module.exports = {
  users_getAll: async ({ limit }) =>
    Service.successResponse([...users.values()].slice(0, limit ?? 100)),
  users_create: async ({ body }) => save(String(users.size + 1), body),
  users_getById: async ({ id }) => {
    if (!users.has(id)) throw Service.rejectResponse({ message: "no user" }, 404);
    return Service.successResponse(users.get(id));
  },
  users_update: async ({ id, body }) => save(id, body),
  users_delete: async ({ id }) => {
    users.delete(id);
    return Service.successResponse(undefined, 204);
  },
};
