import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { AppBindings } from "./env";
import { getDb } from "./db";
import { publicRoutes } from "./routes/public";
import { imageRoutes } from "./routes/images";
import { publicOrderRoutes } from "./routes/orders-public";
import { webhookRoutes } from "./routes/webhooks";
import { authRoutes } from "./routes/auth";
import { teamRoutes } from "./routes/admin-team";
import { adminOrderRoutes } from "./routes/admin-orders";
import { catalogRoutes } from "./routes/admin-catalog";
import { couponRoutes, customerRoutes, dashboardRoutes, settingsRoutes, uploadRoutes } from "./routes/admin-misc";
import { currentUser, sameOrigin } from "./auth";

export const app = new Hono<AppBindings>();

app.use("*", async (c, next) => {
  c.set("db", getDb(c.env.DB));
  await next();
});

app.get("/api/health", (c) => c.json({ ok: true }));
app.route("/api/public", publicRoutes);
app.route("/api/public", publicOrderRoutes);
app.route("/api/webhooks", webhookRoutes);

app.use("/api/auth/*", sameOrigin);
app.use("/api/admin/*", sameOrigin);
app.route("/api/auth", authRoutes);
app.route("/api/admin/team", teamRoutes);
app.route("/api/admin/orders", adminOrderRoutes);
app.route("/api/admin/catalog", catalogRoutes);
app.route("/api/admin/uploads", uploadRoutes);
app.route("/api/admin/settings", settingsRoutes);
app.route("/api/admin/coupons", couponRoutes);
app.route("/api/admin/dashboard", dashboardRoutes);
app.route("/api/admin/customers", customerRoutes);

/**
 * Proteção das páginas /admin no servidor: sem sessão válida, redireciona para o login
 * antes mesmo de entregar o HTML. (A API /api/admin também exige sessão em toda rota.)
 */
const PUBLIC_ADMIN = /^\/admin\/(login|convite\/[^/]+)\/?$/;
app.get("/admin", adminPage);
app.get("/admin/*", adminPage);
async function adminPage(c: import("hono").Context<import("./env").AppBindings>) {
  const path = new URL(c.req.url).pathname;
  if (!PUBLIC_ADMIN.test(path) && !(await currentUser(c))) {
    return c.redirect(`/admin/login?next=${encodeURIComponent(path)}`, 302);
  }
  const res = await c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
  return new Response(res.body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
app.route("/img", imageRoutes);

app.notFound((c) => c.json({ error: "Não encontrado." }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: "Erro interno. Tente novamente em instantes." }, 500);
});
