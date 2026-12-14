import { Hono } from "hono";
import { z } from "zod";
import { and, asc, desc, eq, gte, inArray, like, or, sql, notInArray } from "drizzle-orm";
import { newId } from "@shared/ids";
import type { AppBindings } from "../env";
import { schema } from "../db";
import { requireAuth } from "../auth";
import { bad, parseJson } from "../validate";
import { imageUrl, loadPublicStore, loadSettings } from "../store";
import { spDayStart } from "../time";

// ---------------------------------------------------------------- uploads (KV)
const MAX_IMAGE = 1_500_000;
const MAGIC: Record<string, (b: Uint8Array) => boolean> = {
  "image/webp": (b) => b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45, // RIFF....WEBP
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8,
};
const EXT: Record<string, string> = { "image/webp": "webp", "image/png": "png", "image/jpeg": "jpg" };

export const uploadRoutes = new Hono<AppBindings>().use(requireAuth("admin")).post("/", async (c) => {
  const type = (c.req.header("content-type") ?? "").split(";")[0].trim();
  if (!MAGIC[type]) throw bad("Formato de imagem não suportado (use JPG, PNG ou WebP).");
  const buf = new Uint8Array(await c.req.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE) throw bad("Imagem muito grande (máx. 1,5 MB após compressão).");
  if (!MAGIC[type](buf)) throw bad("O arquivo não parece ser uma imagem válida.");
  const key = `img/${newId()}.${EXT[type]}`;
  await c.env.IMAGES.put(key, buf);
  return c.json({ key, url: imageUrl(key) }, 201);
});

// ---------------------------------------------------------------- configurações
const shift = z.object({ open: z.string().regex(/^\d{2}:\d{2}$/), close: z.string().regex(/^\d{2}:\d{2}$/) });
const settingsInput = z.object({
  name: z.string().trim().min(2, "Informe o nome da loja").max(60),
  description: z.string().trim().max(160),
  address: z.string().trim().max(160),
  logoKey: z.string().max(200).nullish(),
  whatsapp: z.string().regex(/^\d{12,13}$/, "WhatsApp deve ter DDI + DDD + número, só dígitos (ex.: 5548999999999)"),
  hours: z.record(z.enum(["0", "1", "2", "3", "4", "5", "6"]), z.array(shift).max(4)),
  prepMinutes: z.number().int().min(1).max(300),
  deliveryMinutes: z.number().int().min(1).max(300),
  minOrderCents: z.number().int().min(0).max(1_000_000),
  lateAfterMinutes: z.number().int().min(5).max(300),
  payPixOnline: z.boolean(),
  payCardOnline: z.boolean(),
  payCash: z.boolean(),
  payCardMachine: z.boolean(),
  payPixOffline: z.boolean(),
  payWhatsapp: z.boolean(),
  typeDelivery: z.boolean(),
  typePickup: z.boolean(),
  typeTable: z.boolean(),
  tableCount: z.number().int().min(0).max(500),
  autoPrint: z.boolean(),
}).refine((s) => s.typeDelivery || s.typePickup || s.typeTable, { message: "Deixe pelo menos um tipo de pedido ativo." })
  .refine((s) => s.payPixOnline || s.payCardOnline || s.payCash || s.payCardMachine || s.payPixOffline, { message: "Deixe pelo menos uma forma de pagamento ativa." });

