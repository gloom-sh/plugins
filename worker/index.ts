import registry from "../dist/registry.json";

/**
 * Serves the plugin registry at plugins.gloom.sh.
 *
 * The feed is baked into the Worker at deploy time rather than fetched, so a
 * GitHub outage cannot take the marketplace pane offline, and reads cost
 * nothing. It is public and cached hard; the deploy is what invalidates it.
 *
 * CORS is wide open by design: the marketplace pane fetches this from the
 * desktop app, from the terminal, and from term.gloom.sh, and the payload is
 * the same public catalog the website renders.
 */

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-max-age": "86400",
} as const;

const SECURITY = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
} as const;

function json(body: unknown, cacheSeconds: number): Response {
  return new Response(`${JSON.stringify(body)}\n`, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`,
      ...CORS,
      ...SECURITY,
    },
  });
}

export default {
  fetch(request: Request): Response {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD, OPTIONS" } });
    }

    if (url.pathname === "/registry.json" || url.pathname === "/") {
      return json(registry, 300);
    }

    // /plugins/<id>.json — one entry, for clients that only need a single record.
    const single = /^\/plugins\/([a-z][a-z0-9-]*)\.json$/.exec(url.pathname);
    if (single) {
      const plugin = registry.plugins.find((entry) => entry.id === single[1]);
      if (!plugin) return json({ error: "Unknown plugin" }, 60);
      return json(plugin, 300);
    }

    if (url.pathname === "/health") return json({ status: "ok", plugins: registry.plugins.length }, 0);

    return json({ error: "Not found" }, 60);
  },
};
