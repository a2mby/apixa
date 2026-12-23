/** SCH-10: a schema is TYPED, so no keyword is silently inapplicable. Pure and dependency-free. */
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Static ReDoS heuristic. Best effort, NOT a proof: nested quantifiers and overlong patterns are refused. */
export function patternProblem(pattern: string): string | undefined {
  if (pattern.length > 256) return `longer than 256 characters (${pattern.length})`;
  try {
    new RegExp(pattern, "u");
  } catch (error) {
    return `not a valid ECMAScript regular expression with the u flag (${(error as Error).message})`;
  }
  if (
    /\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)[+*]|\((?:[^()\\]|\\.)*[+*](?:[^()\\]|\\.)*\)\{\d*,\d*\}/.test(
      pattern,
    )
  )
    return "nested quantifier (a quantified group containing a quantifier), the classic catastrophic-backtracking shape";
  return undefined;
}

/** Keywords that apply only to a value of one of these JSON types. */
const APPLIES_TO: Readonly<Record<string, readonly string[]>> = {
  ...Object.fromEntries(
    [
      "properties",
      "patternProperties",
      "additionalProperties",
      "propertyNames",
      "unevaluatedProperties",
      "required",
      "minProperties",
      "maxProperties",
      "dependentRequired",
      "dependentSchemas",
    ].map((k) => [k, ["object"]]),
  ),
  ...Object.fromEntries(
    [
      "items",
      "prefixItems",
      "contains",
      "minContains",
      "maxContains",
      "unevaluatedItems",
      "minItems",
      "maxItems",
      "uniqueItems",
    ].map((k) => [k, ["array"]]),
  ),
  ...Object.fromEntries(["minLength", "maxLength", "pattern"].map((k) => [k, ["string"]])),
  ...Object.fromEntries(
    ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf"].map((k) => [
      k,
      ["number"],
    ]),
  ),
  format: ["number", "string"],
};

const allows = (types: readonly string[], type: string): boolean =>
  types.includes(type) || (type === "integer" && types.includes("number"));
const applies = (types: readonly string[], type: string): boolean =>
  types.includes(type) || (type === "number" && types.includes("integer"));

/**
 * The typing problems of one root schema and its subschemas. `context` is the type of the value the schema is applied to
 * when another schema already states it: an `allOf` member, `not` or `then` sees the same value as its parent, so it
 * inherits the parent's type; a property or an array item is a new value and starts without one. The rule is the one Ajv's
 * strict mode applies (`strictTypes`, `strictTuples`, `strictSchema`), so a schema without problems compiles.
 */
export function typingProblems(
  schema: unknown,
  at: string,
  report: (at: string, message: string) => void,
  context: readonly string[] = [],
): void {
  if (!isObj(schema)) return;
  const own = [schema.type].flat().filter((t): t is string => typeof t === "string");
  let types: readonly string[] = context;
  if (own.length > 0) {
    if (context.length === 0) types = own;
    else {
      for (const t of own)
        if (!allows(context, t))
          report(
            `${at}.type`,
            `type ${JSON.stringify(t)} can never hold: the schema that applies this one allows only ${context.join(", ")}`,
          );
      types = context.flatMap((t) =>
        allows(own, t) ? [t] : t === "number" && own.includes("integer") ? ["integer"] : [],
      );
    }
  }
  for (const [keyword, needs] of Object.entries(APPLIES_TO))
    if (schema[keyword] !== undefined && !needs.some((t) => applies(types, t)))
      report(
        `${at}.${keyword}`,
        `${keyword} applies only to type ${needs.join(" or ")}, which the schema does not state: add \`type\``,
      );

  const tuple = schema.prefixItems;
  if (Array.isArray(tuple)) {
    const n = tuple.length;
    if (schema.minItems !== n || (schema.maxItems !== n && schema.items !== false))
      report(
        `${at}.prefixItems`,
        `a tuple of ${n} needs minItems: ${n} and either maxItems: ${n} or items: false`,
      );
  }
  if (schema.if !== undefined && schema.then === undefined && schema.else === undefined)
    report(`${at}.if`, "`if` without `then` or `else` has no effect");
  for (const k of ["then", "else"])
    if (schema[k] !== undefined && schema.if === undefined)
      report(`${at}.${k}`, `\`${k}\` without \`if\` has no effect`);
  for (const k of ["minContains", "maxContains"])
    if (schema[k] !== undefined && schema.contains === undefined)
      report(`${at}.${k}`, `\`${k}\` without \`contains\` has no effect`);
  if (schema.contains !== undefined) {
    const { minContains: min, maxContains: max } = schema;
    if (min === 0 && max === undefined)
      report(`${at}.minContains`, "`minContains: 0` without `maxContains` turns `contains` off");
    if (typeof min === "number" && typeof max === "number" && min > max)
      report(`${at}.minContains`, "`minContains` is above `maxContains`: no value is valid");
  }
  if (isObj(schema.properties) && isObj(schema.patternProperties))
    for (const pattern of Object.keys(schema.patternProperties)) {
      if (patternProblem(pattern) !== undefined) continue; // APX083: never run a pattern the guard refuses
      const regex = new RegExp(pattern, "u");
      for (const name of Object.keys(schema.properties))
        if (regex.test(name))
          report(
            `${at}.patternProperties.${pattern}`,
            `the property ${JSON.stringify(name)} also matches this pattern, so two schemas apply to it`,
          );
    }

  const visit = (key: string, inherited: readonly string[]) =>
    typingProblems(schema[key], `${at}.${key}`, report, inherited);
  const visitMap = (key: string, inherited: readonly string[]) => {
    if (isObj(schema[key]))
      for (const [name, sub] of Object.entries(schema[key]))
        typingProblems(sub, `${at}.${key}.${name}`, report, inherited);
  };
  const visitList = (key: string, inherited: readonly string[]) => {
    if (Array.isArray(schema[key]))
      schema[key].forEach((sub, i) => typingProblems(sub, `${at}.${key}[${i}]`, report, inherited));
  };
  for (const k of ["allOf", "anyOf", "oneOf"]) visitList(k, types);
  for (const k of ["not", "if", "then", "else"]) visit(k, types);
  visitMap("dependentSchemas", types);
  visit("propertyNames", ["string"]);
  for (const k of [
    "items",
    "contains",
    "additionalProperties",
    "unevaluatedProperties",
    "unevaluatedItems",
  ])
    visit(k, []);
  visitList("prefixItems", []);
  for (const k of ["properties", "patternProperties", "$defs"]) visitMap(k, []);
}
