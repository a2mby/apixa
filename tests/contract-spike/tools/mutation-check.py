# One-off mutation check for the PR #168 regressions (not CI). Run from the repository root: python3 tests/contract-spike/tools/mutation-check.py
# It temporarily reverts one fix at a time in support/*.ts, runs the three regression suites, prints the failures, then restores the file.
import subprocess, shutil, sys, re
root="tests/contract-spike/support/"
muts=[
 ("#1 required query treated as optional", "contract-plan.ts", "optional: required.length === 0,", "optional: true,"),
 ("#2 optional body ignored", "contract-plan.ts", "const optional = body.required !== true;", "const optional = false;"),
 ("#3 path+op params concatenated (no override)", "contract-checks.ts", "      merged.set(key, p);", "      if (!merged.has(key)) merged.set(key, p);"),
 ("#4 inline error schemas dropped", "contract-plan.ts", "        const key = name ? `#${name}` : canonical(schema);", "        if (!name) continue;\n        const key = `#${name}`;"),
 ("#5 constant collisions ignored", "contract-plan.ts", "    for (let i = 2; taken.has(candidate); i++) candidate = `${base}_${i}`;", ""),
 ("#6 prefix not on a segment boundary", "contract-profile.ts", "if (path === base || path.startsWith(`${base}/`))", "if (path.startsWith(base))"),
 ("#7 range success ignored", "contract-plan.ts", ".filter((s) => /^2(\\d\\d|XX)$/.test(s))", ".filter((s) => /^2\\d\\d$/.test(s))"),
 ("#8 HEAD/OPTIONS skipped", "contract-checks.ts", 'const METHODS = ["get", "put", "post", "delete", "patch", "head", "options"];', 'const METHODS = ["get", "put", "post", "delete", "patch"];'),
 ("#9 nested ref pointer dropped", "contract-plan.ts", 'out[k] = m ? `${schemaId(decodeURIComponent(m[1]!))}${m[2] ? `#${m[2]}` : ""}` : v;', 'out[k] = m ? `${schemaId(decodeURIComponent(m[1]!))}` : v;'),
 ("bodiless error not added to union", "contract-plan.ts", 'if (bodiless && list.length > 0) list.push({ schema: { type: "null" }, type: "null" });', ''),
 ("path-param constraints unchecked", "contract-profile.ts", 'if (constraints.length)\n          report(\n            "APX036",\n            pAt,\n            `path parameter', 'if (false)\n          report(\n            "APX036",\n            pAt,\n            `path parameter'),
 ("list builtin treated as covered despite maxItems", "contract-plan.ts", 'Object.keys(schema).every((k) => k === "type" || k === "items" || DESCRIPTIVE_KEYS.has(k))', 'true'),
 ("constName folds digits", "contract-plan.ts", '/_([A-Za-z])/g', '/_(\\w)/g'),
 ("a nullable builtin (getBy) treated as list-covered", "contract-plan.ts", '  getAll: "list",', '  getAll: "list",\n  getBy: "list",'),
 ("contract name not checked against generated identifiers", "contract-plan.ts", '    RESERVED_WORDS.has(options.name) ||\n    GENERATED_IDENTIFIERS.has(options.name)', '    RESERVED_WORDS.has(options.name)'),
 ("secure is no longer the default", "contract-profile.ts", 'options.secure !== false', 'options.secure === true'),
 ("profile accepted without semver", "contract-profile.ts", '!/^1\\.\\d+\\.\\d+$/.test(hints.profile)', 'false'),
 ("profile version accepts non-strings", "contract-profile.ts", 'typeof hints.profile !== "string" || ', ''),
 ("sidecar facts only for used resources", "contract-plan.ts", 'Object.entries(resourceHints).map(([name, h]) => [', 'Object.entries(resourceHints).filter(([n]) => byResource.has(n)).map(([name, h]) => ['),
 ("malformed resources map treated as empty", "contract-profile.ts", 'if (hints?.resources !== undefined && !isObj(hints.resources))', 'if (false)'),
 ("non-object resource entry skipped silently", "contract-profile.ts", '    if (!isObj(r)) {\n      report(\n        "APX071",\n        at,', '    if (!isObj(r)) {\n      if (r === undefined) report(\n        "APX071",\n        at,'),
 ("contractServers not reserved", "contract-profile.ts", '  "contractServers",\n', ''),
 ("OAuth scopes dropped", "contract-plan.ts", "      security: op.security ?? doc.security ?? [],", "      security: (op.security ?? doc.security ?? []).map((r: any) => Object.fromEntries(Object.keys(r).map((k) => [k, []]))),"),
]
res=[]
for name,f,old,new in muts:
    p=root+f
    src=open(p).read()
    assert old in src, (name, "pattern not found")
    open(p,"w").write(src.replace(old,new,1))
    try:
        r=subprocess.run(["npx","vitest","run","tests/contract-spike/contract-plan.test.ts","tests/contract-spike/contract-profile.test.ts","tests/contract-spike/edge-generation.test.ts"],capture_output=True,text=True,timeout=300)
        out=re.sub(r"\x1b\[[0-9;]*m","",r.stdout+r.stderr)
        m=re.search(r"Tests\s+(.*)",out)
        res.append((name,m.group(1) if m else out[-200:]))
    finally:
        open(p,"w").write(src)
for n,r in res: print(f"{n:50s} -> {r}")
