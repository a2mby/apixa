// Gate G-2: the generated acceptance client (its real Ajv standalone validators, its generated config) runs on the
// packed Core with a fetch stub. Shared by the browser (under a CSP) and the edge runtimes. The scenario first proves
// that the runtime blocks code generation from strings, so a validator that needed `eval` could not pass.
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { join } from "node:path";

/** Puts the committed generator output where the scenario's bundle resolves it. */
export function copyGeneratedClient(root, project) {
  cpSync(join(root, "tests/contract/generated/acceptance"), join(project, "acceptance"), {
    recursive: true,
  });
}

/** TypeScript source of a module that exports `run()`. */
export const CONTRACT_SCENARIO = `
import { HttpError, SchemaValidationError, createFetchTransport, defineApi } from "apixa";
import { acceptanceConfig } from "./acceptance/acceptance.api.ts";
const account = { accountId: 7, name: "Ada", tier: "paid", closedAt: null };
export async function run() {
  const out = { evalBlocked: false };
  try { new Function("return 1")(); } catch { out.evalBlocked = true; }
  const urls = [];
  const client = (body, status = 200) => defineApi()({
    ...acceptanceConfig,
    transport: createFetchTransport(async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }),
  }).user_accounts;
  const failure = (promise) => promise.then(() => "resolved", (e) =>
    e instanceof SchemaValidationError ? e.phase : e instanceof HttpError ? "http " + e.status + (e.bodyIssues ? " with issues" : "") : String(e));
  out.valid = await client(account).getById(7);
  out.list = await client([account]).getAll({ query: { status: ["open", "late"], "page-size": 5 } });
  out.response = await failure(client({ ...account, tier: "gold" }).getById(7));
  out.declaredError = await failure(client({ taken: true }, 409).create({ name: "Ada" }));
  out.wrongError = await failure(client({ nope: 1 }, 409).create({ name: "Ada" }));
  out.undeclaredError = await failure(client({ anything: 1 }, 500).create({ name: "Ada" }));
  const sent = urls.length;
  out.query = await failure(client([]).getAll({ query: { "page-size": 500 } }));
  out.body = await failure(client(account).create({ tier: "paid" }));
  out.refusedBeforeRequest = urls.length === sent;
  out.urls = urls.slice(0, 2);
  return out;
}`;

export function expectContract(out, label) {
  const account = { accountId: 7, name: "Ada", tier: "paid", closedAt: null };
  assert.deepEqual(
    out,
    {
      evalBlocked: true,
      valid: account,
      list: [account],
      response: "response",
      declaredError: "http 409",
      wrongError: "http 409 with issues",
      undeclaredError: "http 500",
      query: "query",
      body: "body",
      refusedBeforeRequest: true,
      urls: [
        "https://acceptance.test/v1/user-accounts/7",
        "https://acceptance.test/v1/user-accounts?status=open&status=late&page-size=5",
      ],
    },
    label,
  );
}
