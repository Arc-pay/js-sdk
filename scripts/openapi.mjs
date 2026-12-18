// Vendored public OpenAPI spec and the types generated from it.
//
//   node scripts/openapi.mjs sync [--ref dev] [--from <openapi checkout>]
//       Copies openapi.bundled.yaml of Arc-pay/openapi at <ref> into
//       openapi/openapi.bundled.yaml, records the commit in openapi/SOURCE and
//       regenerates. Without --from it reads GitHub through `gh` (needs access to
//       the private repository); with --from it reads `git show <ref>` of a local
//       checkout (ref defaults to origin/dev there).
//   node scripts/openapi.mjs sync --check [--ref dev] [--from <checkout>]
//       Fails when the vendored spec differs from the upstream one.
//   node scripts/openapi.mjs generate [--ts] [--go]
//       Regenerates src/server/generated/openapi.ts (openapi-typescript) and
//       go/internal/apispec/openapi.gen.go (oapi-codegen, types only).
//   node scripts/openapi.mjs check [--ts] [--go]
//       Fails when a generated file differs from what the vendored spec gives.
//       CI runs it; it never writes into the repository.
//
// Without --ts/--go both generators run.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const upstreamRepo = "Arc-pay/openapi";
const specFile = "openapi.bundled.yaml";
const spec = join(root, "openapi", specFile);
const source = join(root, "openapi", "SOURCE");
const tsOut = join(root, "src", "server", "generated", "openapi.ts");
const goModule = join(root, "go", "internal", "apispec");
const goOut = join(goModule, "openapi.gen.go");

function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  });
}

function parseArgs(argv) {
  const flags = { ts: false, go: false, check: false, ref: undefined, from: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--ts") flags.ts = true;
    else if (arg === "--go") flags.go = true;
    else if (arg === "--check") flags.check = true;
    else if (arg === "--ref") flags.ref = argv[++i];
    else if (arg === "--from") flags.from = argv[++i];
    else throw new Error(`unknown argument ${arg}`);
  }
  if (!flags.ts && !flags.go) flags.ts = flags.go = true;
  return flags;
}

function generateTs(out) {
  run("pnpm", [
    "exec",
    "openapi-typescript",
    spec,
    "--output",
    out,
    "--default-non-nullable",
    "false",
    "--alphabetize",
  ]);
}

function generateGo(out) {
  run("go", ["tool", "oapi-codegen", "-config", "oapi-codegen.yaml", "-o", out, spec], {
    cwd: goModule,
  });
}

function upstream(flags) {
  if (flags.from) {
    const ref = flags.ref ?? "origin/dev";
    const git = (...args) => run("git", ["-C", resolve(flags.from), ...args]);
    return { body: git("show", `${ref}:${specFile}`), sha: git("rev-parse", ref).trim() };
  }
  const ref = flags.ref ?? "dev";
  const sha = run("gh", ["api", `repos/${upstreamRepo}/commits/${ref}`, "--jq", ".sha"]).trim();
  const body = run("gh", [
    "api",
    "-H",
    "Accept: application/vnd.github.raw",
    `repos/${upstreamRepo}/contents/${specFile}?ref=${sha}`,
  ]);
  return { body, sha };
}

function generate(flags) {
  if (flags.ts) generateTs(tsOut);
  if (flags.go) generateGo(goOut);
}

function check(flags) {
  const dir = mkdtempSync(join(tmpdir(), "arcpay-openapi-"));
  const stale = [];
  try {
    const targets = [
      flags.ts && { file: tsOut, gen: generateTs, name: "openapi.ts" },
      flags.go && { file: goOut, gen: generateGo, name: "openapi.gen.go" },
    ].filter(Boolean);
    for (const { file, gen, name } of targets) {
      const fresh = join(dir, name);
      gen(fresh);
      if (readFileSync(fresh, "utf8") !== readFileSync(file, "utf8")) stale.push(file);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (stale.length > 0) {
    for (const file of stale) console.error(`stale: ${file}`);
    console.error("Run `pnpm generate:api` and commit the result.");
    process.exit(1);
  }
  console.log("generated API types match openapi/openapi.bundled.yaml");
}

function sync(flags) {
  const { body, sha } = upstream(flags);
  if (flags.check) {
    if (body !== readFileSync(spec, "utf8")) {
      console.error(
        `openapi/${specFile} differs from ${upstreamRepo}@${sha}; run \`pnpm sync:api\`.`,
      );
      process.exit(1);
    }
    console.log(`openapi/${specFile} matches ${upstreamRepo}@${sha}`);
    return;
  }
  writeFileSync(spec, body);
  writeFileSync(source, `${upstreamRepo}@${sha} ${specFile}\n`);
  generate({ ts: true, go: true });
  console.log(`synced ${upstreamRepo}@${sha}`);
}

const [command, ...rest] = process.argv.slice(2);
const flags = parseArgs(rest);
if (command === "sync") sync(flags);
else if (command === "generate") generate(flags);
else if (command === "check") check(flags);
else {
  console.error("usage: node scripts/openapi.mjs sync|generate|check [--ts] [--go]");
  process.exit(2);
}
