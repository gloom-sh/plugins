# Gloomberb plugin registry

The catalog behind the `PL` marketplace pane in [Gloomberb](https://github.com/gloom-sh/gloomberb) and the [plugin directory](https://gloom.sh/plugins) on the website.

One JSON file per plugin in `registry/`. Open a pull request to add yours.

## Listing a plugin

Anyone can list a plugin. There is no approval queue — if CI passes, it merges.

1. Publish your plugin to a public GitHub repository and tag a release. Start from [gloomberb-hackernews](https://github.com/gloom-sh/gloomberb-hackernews), the reference plugin.
2. Add `registry/<your-plugin-id>.json`:

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "tagline": "One line, 80 characters or fewer",
  "description": "A paragraph for the detail page.",
  "repo": "your-user/gloomberb-my-plugin",
  "ref": "v1.0.0",
  "author": { "name": "Your Name", "github": "your-user" },
  "categories": ["data"],
  "hosts": ["api.example.com"],
  "contributes": { "panes": ["my-pane"], "capabilities": [], "broker": false },
  "minGloomberb": "0.12.0",
  "tier": "community",
  "bundled": false
}
```

3. Open a pull request. CI clones the repo at `ref`, checks the plugin loads and its id matches, scans its imports, and derives `targets`.

To ship an update, bump `ref` to the new tag.

### Fields you do not write

`targets`, `commit`, `stars`, `updatedAt`, and `readme` are resolved at build time. `targets` in particular is *derived*, not trusted: a plugin importing `node:net` cannot run in a browser regardless of what its entry claims, and users at term.gloom.sh see a "desktop only" badge based on the derived value.

`hosts` is the one field reviewed by a human. List every third-party domain your plugin contacts. It is shown to users before they install, and it is what a future hosted proxy would enforce.

### Tiers

`official` is `gloom-sh`. `verified` is a third-party plugin someone at Gloom has read. `community` is everything else, and it is the default.

These are labels for sorting and badging, not gates. A `community` plugin installs exactly like an `official` one.

## Trust

Installing a plugin runs its code on your machine with your permissions, the same as any `npm install`. This registry does not sandbox, audit, or vouch for plugin code. Read the source of anything you install, and prefer pinned tags over branches.

## Feed

```
https://plugins.gloom.sh/registry.json      the full catalog
https://plugins.gloom.sh/plugins/<id>.json  a single entry
```

## Development

```bash
bun install
bun test          # scanner unit tests
bun run build     # writes dist/registry.json
bun run validate  # clones and checks every listed repo
```
