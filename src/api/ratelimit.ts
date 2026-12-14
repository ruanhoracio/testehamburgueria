import { HTTPException } from "hono/http-exception";
import type { Context } from "hono";

/** IP do cliente (Cloudflare preenche cf-connecting-ip; em dev local não existe). */
export const clientIp = (c: Context) => c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";

/**
 * Rate limit em janela fixa, com contador atômico no D1 (UPSERT ... RETURNING).
 * Retorna true se ainda está dentro do limite.
 */
export async function hit(db: D1Database, key: string, limit: number, windowSec: number): Promise<boolean> {
  const win = Math.floor(Date.now() / 1000 / windowSec);
  const expiresAt = (win + 1) * windowSec * 1000;
  const row = await db
    .prepare(
      "INSERT INTO rate_limits (key, count, expires_at) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count",
    )
    .bind(`${key}:${win}`, expiresAt)
    .first<{ count: number }>();
  return (row?.count ?? 1) <= limit;
}

export async function enforce(db: D1Database, key: string, limit: number, windowSec: number, message = "Muitas tentativas. Aguarde alguns minutos e tente de novo.") {
  if (!(await hit(db, key, limit, windowSec))) throw new HTTPException(429, { message });
}
