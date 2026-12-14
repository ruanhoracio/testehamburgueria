import { Hono } from "hono";
import { z } from "zod";
import { and, asc, eq, ne } from "drizzle-orm";
import type { AppBindings } from "../env";
import { schema } from "../db";
import { requireAuth } from "../auth";
import { hashPassword } from "../password";
import { bad, parseJson } from "../validate";
import { randomToken, sha256Hex } from "../util";

const INVITE_DAYS = 7;

export const teamRoutes = new Hono<AppBindings>()
  .use(requireAuth("admin"))
  .get("/", async (c) => {
    const users = await c.var.db
      .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name, role: schema.users.role, active: schema.users.active, createdAt: schema.users.createdAt })
      .from(schema.users)
      .orderBy(asc(schema.users.name));
    return c.json(users);
  })
  .post("/invites", async (c) => {
    const body = await parseJson(c, z.object({ role: z.enum(["admin", "staff"]) }));
    const token = randomToken();
    const now = Date.now();
    const expiresAt = now + INVITE_DAYS * 86_400_000;
    await c.var.db.insert(schema.invites).values({ id: await sha256Hex(token), role: body.role, createdBy: c.var.user!.id, expiresAt, createdAt: now });
    const origin = new URL(c.req.url).origin;
    return c.json({ url: `${origin}/admin/convite/${token}`, expiresAt }, 201);
  })
  .patch("/:id", async (c) => {
    const body = await parseJson(
      c,
      z.object({
        role: z.enum(["admin", "staff"]).optional(),
        active: z.boolean().optional(),
        name: z.string().trim().min(2).max(80).optional(),
        password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(128).optional(),
      }),
    );
    const id = c.req.param("id");
    const me = c.var.user!;
    const target = await c.var.db.query.users.findFirst({ where: eq(schema.users.id, id) });
    if (!target) throw bad("Usuário não encontrado.", 404);
    if (id === me.id && (body.active === false || body.role === "staff")) throw bad("Você não pode desativar nem rebaixar a própria conta.");
    // Nunca deixar a loja sem nenhum admin ativo
    if (target.role === "admin" && (body.active === false || body.role === "staff")) {
      const others = await c.var.db.query.users.findFirst({
        where: and(eq(schema.users.role, "admin"), eq(schema.users.active, true), ne(schema.users.id, id)),
      });
      if (!others) throw bad("É preciso manter pelo menos um administrador ativo.");
    }
    const patch: Partial<typeof schema.users.$inferInsert> = {};
    if (body.role) patch.role = body.role;
    if (body.active !== undefined) patch.active = body.active;
    if (body.name) patch.name = body.name;
    if (body.password) patch.passwordHash = await hashPassword(body.password);
    if (Object.keys(patch).length) await c.var.db.update(schema.users).set(patch).where(eq(schema.users.id, id));
    // Desativado ou senha redefinida: derruba as sessões dele
    if (body.active === false || body.password) await c.var.db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
    return c.json({ ok: true });
  });
