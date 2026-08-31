export const TIERS = ["official", "verified", "community"] as const;
export const TARGETS = ["cli", "tui", "desktop", "web"] as const;

export type Tier = (typeof TIERS)[number];
export type Target = (typeof TARGETS)[number];

/** What a contributor writes into `registry/<id>.json`. */
export interface RegistrySource {
  id: string;
  name: string;
  tagline: string;
  description?: string;
  /** `owner/repo`. Omitted only for plugins that ship inside Gloomberb. */
  repo?: string;
  /** Tag or branch to install. Resolved to an immutable commit at build time. */
  ref?: string;
  author: { name: string; github?: string };
  categories: string[];
  /** Author's claim. The build overwrites it from a static import scan. */
  targets?: Target[];
  /** Third-party hosts the plugin contacts. Reviewed on the pull request. */
  hosts: string[];
  contributes: { panes: string[]; capabilities: string[]; broker: boolean };
  minGloomberb?: string;
  tier: Tier;
  bundled: boolean;
  featured?: boolean;
}

/** What `dist/registry.json` serves. Build-time fields are filled in. */
export interface RegistryPlugin extends RegistrySource {
  targets: Target[];
  commit?: string;
  stars: number;
  updatedAt?: string;
  readme?: string;
}

export interface RegistryFeed {
  version: 1;
  generatedAt: string;
  plugins: RegistryPlugin[];
}

const ID_PATTERN = /^[a-z][a-z0-9-]*$/;
const REPO_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * Reserved because Gloomberb migrates saved configuration by plugin id. A
 * community plugin claiming one of these would silently inherit another
 * plugin's stored settings.
 */
export const RESERVED_IDS = new Set([
  "application",
  "broker",
  "core",
  "gloomberb",
  "gloomberb-cloud",
  "settings",
  "system",
]);

export function validateSource(value: unknown, filename: string): RegistrySource {
  const errors: string[] = [];
  const fail = (message: string) => errors.push(`${filename}: ${message}`);

  if (!value || typeof value !== "object") throw new Error(`${filename}: not an object`);
  const entry = value as Record<string, unknown>;

  if (typeof entry.id !== "string" || !ID_PATTERN.test(entry.id)) {
    fail("id must be lowercase kebab-case");
  } else if (filename !== `${entry.id}.json`) {
    fail(`filename must match the id (${entry.id}.json)`);
  }

  if (typeof entry.name !== "string" || !entry.name.trim()) fail("name is required");
  if (typeof entry.tagline !== "string" || !entry.tagline.trim()) fail("tagline is required");
  if (typeof entry.tagline === "string" && entry.tagline.length > 80) {
    fail("tagline must be 80 characters or fewer so cards stay one line");
  }

  const author = entry.author as { name?: unknown } | undefined;
  if (!author || typeof author.name !== "string") fail("author.name is required");

  if (!Array.isArray(entry.categories) || entry.categories.length === 0) {
    fail("at least one category is required");
  }

  if (!Array.isArray(entry.hosts)) fail("hosts must be an array (use [] for none)");

  const contributes = entry.contributes as Record<string, unknown> | undefined;
  if (
    !contributes
    || !Array.isArray(contributes.panes)
    || !Array.isArray(contributes.capabilities)
    || typeof contributes.broker !== "boolean"
  ) {
    fail("contributes must have panes[], capabilities[], and broker");
  }

  if (typeof entry.tier !== "string" || !TIERS.includes(entry.tier as Tier)) {
    fail(`tier must be one of ${TIERS.join(", ")}`);
  }

  if (typeof entry.bundled !== "boolean") fail("bundled is required");

  if (entry.bundled === false) {
    if (typeof entry.repo !== "string" || !REPO_PATTERN.test(entry.repo)) {
      fail("repo must be owner/name for an installable plugin");
    }
    if (typeof entry.ref !== "string" || !entry.ref.trim()) {
      fail("ref is required so installs are pinned to a tag");
    }
  }

  if (entry.targets !== undefined) {
    if (!Array.isArray(entry.targets) || entry.targets.some((t) => !TARGETS.includes(t as Target))) {
      fail(`targets may only contain ${TARGETS.join(", ")}`);
    }
  }

  if (errors.length > 0) throw new Error(errors.join("\n"));
  return entry as unknown as RegistrySource;
}
