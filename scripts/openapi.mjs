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
//       Regenerates tests/types/generated/openapi.ts (openapi-typescript) and
//       go/internal/apispec/openapi.gen.go (oapi-codegen, types only).
//   node scripts/openapi.mjs check [--ts] [--go]
//       Fails when a generated file differs from what the vendored spec gives.
//       CI runs it; it never writes into the repository.
//
// Without --ts/--go both generators run.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const upstreamRepo = "Arc-pay/openapi";
const specFile = "openapi.bundled.yaml";
const spec = join(root, "openapi", specFile);
const source = join(root, "openapi", "SOURCE");
// Outside src/: only the type-level contract test reads it, so it never reaches
// the published bundles, and the frontend workspace knip (project src/**) does
// not report it as an unused file.
const tsOut = join(root, "tests", "types", "generated", "openapi.ts");
// The frontend workspace runs `prettier --check` over this package with
// frontend/.prettierrc.json; the generated file is formatted with the same
// options, set here explicitly so a standalone checkout gives the same bytes.
const prettierOptions = {
  parser: "typescript",
  semi: true,
  singleQuote: false,
  tabWidth: 2,
  trailingComma: "all",
  printWidth: 100,
  bracketSpacing: true,
  arrowParens: "always",
  endOfLine: "lf",
};
const goModule = join(root, "go", "internal", "apispec");
const goOut = join(goModule, "openapi.gen.go");

/**
 * @param {string} cmd
 * @param {string[]} args
 * @param {{ cwd?: string }} [options]
 */
function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  });
}

/** @typedef {{ ts: boolean, go: boolean, check: boolean, ref?: string, from?: string }} Flags */

/**
 * @param {string[]} argv
 * @returns {Flags}
 */
function parseArgs(argv) {
  /** @type {Flags} */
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

/** @param {string} out */
async function generateTs(out) {
  // Loaded here: the CI go job runs `check --go` without node_modules.
  const { default: openapiTS, astToString, COMMENT_HEADER } = await import("openapi-typescript");
  const { format } = await import("prettier");
  const ast = await openapiTS(pathToFileURL(spec), {
    alphabetize: true,
    defaultNonNullable: false,
    silent: true,
  });
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, await format(`${COMMENT_HEADER}${astToString(ast)}`, prettierOptions));
}

/** @param {string} out */
function generateGo(out) {
  run("go", ["tool", "oapi-codegen", "-config", "oapi-codegen.yaml", "-o", out, spec], {
    cwd: goModule,
  });
}

/** @param {Flags} flags */
function upstream(flags) {
  if (flags.from) {
    const ref = flags.ref ?? "origin/dev";
    const git = (/** @type {string[]} */ ...args) =>
      run("git", ["-C", resolve(flags.from), ...args]);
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

/** @param {Flags} flags */
async function generate(flags) {
  if (flags.ts) await generateTs(tsOut);
  if (flags.go) generateGo(goOut);
}

/** @param {Flags} flags */
async function check(flags) {
  const dir = mkdtempSync(join(tmpdir(), "arcpay-openapi-"));
  const stale = [];
  try {
    /** @type {{ file: string, gen: (out: string) => unknown, name: string }[]} */
    const targets = [
      flags.ts && { file: tsOut, gen: generateTs, name: "openapi.ts" },
      flags.go && { file: goOut, gen: generateGo, name: "openapi.gen.go" },
    ].filter((target) => target !== false);
    for (const { file, gen, name } of targets) {
      const fresh = join(dir, name);
      await gen(fresh);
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

/** @param {Flags} flags */
async function sync(flags) {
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
  await generate({ ts: true, go: true });
  console.log(`synced ${upstreamRepo}@${sha}`);
}

const [command, ...rest] = process.argv.slice(2);
const flags = parseArgs(rest);
if (command === "sync") await sync(flags);
else if (command === "generate") await generate(flags);
else if (command === "check") await check(flags);
else {
  console.error("usage: node scripts/openapi.mjs sync|generate|check [--ts] [--go]");
  process.exit(2);
}
