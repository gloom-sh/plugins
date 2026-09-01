import { mkdir, readdir, readFile, writeFile } from "fs/promises";
import { join } from "path";

import {
  RESERVED_IDS,
  validateSource,
  type RegistryFeed,
  type RegistryPlugin,
  type RegistrySource,
  type Target,
} from "./schema";

/**
 * Builds `dist/registry.json` from `registry/*.json`.
 *
 * Everything a contributor cannot be trusted to keep accurate is resolved here
 * instead of being read from their entry: the commit a ref points at, the star
 * count, the README, and the last push date. `validate.ts` additionally derives
 * `targets` by actually loading the plugin.
 */

const ROOT = new URL("..", import.meta.url).pathname;
const REGISTRY_DIR = join(ROOT, "registry");
const DIST_DIR = join(ROOT, "dist");

const GITHUB_API = "https://api.github.com";
const token = process.env.GITHUB_TOKEN;

async function github<T>(path: string): Promise<T | null> {
  const response = await fetch(`${GITHUB_API}${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "gloomberb-plugin-registry",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) {
    console.warn(`  GitHub ${response.status} for ${path}`);
    return null;
  }
  return (await response.json()) as T;
}

export async function readSources(): Promise<RegistrySource[]> {
  const files = (await readdir(REGISTRY_DIR)).filter((name) => name.endsWith(".json")).sort();
  const sources: RegistrySource[] = [];
  const seen = new Set<string>();

  for (const file of files) {
    const raw = JSON.parse(await readFile(join(REGISTRY_DIR, file), "utf-8"));
    const entry = validateSource(raw, file);

    if (seen.has(entry.id)) throw new Error(`${file}: duplicate plugin id "${entry.id}"`);
    seen.add(entry.id);

    // Bundled entries describe plugins that already own these ids inside the app.
    if (!entry.bundled && RESERVED_IDS.has(entry.id)) {
      throw new Error(`${file}: "${entry.id}" is reserved for a built-in plugin`);
    }

    sources.push(entry);
  }

  return sources;
}

async function enrich(source: RegistrySource): Promise<RegistryPlugin> {
  const targets: Target[] = source.targets ?? ["cli", "tui", "desktop", "web"];

  if (source.bundled || !source.repo) {
    // Bundled plugins ship with the app; there is no repo to measure.
    return { ...source, targets, stars: 0 };
  }

  console.log(`- ${source.id} (${source.repo})`);

  const [repo, commit, readme] = await Promise.all([
    github<{ stargazers_count: number; pushed_at: string }>(`/repos/${source.repo}`),
    source.ref
      ? github<{ sha: string }>(`/repos/${source.repo}/commits/${encodeURIComponent(source.ref)}`)
      : Promise.resolve(null),
    fetchReadme(source.repo),
  ]);

  return {
    ...source,
    targets,
    stars: repo?.stargazers_count ?? 0,
    ...(repo?.pushed_at ? { updatedAt: repo.pushed_at } : {}),
    ...(commit?.sha ? { commit: commit.sha } : {}),
    ...(readme ? { readme } : {}),
  };
}

/**
 * Read from HEAD rather than the pinned ref. `commit` pins the code a user
 * installs; the README is documentation, and pinning it means a docs fix stays
 * invisible on the site until the author cuts a release.
 */
async function fetchReadme(repo: string): Promise<string | null> {
  const response = await fetch(
    `https://raw.githubusercontent.com/${repo}/HEAD/README.md`,
    { headers: { "User-Agent": "gloomberb-plugin-registry" } },
  );
  if (!response.ok) return null;
  const text = await response.text();
  // Detail pages render this inline; a runaway README should not bloat the feed.
  return text.length > 60_000 ? `${text.slice(0, 60_000)}\n\n…` : text;
}

function sortPlugins(plugins: RegistryPlugin[]): RegistryPlugin[] {
  const tierRank = { official: 0, verified: 1, community: 2 } as const;
  return [...plugins].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if (a.tier !== b.tier) return tierRank[a.tier] - tierRank[b.tier];
    if (a.stars !== b.stars) return b.stars - a.stars;
    return a.name.localeCompare(b.name);
  });
}

if (import.meta.main) {
  const sources = await readSources();
  console.log(`Building ${sources.length} entries`);

  const plugins = sortPlugins(await Promise.all(sources.map(enrich)));
  const feed: RegistryFeed = {
    version: 1,
    generatedAt: new Date().toISOString(),
    plugins,
  };

  await mkdir(DIST_DIR, { recursive: true });
  await writeFile(join(DIST_DIR, "registry.json"), `${JSON.stringify(feed, null, 2)}\n`);

  const installable = plugins.filter((plugin) => !plugin.bundled).length;
  console.log(`Wrote dist/registry.json — ${plugins.length} plugins, ${installable} installable`);
}
