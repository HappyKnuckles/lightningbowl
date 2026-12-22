// Generates src/app/core/models/generated/pattern-api.d.ts from the pattern API's spec, like
// `generate:ball-api` does for the ball API. Extra arguments go to openapi-typescript, e.g.
// `npm run generate:pattern-api -- --check`.
//
// - The spec comes from the deployed pattern API, since the patterns repo is private. Set
//   PATTERN_API_SPEC to a URL or a file (e.g. ../lightningbowl-patterns/openapi.json) to use another.
// - Only the public endpoints are kept, as the patterns repo's scripts/export_openapi.py does.
// - The pattern API (Flasgger) writes Swagger 2.0, which openapi-typescript 7 no longer reads,
//   so the spec is converted to OpenAPI 3 first.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SPEC = process.env.PATTERN_API_SPEC || "https://pattern.lightningbowl.de/apispec.json";
const PUBLIC_TAGS = new Set(["Patterns", "Search", "Categories", "Statistics"]);
const OUTPUT = "src/app/core/models/generated/pattern-api.d.ts";

const require = createRequire(import.meta.url);
const { convertObj } = require("swagger2openapi");

async function readSpec(source) {
  if (!/^https?:/.test(source)) return JSON.parse(readFileSync(source, "utf8"));
  const response = await fetch(source);
  if (!response.ok) throw new Error(`Could not fetch ${source}: ${response.status}`);
  return response.json();
}

const spec = await readSpec(SPEC);
const paths = Object.entries(spec.paths ?? {})
  .map(([path, operations]) => [
    path,
    Object.fromEntries(Object.entries(operations).filter(([, op]) => op.tags?.some((tag) => PUBLIC_TAGS.has(tag)))),
  ])
  .filter(([, operations]) => Object.keys(operations).length > 0)
  .sort(([a], [b]) => (a < b ? -1 : 1));
spec.paths = Object.fromEntries(paths);
spec.tags = (spec.tags ?? []).filter((tag) => PUBLIC_TAGS.has(tag.name));

const { openapi } = await convertObj(spec, { patch: true, warnOnly: true });

const dir = mkdtempSync(join(tmpdir(), "pattern-api-"));
try {
  const file = join(dir, "openapi.json");
  writeFileSync(file, JSON.stringify(openapi));
  const cli = require.resolve("openapi-typescript/bin/cli.js");
  execFileSync(process.execPath, [cli, file, "-o", OUTPUT, ...process.argv.slice(2)], { stdio: "inherit" });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
