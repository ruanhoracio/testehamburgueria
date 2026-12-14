import { Hono } from "hono";
import { z } from "zod";
import { and, eq, isNull, gt, ne } from "drizzle-orm";
import type { AppBindings } from "../env";
import { schema } from "../db";
import { createSession, currentUser, destroySession, requireAuth } from "../auth";
import { hashPassword, verifyPassword } from "../password";
import { clientIp, enforce } from "../ratelimit";
import { bad, parseJson } from "../validate";
import { sha256Hex } from "../util";
import { newId } from "@shared/ids";

const password = z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(128);

export const authRoutes = new Hono<AppBindings>()
  .post("/login", async (c) => {
    const body = await parseJson(c, z.object({ email: z.string().trim().toLowerCase().max(120), password: z.string().max(128) }));
    await enforce(c.env.DB, `login:${clientIp(c)}`, 10, 900, "Muitas tentativas de login. Aguarde 15 minutos.");
    await enforce(c.env.DB, `login-email:${body.email}`, 10, 900, "Muitas tentativas de login. Aguarde 15 minutos.");
    const user = await c.var.db.query.users.findFirst({ where: eq(schema.users.email, body.email) });
    // Mesma mensagem para e-mail inexistente e senha errada (não revela quem tem conta)
    const ok = user ? await verifyPassword(body.password, user.passwordHash) : false;
    if (!user || !ok) throw bad("E-mail ou senha incorretos.", 422);
    if (!user.active) throw bad("Este acesso foi desativado. Fale com o administrador.", 403);
    await createSession(c, user.id);
    return c.json({ id: user.id, email: user.email, name: user.name, role: user.role });
  })

  .post("/logout", async (c) => {
    await destroySession(c);
    return c.json({ ok: true });
  })

  .get("/me", async (c) => {
    c.header("cache-control", "no-store");
    const user = await currentUser(c);
    if (!user) return c.json({ error: "Não autenticado." }, 401);
    return c.json(user);
  })

  .post("/password", requireAuth(), async (c) => {
    const body = await parseJson(c, z.object({ current: z.string().max(128), next: password }));
    const me = c.var.user!;
    const row = await c.var.db.query.users.findFirst({ where: eq(schema.users.id, me.id) });
    if (!row || !(await verifyPassword(body.current, row.passwordHash))) throw bad("Senha atual incorreta.");
    await c.var.db.update(schema.users).set({ passwordHash: await hashPassword(body.next) }).where(eq(schema.users.id, me.id));
    // Encerra as outras sessões
    const token = c.req.header("cookie")?.match(/bh_session=([^;]+)/)?.[1];
    if (token) {
      await c.var.db.delete(schema.sessions).where(and(eq(schema.sessions.userId, me.id), ne(schema.sessions.id, await sha256Hex(token))));
    }
    return c.json({ ok: true });
  })

  .get("/invite/:token", async (c) => {
    const inv = await c.var.db.query.invites.findFirst({
      where: and(eq(schema.invites.id, await sha256Hex(c.req.param("token"))), isNull(schema.invites.usedAt), gt(schema.invites.expiresAt, Date.now())),
    });
    if (!inv) return c.json({ error: "Convite inválido ou expirado." }, 404);
    return c.json({ role: inv.role, expiresAt: inv.expiresAt });
  })

  .post("/invite/:token", async (c) => {
    await enforce(c.env.DB, `invite:${clientIp(c)}`, 10, 900);
    const body = await parseJson(
      c,
      z.object({ name: z.string().trim().min(2, "Informe seu nome").max(80), email: z.email("E-mail inválido").trim().toLowerCase().max(120), password }),
    );
    const id = await sha256Hex(c.req.param("token"));
    const inv = await c.var.db.query.invites.findFirst({
      where: and(eq(schema.invites.id, id), isNull(schema.invites.usedAt), gt(schema.invites.expiresAt, Date.now())),
    });
    if (!inv) throw bad("Convite inválido ou expirado.", 404);
    const exists = await c.var.db.query.users.findFirst({ where: eq(schema.users.email, body.email) });
    if (exists) throw bad("Já existe um usuário com este e-mail.", 409);
    // Marca o convite como usado de forma condicional (uso único mesmo com cliques duplos)
    const used = await c.var.db.update(schema.invites).set({ usedAt: Date.now() }).where(and(eq(schema.invites.id, id), isNull(schema.invites.usedAt))).returning();
    if (!used.length) throw bad("Convite já utilizado.", 409);
    const userId = newId();
    await c.var.db.insert(schema.users).values({
      id: userId, email: body.email, name: body.name, passwordHash: await hashPassword(body.password), role: inv.role, active: true, createdAt: Date.now(),
    });
    await createSession(c, userId);
    return c.json({ ok: true }, 201);
  });
