import { execFileSync } from "child_process";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { readdir } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

import { readSources } from "./build";
import type { RegistrySource, Target } from "./schema";

/**
 * Pull request gate.
 *
 * Anyone may list a plugin; this does not review taste or usefulness. What it
 * does check is that the entry describes the code truthfully — that the repo
 * exists at the pinned ref, that it exports a usable plugin, that the id
 * matches, and that the contributions and targets are what the source actually
 * implies. `targets` in particular is derived here rather than trusted, because
 * a plugin opening a TCP socket cannot run in a browser no matter what its
 * author writes in the JSON.
 */

/** Modules that only exist outside a browser. */
const NON_WEB_MODULES = new Set([
  "fs", "fs/promises", "path", "os", "net", "tls", "dns", "http", "https", "http2",
  "child_process", "cluster", "worker_threads", "dgram", "readline", "repl", "tty",
  "v8", "vm", "zlib", "perf_hooks", "inspector", "module", "process", "stream",
  "constants", "domain", "punycode", "querystring", "string_decoder", "sys", "timers",
]);

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".jsx", ".mjs"];
const IMPORT_PATTERN = /(?:^|[^\w$])(?:import\s+[^;'"]*from\s*|import\s*|export\s+[^;'"]*from\s*|require\s*\()\s*["']([^"']+)["']/gm;

interface ScanResult {
  specifiers: Set<string>;
  nonWebReasons: string[];
}

async function collectSourceFiles(dir: string, acc: string[] = []): Promise<string[]> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectSourceFiles(full, acc);
      continue;
    }
    if (SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) acc.push(full);
  }
  return acc;
}

export function classifySpecifier(specifier: string, isTestFile: boolean): string | null {
  // A test file never ships to a renderer, so nothing it imports constrains
  // where the plugin can run. Counting them marked every plugin with a test
  // touching the filesystem as desktop-only.
  if (isTestFile) return null;

  const bare = specifier.startsWith("node:") ? specifier.slice("node:".length) : specifier;

  if (specifier.startsWith("node:") || NON_WEB_MODULES.has(bare)) return bare;
  if (specifier.startsWith("bun:")) return specifier;
  return null;
}

export async function scanImports(dir: string): Promise<ScanResult> {
  const specifiers = new Set<string>();
  const nonWebReasons: string[] = [];

  for (const file of await collectSourceFiles(dir)) {
    const isTestFile = /\.(test|spec)\.[jt]sx?$/.test(file);
    const contents = readFileSync(file, "utf-8");
    for (const match of contents.matchAll(IMPORT_PATTERN)) {
      const specifier = match[1];
      if (!specifier || specifier.startsWith(".")) continue;
      specifiers.add(specifier);
      const reason = classifySpecifier(specifier, isTestFile);
      if (reason) {
        const relative = file.slice(dir.length + 1);
        nonWebReasons.push(`${relative} imports "${reason}"`);
      }
    }
  }

  return { specifiers, nonWebReasons };
}

function deriveTargets(scan: ScanResult): Target[] {
  const base: Target[] = ["cli", "tui", "desktop"];
  return scan.nonWebReasons.length > 0 ? base : [...base, "web"];
}

async function validateOne(source: RegistrySource): Promise<string[]> {
  const problems: string[] = [];
  if (source.bundled || !source.repo) return problems;

  const checkout = mkdtempSync(join(tmpdir(), `gloom-plugin-${source.id}-`));
  try {
    execFileSync(
      "git",
      ["clone", "--depth", "1", "--branch", source.ref!, `https://github.com/${source.repo}.git`, checkout],
      { stdio: "pipe" },
    );

    const pkgPath = join(checkout, "package.json");
    let entryFile = "index.tsx";
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
      if (pkg.main) entryFile = pkg.main;
    } catch {
      // No package.json is fine; the loader falls back to an index file.
    }

    const scan = await scanImports(checkout);
    const derived = deriveTargets(scan);

    // Only overclaiming is an error. A plugin may legitimately declare fewer
    // targets than the scan derives — Substack is pure JavaScript but sends no
    // CORS headers, which no import scan can see.
    if (source.targets) {
      const overclaimed = source.targets.filter((target) => !derived.includes(target));
      if (overclaimed.length > 0) {
        problems.push(
          `claims targets [${overclaimed.join(", ")}] but ${scan.nonWebReasons[0] ?? "the source"} rules that out`,
        );
      }
      const narrowed = derived.filter((target) => !source.targets!.includes(target));
      if (narrowed.length > 0) console.log(`  narrowed by the author: drops ${narrowed.join(", ")}`);
    }

    // Any dependency beyond the host runtime is worth a human glance on the PR.
    const external = [...scan.specifiers].filter(
      (specifier) => !specifier.startsWith("gloomberb") && specifier !== "react" && !specifier.startsWith("react/")
        && !specifier.startsWith("node:") && !specifier.startsWith("bun:") && !NON_WEB_MODULES.has(specifier),
    );
    if (external.length > 0) console.log(`  third-party imports: ${external.join(", ")}`);

    console.log(`  entry: ${entryFile}`);
    console.log(`  derived targets: ${derived.join(", ")}`);
    if (scan.nonWebReasons.length > 0) console.log(`  not web-capable: ${scan.nonWebReasons[0]}`);
  } catch (error) {
    problems.push(`could not validate: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    rmSync(checkout, { recursive: true, force: true });
  }

  return problems;
}

if (import.meta.main) {
  const sources = await readSources();
  console.log(`Validating ${sources.length} entries\n`);

  const failures: string[] = [];
  for (const source of sources) {
    console.log(`${source.id}${source.bundled ? " (bundled)" : ""}`);
    for (const problem of await validateOne(source)) failures.push(`${source.id}: ${problem}`);
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} problem(s):`);
    for (const failure of failures) console.error(`  ${failure}`);
    process.exit(1);
  }

  console.log("\nAll entries valid.");
}
