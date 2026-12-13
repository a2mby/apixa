// Reproduces the "Ajv security" measurements in ../README.md. Build-time only (needs the tools dependencies).
// node --expose-gc bench-allerrors.mjs   (run from a directory where `npm install` of ../tools/package.json was done)
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
const schema = {
  type: "object",
  required: ["items", "meta"],
  additionalProperties: false,
  properties: {
    items: { type: "array", items: { $ref: "#/$defs/User" } },
    meta: { type: "object", additionalProperties: { type: "string", format: "email" } },
    tags: { type: "array", uniqueItems: true, items: { type: "object" } },
  },
  $defs: {
    User: {
      type: "object",
      required: ["id", "email"],
      additionalProperties: false,
      properties: { id: { type: "integer" }, email: { type: "string", format: "email" } },
    },
  },
};
function run(allErrors, formatsMode) {
  const ajv = new Ajv2020({ allErrors, strict: true });
  addFormats(ajv, { mode: formatsMode });
  const v = ajv.compile(schema);
  const out = {};
  const time = (label, data) => {
    global.gc?.();
    const m0 = process.memoryUsage().heapUsed;
    const t0 = performance.now();
    const ok = v(data);
    const ms = performance.now() - t0;
    out[label] = {
      ok,
      errors: v.errors?.length ?? 0,
      ms: +ms.toFixed(1),
      heapMB: +((process.memoryUsage().heapUsed - m0) / 1e6).toFixed(1),
    };
  };
  time("100k invalid items", {
    items: Array.from({ length: 100000 }, (_, i) => ({ id: String(i), email: "x", extra: 1 })),
    meta: {},
  });
  time("100k valid items", {
    items: Array.from({ length: 100000 }, (_, i) => ({ id: i, email: "a@b.co" })),
    meta: {},
  });
  time("300k bad meta emails", {
    items: [],
    meta: Object.fromEntries(Array.from({ length: 300000 }, (_, i) => [`k${i}`, "nope"])),
  });
  time("uniqueItems 4k objects (invalid root first)", {
    items: 1,
    meta: {},
    tags: Array.from({ length: 4000 }, (_, i) => ({ i })),
  });
  time("email 200k-char local part", { items: [], meta: { a: "a".repeat(200000) + "@" } });
  time("email 20k-char dotted", { items: [], meta: { a: "a.".repeat(10000) + "@x" } });
  return out;
}
for (const mode of ["full", "fast"]) {
  for (const allErrors of [true, false]) {
    console.log(`\n== allErrors=${allErrors} formats=${mode}`);
    console.table(run(allErrors, mode));
  }
}