export const settingsRoutes = new Hono<AppBindings>()
  .use(requireAuth())
  .get("/", async (c) => {
    const [s, zones, pub] = await Promise.all([
      loadSettings(c.var.db),
      c.var.db.select().from(schema.deliveryZones).orderBy(asc(schema.deliveryZones.neighborhood)),
      loadPublicStore(c.var.db),
    ]);
    c.header("cache-control", "no-store");
    return c.json({ ...s, hours: JSON.parse(s.hours), logoUrl: imageUrl(s.logoKey), status: pub.status, zones });
  })
  .put("/", requireAuth("admin"), async (c) => {
    const body = await parseJson(c, settingsInput);
    const old = await loadSettings(c.var.db);
    await c.var.db.update(schema.storeSettings).set({ ...body, logoKey: body.logoKey ?? null, hours: JSON.stringify(body.hours), updatedAt: Date.now() }).where(eq(schema.storeSettings.id, 1));
    if (old.logoKey && old.logoKey !== body.logoKey && !old.logoKey.startsWith("seed/")) c.executionCtx.waitUntil(c.env.IMAGES.delete(old.logoKey));
    return c.json({ ok: true });
  })
  .post("/manual", requireAuth("admin"), async (c) => {
    const { status } = await parseJson(c, z.object({ status: z.enum(["auto", "open", "closed"]) }));
    await c.var.db.update(schema.storeSettings).set({ manualStatus: status, updatedAt: Date.now() }).where(eq(schema.storeSettings.id, 1));
    return c.json((await loadPublicStore(c.var.db)).status);
  })
  .put("/zones", requireAuth("admin"), async (c) => {
    const { zones } = await parseJson(c, z.object({
      zones: z.array(z.object({ id: z.string().max(64).nullish(), neighborhood: z.string().trim().min(2, "Informe o bairro").max(60), feeCents: z.number().int().min(0).max(100_000), active: z.boolean() })).max(300),
    }));
    const names = zones.map((z) => z.neighborhood.toLowerCase());
    if (new Set(names).size !== names.length) throw bad("Há bairros repetidos na lista.");
    const existing = await c.var.db.select({ id: schema.deliveryZones.id }).from(schema.deliveryZones);
    const keep = new Set(zones.map((z) => z.id).filter(Boolean) as string[]);
    const remove = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
    await c.var.db.batch([
      ...(remove.length ? [c.var.db.delete(schema.deliveryZones).where(inArray(schema.deliveryZones.id, remove))] : []),
      ...zones.map((z) =>
        z.id && existing.some((e) => e.id === z.id)
          ? c.var.db.update(schema.deliveryZones).set({ neighborhood: z.neighborhood, feeCents: z.feeCents, active: z.active }).where(eq(schema.deliveryZones.id, z.id))
          : c.var.db.insert(schema.deliveryZones).values({ id: newId(), neighborhood: z.neighborhood, feeCents: z.feeCents, active: z.active }),
      ),
    ] as never);
    return c.json({ ok: true });
  });

// ---------------------------------------------------------------- cupons
const couponInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, "Use de 3 a 30 letras, números, _ ou -"),
  type: z.enum(["percent", "fixed"]),
  value: z.number().int().min(1, "Informe o valor"),
  minOrderCents: z.number().int().min(0).max(1_000_000),
  validFrom: z.number().int().nullish(),
  validUntil: z.number().int().nullish(),
  maxUses: z.number().int().min(1).nullish(),
  active: z.boolean(),
}).refine((c) => c.type !== "percent" || c.value <= 100, { message: "Percentual máximo é 100%.", path: ["value"] })
  .refine((c) => !c.validFrom || !c.validUntil || c.validFrom < c.validUntil, { message: "A data final precisa ser depois da inicial.", path: ["validUntil"] });

export const couponRoutes = new Hono<AppBindings>()
  .use(requireAuth("admin"))
  .get("/", async (c) => c.json(await c.var.db.select().from(schema.coupons).orderBy(desc(schema.coupons.createdAt))))
  .post("/", async (c) => {
    const body = await parseJson(c, couponInput);
    if (await c.var.db.query.coupons.findFirst({ where: eq(schema.coupons.code, body.code) })) throw bad("Já existe um cupom com este código.", 409);
    const id = newId();
    await c.var.db.insert(schema.coupons).values({ ...body, validFrom: body.validFrom ?? null, validUntil: body.validUntil ?? null, maxUses: body.maxUses ?? null, id, uses: 0, createdAt: Date.now() });
    return c.json({ id }, 201);
  })
  .put("/:id", async (c) => {
    const body = await parseJson(c, couponInput);
    const dupe = await c.var.db.query.coupons.findFirst({ where: eq(schema.coupons.code, body.code) });
    if (dupe && dupe.id !== c.req.param("id")) throw bad("Já existe um cupom com este código.", 409);
    await c.var.db.update(schema.coupons).set({ ...body, validFrom: body.validFrom ?? null, validUntil: body.validUntil ?? null, maxUses: body.maxUses ?? null }).where(eq(schema.coupons.id, c.req.param("id")));
    return c.json({ ok: true });
  })
  .delete("/:id", async (c) => {
    await c.var.db.delete(schema.coupons).where(eq(schema.coupons.id, c.req.param("id")));
    return c.json({ ok: true });
  });

