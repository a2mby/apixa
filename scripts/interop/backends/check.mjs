// One Apixa client against a running backend: `SHOP_URL=http://… node check.mjs`. Every request and response is checked by the
// schemas of the client, so a server that drifts from the contract fails here.
import assert from "node:assert/strict";
import api from "../clients/shop.mjs";

const ada = {
  name: "Ada",
  mail: "ada@example.com",
  age: null,
  role: "admin",
  address: { city: "Paris" },
  tags: ["x"],
};
const { address: _, ...bare } = ada;

for (let left = 100; ; left--) {
  const up = await fetch(`${process.env.SHOP_URL}/users`).catch(() => undefined);
  if (up?.ok) break;
  assert.ok(
    left > 0,
    `the server does not answer GET /users with 200 (${up?.status ?? "no answer"})`,
  );
  await new Promise((done) => setTimeout(done, 200));
}
const created = await api.users.create(ada);
assert.deepEqual({ ...created, id: 0, createdAt: 0 }, { ...ada, id: 0, createdAt: 0 });
assert.deepEqual(await api.users.getById(created.id), created);
assert.equal("address" in (await api.users.create(bare)), false);
assert.equal((await api.users.update(created.id, { ...ada, age: 7 })).age, 7);
assert.equal((await api.users.getAll({ query: { limit: 1 } })).length, 1);
await assert.rejects(api.users.getById("99"), { status: 404 });
for (const [what, sent] of Object.entries({
  "an enum value that is not declared": { ...ada, role: "root" },
  "a missing field": { ...ada, name: undefined },
  "a wrong type": { ...ada, tags: "x" },
})) {
  const { status } = await fetch(`${process.env.SHOP_URL}/users`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(sent),
  });
  assert.ok(status >= 400 && status < 500, `the server answers ${status} to ${what}`);
}
assert.ok((await fetch(`${process.env.SHOP_URL}/users?limit=0`)).status >= 400);
await api.users.delete(created.id);
await assert.rejects(api.users.getById(created.id), { status: 404 });
console.log("ok");
process.exit(0);
