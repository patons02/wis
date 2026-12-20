import fs from "node:fs";
import path from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { parseDocument, visit, isAlias, isNode } from "yaml";

export class Invalid extends Error {
  constructor(
    public code: string,
    message: string,
    public location = "",
  ) {
    super(message);
  }
}
const ajv = new Ajv2020({ strictRequired: false });
export function validate(schema: string, value: unknown) {
  if (!ajv.getSchema(schema)) {
    const url = new URL(
      "../../schemas/" + schema + ".schema.json",
      import.meta.url,
    );
    ajv.addSchema(JSON.parse(fs.readFileSync(url, "utf8")), schema);
  }
  const check = ajv.getSchema(schema)!;
  if (!check(value))
    throw new Invalid(
      "WIS009",
      ajv.errorsText(check.errors),
      check.errors?.[0].instancePath,
    );
}
export function rootDir() {
  let dir = process.cwd();
  while (!fs.existsSync(path.join(dir, ".engineering"))) {
    if (fs.existsSync(path.join(dir, ".git")) || path.dirname(dir) === dir)
      throw new Invalid("WIS003", "Missing .engineering directory");
    dir = path.dirname(dir);
  }
  return dir;
}
export function safe(root: string, name: string) {
  if (
    path.isAbsolute(name) ||
    name.includes("\\") ||
    name.includes("\0") ||
    name.split("/").some((x) => !x || x === "." || x === "..")
  )
    throw new Invalid("WIS006", "Invalid path " + name);
  let p = root;
  for (const part of name.split("/")) {
    p = path.join(p, part);
    if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink())
      throw new Invalid("WIS006", "Symlink " + name);
  }
  return p;
}
function file(root: string, name: string) {
  const p = safe(root, name);
  if (!fs.statSync(p, { throwIfNoEntry: false })?.isFile())
    throw new Invalid("WIS003", "Missing file " + name);
  return p;
}
function read<T>(root: string, name: string, schema: string): T {
  const p = file(root, name);
  if (fs.statSync(p).size > 262144)
    throw new Invalid("WIS009", "Oversized YAML");
  const doc = parseDocument(fs.readFileSync(p, "utf8"), {
    version: "1.2",
    stringKeys: true,
  });
  if (doc.errors.length || doc.warnings.length)
    throw new Invalid("WIS009", String(doc.errors[0] ?? doc.warnings[0]));
  visit(doc, (_, node) => {
    if (isAlias(node) || (isNode(node) && node.tag))
      throw new Invalid("WIS009", "Aliases and tags are disabled");
  });
  const value = doc.toJS({ maxAliasCount: 0 });
  validate(schema, value);
  return value;
}
type Id = { id: string };
type Item = {
  metadata: {
    id: string;
    title: string;
    jiraDigest?: string;
    githubIssue?: string;
    githubDigest?: string;
  };
  spec: {
    type: string;
    requirements: Id[];
    fixtures?: (Id & { path: string })[];
    context?: { references: string[] };
    scope: { include: string[]; exclude?: string[] };
    acceptance: (Id & { requirements: string[]; check: string })[];
    verification: { checks: (Id & { target: string; runner: string })[] };
    reproduction?: { regressionCheck: string };
    invariants?: { check: string }[];
  };
};
function ids(xs: Id[]) {
  const set = new Set(xs.map((x) => x.id));
  if (set.size !== xs.length) throw new Invalid("WIS007", "Duplicate ID");
  return set;
}
export function readItem(root: string, key: string) {
  if (!/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(key))
    throw new Invalid("WIS009", "Invalid key");
  const dir = ".engineering/work-items/" + key + "/";
  const item = read<Item>(root, dir + "work-item.yaml", "work-item");
  if (item.metadata.id !== key)
    throw new Invalid("WIS009", "Mismatched ticket key");
  return item;
}
export function profiles(root: string) {
  const team = read<{
    spec: {
      required: string[];
      protectedPaths: string[];
      maxSecondsPerCheck: number;
    };
  }>(root, ".engineering/team.yaml", "team").spec;
  const repo = read<{
    spec: {
      required: string[];
      build?: "wis-typescript";
      runners: Record<string, { targets: string[] }>;
    };
  }>(root, ".engineering/repository.yaml", "repository").spec;
  return { team, repo };
}
export function resolve(root: string, key: string) {
  const item = readItem(root, key);
  const dir = ".engineering/work-items/" + key + "/";
  const { team, repo } = profiles(root);
  const s = item.spec;
  const requirements = ids(s.requirements),
    checks = ids(s.verification.checks);
  ids(s.fixtures ?? []);
  ids(s.acceptance);
  const covered = new Set<string>(),
    used = new Set<string>();
  for (const ac of s.acceptance) {
    for (const id of ac.requirements) {
      if (!requirements.has(id))
        throw new Invalid("WIS002", "Unknown requirement " + id);
      covered.add(id);
    }
    used.add(ac.check);
  }
  for (const id of requirements)
    if (!covered.has(id)) throw new Invalid("WIS001", "Uncovered " + id);
  if (s.reproduction) used.add(s.reproduction.regressionCheck);
  for (const inv of s.invariants ?? []) used.add(inv.check);
  for (const id of used)
    if (!checks.has(id)) throw new Invalid("WIS002", "Unknown check " + id);
  for (const id of checks)
    if (!used.has(id)) throw new Invalid("WIS002", "Unused check " + id);
  for (const f of s.fixtures ?? []) file(root, dir + f.path);
  for (const p of s.context?.references ?? []) file(root, p);
  for (const p of [
    ...s.scope.include,
    ...(s.scope.exclude ?? []),
    ...team.protectedPaths,
  ])
    safe(root, p);
  const jobs: { id: string; origin: string; targets: string[] }[] = [];
  for (const id of new Set([...team.required, ...repo.required])) {
    if (!Object.hasOwn(repo.runners, id))
      throw new Invalid("WIS004", "Missing runner " + id);
    if (checks.has(id) || !repo.runners[id].targets.length)
      throw new Invalid("WIS005", "Invalid mandatory check " + id);
    jobs.push({
      id,
      origin: team.required.includes(id) ? "team" : "repository",
      targets: [...repo.runners[id].targets].sort(),
    });
  }
  for (const c of s.verification.checks) {
    if (
      c.runner !== "acceptance" ||
      !Object.hasOwn(repo.runners, c.runner) ||
      repo.runners[c.runner].targets.length
    )
      throw new Invalid("WIS004", "Invalid acceptance runner " + c.runner);
    if (!c.target.startsWith("tests/") || !c.target.endsWith(".test.mjs"))
      throw new Invalid("WIS006", "Invalid target");
    jobs.push({ id: c.id, origin: "item", targets: [dir + c.target] });
  }
  for (const job of jobs) for (const target of job.targets) file(root, target);
  jobs.sort((a, b) => a.id.localeCompare(b.id, "en"));
  return { item, team, repo, jobs };
}