// ---------------------------------------------------------------- dashboard
const NOT_SALES = ["cancelled", "awaiting_payment", "pending_confirmation"] as const;

export const dashboardRoutes = new Hono<AppBindings>().use(requireAuth("admin")).get("/", async (c) => {
  const range = c.req.query("range") === "30d" ? 30 : c.req.query("range") === "7d" ? 7 : 1;
  const from = spDayStart(range - 1);
  const db = c.var.db;
  const where = and(gte(schema.orders.createdAt, from), notInArray(schema.orders.status, [...NOT_SALES]));
  const o = schema.orders;

  const [totals, byOrigin, byPayment, byType, byHour, top, cancelled] = await Promise.all([
    db.select({ revenue: sql<number>`coalesce(sum(${o.totalCents}),0)`, count: sql<number>`count(*)` }).from(o).where(where),
    db.select({ key: o.origin, count: sql<number>`count(*)`, revenue: sql<number>`sum(${o.totalCents})` }).from(o).where(where).groupBy(o.origin),
    db.select({ key: o.paymentMethod, count: sql<number>`count(*)`, revenue: sql<number>`sum(${o.totalCents})` }).from(o).where(where).groupBy(o.paymentMethod),
    db.select({ key: o.type, count: sql<number>`count(*)`, revenue: sql<number>`sum(${o.totalCents})` }).from(o).where(where).groupBy(o.type),
    // hora local de São Paulo (UTC-3)
    db.select({ hour: sql<number>`((${o.createdAt} / 3600000) + 21) % 24`, count: sql<number>`count(*)` }).from(o).where(where).groupBy(sql`1`),
    db.select({
      name: schema.orderItems.nameSnapshot,
      quantity: sql<number>`sum(${schema.orderItems.quantity})`,
      revenue: sql<number>`sum(${schema.orderItems.totalCents})`,
    }).from(schema.orderItems).innerJoin(o, eq(o.id, schema.orderItems.orderId)).where(where)
      .groupBy(schema.orderItems.nameSnapshot).orderBy(desc(sql`2`)).limit(10),
    db.select({ count: sql<number>`count(*)` }).from(o).where(and(gte(o.createdAt, from), eq(o.status, "cancelled"))),
  ]);
  const t = totals[0];
  c.header("cache-control", "no-store");
  return c.json({
    range,
    from,
    revenueCents: t.revenue,
    orders: t.count,
    avgTicketCents: t.count ? Math.round(t.revenue / t.count) : 0,
    cancelled: cancelled[0].count,
    byOrigin, byPayment, byType,
    byHour: Array.from({ length: 24 }, (_, h) => ({ hour: h, count: byHour.find((x) => x.hour === h)?.count ?? 0 })),
    topProducts: top,
  });
});

// ---------------------------------------------------------------- clientes
export const customerRoutes = new Hono<AppBindings>().use(requireAuth("admin")).get("/", async (c) => {
  const q = (c.req.query("q") ?? "").trim();
  const o = schema.orders;
  const digits = q.replace(/\D/g, "");
  const filter = q ? or(like(o.customerName, `%${q}%`), digits.length >= 3 ? like(o.customerWhatsapp, `%${digits}%`) : sql`0`) : undefined;
  const rows = await c.var.db
    .select({
      whatsapp: o.customerWhatsapp,
      name: sql<string>`(select customer_name from orders o2 where o2.customer_whatsapp = ${o.customerWhatsapp} order by created_at desc limit 1)`,
      orders: sql<number>`sum(case when ${o.status} != 'cancelled' then 1 else 0 end)`,
      totalCents: sql<number>`sum(case when ${o.status} not in ('cancelled','awaiting_payment') then ${o.totalCents} else 0 end)`,
      lastOrderAt: sql<number>`max(${o.createdAt})`,
    })
    .from(o)
    .where(filter)
    .groupBy(o.customerWhatsapp)
    .orderBy(desc(sql`max(${o.createdAt})`))
    .limit(500);
  return c.json(rows);
});
