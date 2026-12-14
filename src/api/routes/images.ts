import { Hono } from "hono";
import type { AppBindings } from "../env";

const TYPES: Record<string, string> = { svg: "image/svg+xml", webp: "image/webp", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };

/**
 * Fotos guardadas no Workers KV (plano gratuito, sem cartão).
 * As chaves são imutáveis (nome novo a cada upload), então o cache pode ser longo
 * e a Cache API da borda evita leituras repetidas no KV.
 */
export const imageRoutes = new Hono<AppBindings>().get("/*", async (c) => {
  const key = decodeURIComponent(new URL(c.req.url).pathname.replace(/^\/img\//, ""));
  if (!key || key.includes("..")) return c.notFound();

  const cache = (caches as unknown as { default: Cache }).default;
  const hit = await cache.match(c.req.raw);
  if (hit) return hit;

  const body = await c.env.IMAGES.get(key, "arrayBuffer");
  if (!body) return c.notFound();
  const ext = key.split(".").pop()?.toLowerCase() ?? "";
  const res = new Response(body, {
    headers: {
      "content-type": TYPES[ext] ?? "application/octet-stream",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      // SVG não executa scripts quando servido com esta política
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
  c.executionCtx.waitUntil(cache.put(c.req.raw, res.clone()));
  return res;
});
