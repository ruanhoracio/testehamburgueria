import { getPaymentProvider } from "../payments/provider";
import { Hono } from "hono";
import { z } from "zod";
import type { AppBindings } from "../env";
import { loadPublicMenu, loadPublicStore } from "../store";
import { evaluateCoupon } from "../coupons";
import { clientIp, enforce } from "../ratelimit";
import { parseJson } from "../validate";

export const publicRoutes = new Hono<AppBindings>()
  .get("/store", async (c) => {
    c.header("cache-control", "no-store");
    const store = await loadPublicStore(c.var.db);
    // Sem gateway configurado: esconde as opções online para o cliente nem vê-las
    if (getPaymentProvider(c.env).name === "none") store.payments = { ...store.payments, pixOnline: false, cardOnline: false };
    return c.json(store);
  })
  .get("/menu", async (c) => {
    // Sem cache: alterações do admin aparecem no app imediatamente.
    c.header("cache-control", "no-store");
    return c.json(await loadPublicMenu(c.var.db));
  })
  .post("/coupons/validate", async (c) => {
    await enforce(c.env.DB, `coupon:${clientIp(c)}`, 30, 600);
    const body = await parseJson(c, z.object({ code: z.string().max(40), subtotalCents: z.number().int().min(0).max(10_000_000) }));
    const r = await evaluateCoupon(c.var.db, body.code, body.subtotalCents);
    if (!r.ok) return c.json({ error: r.error }, 422);
    return c.json({ code: r.coupon.code, discountCents: r.discountCents, label: r.label });
  });
