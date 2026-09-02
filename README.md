# Archived: the Gloomberb plugin registry

This repository no longer serves the plugin directory. Nothing here is read at runtime.

## Why it was retired

Of its 22 entries, 18 described plugins built into Gloomberb, which have no repository. They were a snapshot of the app's own plugin catalog taken once, and nothing detected drift: a built-in could rename itself or gain a pane and this repo would keep serving the old description.

The remaining 4 described real repositories, and required a pull request here to ship any change to them.

It also implied a gate that never existed. Installing has always addressed a repository directly, and duplicate or reserved plugin ids are rejected by Gloomberb at load, not by this list.

## Where the directory comes from now

- **Built-in plugins**: generated from the live catalog into [`plugin-manifest.json`](https://github.com/gloom-sh/gloomberb/blob/main/plugin-manifest.json) in the Gloomberb repo, with a test and CI check that fail on drift.
- **Installable plugins**: discovered by the [`gloomberb-plugin`](https://github.com/topics/gloomberb-plugin) GitHub topic. Each repo describes itself in a `gloomberb.json` at its root.
- **The feed**: built and served by the website at `https://plugins.gloom.sh/registry.json`.

## Listing a plugin

Add the `gloomberb-plugin` topic to your repository and commit a `gloomberb.json`:

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "tagline": "One line about it",
  "categories": ["data"],
  "targets": ["cli", "tui", "desktop"],
  "hosts": ["api.example.com"],
  "minGloomberb": "0.12.0"
}
```

It appears in the directory within the hour. No pull request, here or anywhere.

Everything in that file is your own claim. Plugins are not sandboxed and run with the user's full permissions, so nothing in it is reviewed or enforced.

Start from [gloomberb-hackernews](https://github.com/gloom-sh/gloomberb-hackernews), the reference plugin.
