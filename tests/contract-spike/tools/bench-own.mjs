// Reproduces the ownProperties numbers in ../README.md ("Ajv security"). Build-time only (needs the tools dependencies).
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import standaloneCode from "ajv/dist/standalone/index.js";
const schema = {
  type: "object",
  required: ["id", "email", "name", "role"],
  additionalProperties: false,
  properties: {
    id: { type: "integer" },
    email: { type: "string", format: "email", maxLength: 254 },
    name: { type: "string", maxLength: 100 },
    role: { enum: ["a", "b"] },
    tags: { type: "array", maxItems: 10, items: { type: "string", maxLength: 20 } },
  },
};
const data = { id: 7, email: "ada@example.com", name: "Ada", role: "a", tags: ["x", "y"] };
for (const ownProperties of [false, true]) {
  const ajv = new Ajv2020({
    allErrors: false,
    strict: true,
    ownProperties,
    code: { source: true, optimize: 1 },
  });
  addFormats(ajv, { mode: "full" });
  const v = ajv.compile(schema);
  const src = standaloneCode(ajv, v);
  for (let i = 0; i < 2e5; i++) v(data);
  const t0 = performance.now();
  const N = 3e6;
  for (let i = 0; i < N; i++) v(data);
  const ms = performance.now() - t0;
  console.log(
    `ownProperties=${ownProperties}: ${(((N / ms) * 1000) / 1e3).toFixed(0)}k ops/s, standalone ${src.length} bytes`,
  );
  const polluted = Object.create({ id: 7, email: "ada@example.com", name: "Ada", role: "a" });
  console.log("  inherited-only object passes:", v(polluted));
}
