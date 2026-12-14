/**
 * Autenticação do painel: e-mail + senha (PBKDF2), sessão em cookie HttpOnly.
 * O banco guarda só o SHA-256 do token da sessão.
 */
import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { and, eq, gt } from "drizzle-orm";
import { schema } from "./db";
import type { AppBindings, AppUser } from "./env";
import { randomToken, sha256Hex } from "./util";

export const SESSION_COOKIE = "bh_session";
const SESSION_DAYS = 30;

const isHttps = (c: Context) => new URL(c.req.url).protocol === "https:";

export async function createSession(c: Context<AppBindings>, userId: string) {
  const token = randomToken();
  const now = Date.now();
  await c.var.db.insert(schema.sessions).values({ id: await sha256Hex(token), userId, createdAt: now, expiresAt: now + SESSION_DAYS * 86_400_000 });
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isHttps(c),
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function destroySession(c: Context<AppBindings>) {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) await c.var.db.delete(schema.sessions).where(eq(schema.sessions.id, await sha256Hex(token)));
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: isHttps(c) });
}

/** Usuário da sessão atual (ou null). Usuário desativado = sem acesso. */
export async function currentUser(c: Context<AppBindings>): Promise<AppUser | null> {
  if (c.var.user) return c.var.user;
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const rows = await c.var.db
    .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name, role: schema.users.role, active: schema.users.active })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, await sha256Hex(token)), gt(schema.sessions.expiresAt, Date.now())))
    .limit(1);
  const u = rows[0];
  if (!u || !u.active) return null;
  const user: AppUser = { id: u.id, email: u.email, name: u.name, role: u.role };
  c.set("user", user);
  return user;
}

/** Exige sessão válida; opcionalmente um papel específico. */
export const requireAuth =
  (role?: "admin"): MiddlewareHandler<AppBindings> =>
  async (c, next) => {
    const user = await currentUser(c);
    if (!user) throw new HTTPException(401, { message: "Sua sessão expirou. Entre novamente." });
    if (role === "admin" && user.role !== "admin") throw new HTTPException(403, { message: "Apenas administradores podem fazer isso." });
    await next();
  };

/** Proteção CSRF: requisições que alteram dados precisam vir da mesma origem. */
export const sameOrigin: MiddlewareHandler<AppBindings> = async (c, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const origin = c.req.header("origin");
    if (origin && new URL(origin).host !== new URL(c.req.url).host) {
      throw new HTTPException(403, { message: "Origem não permitida." });
    }
  }
  await next();
};
