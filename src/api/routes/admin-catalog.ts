import { Hono } from "hono";
import { z } from "zod";
import { asc, eq, sql, inArray } from "drizzle-orm";
import { newId } from "@shared/ids";
import type { AppBindings } from "../env";
import { schema } from "../db";
import { requireAuth } from "../auth";
import { bad, parseJson } from "../validate";
import { imageUrl } from "../store";

const productInput = z
  .object({
    name: z.string().trim().min(2, "Informe o nome").max(80),
    description: z.string().trim().max(400).default(""),
    categoryId: z.string().min(1, "Escolha a categoria"),
    priceCents: z.number().int().min(1, "Informe o preço").max(1_000_000),
    promoPriceCents: z.number().int().min(1).max(1_000_000).nullish(),
    imageKey: z.string().max(200).nullish(),
    featured: z.boolean().default(false),
    available: z.boolean().default(true),
    sort: z.number().int().min(0).max(10_000).default(0),
    groupIds: z.array(z.string()).max(20).default([]),
  })
  .refine((p) => p.promoPriceCents == null || p.promoPriceCents < p.priceCents, { message: "O preço promocional precisa ser menor que o preço normal.", path: ["promoPriceCents"] });

const groupInput = z
  .object({
    name: z.string().trim().min(2, "Informe o nome").max(60),
    required: z.boolean(),
    min: z.number().int().min(0).max(20),
    max: z.number().int().min(1).max(20),
    items: z
      .array(z.object({ id: z.string().max(64).nullish(), name: z.string().trim().min(1, "Item sem nome").max(60), priceCents: z.number().int().min(0).max(100_000), available: z.boolean().default(true) }))
      .min(1, "Adicione pelo menos um item")
      .max(40),
  })
  .refine((g) => g.min <= g.max, { message: "O mínimo não pode ser maior que o máximo.", path: ["min"] })
  .refine((g) => !g.required || g.max >= 1, { message: "Grupo obrigatório precisa permitir pelo menos 1.", path: ["max"] })
  .refine((g) => g.max <= g.items.length, { message: "O máximo não pode ser maior que a quantidade de itens.", path: ["max"] });

async function deleteImage(kv: KVNamespace, key: string | null | undefined) {
  if (key && !key.startsWith("seed/")) await kv.delete(key).catch(() => {});
}

export const catalogRoutes = new Hono<AppBindings>()
  .use(requireAuth())
  /** Tudo do cardápio para o painel (inclui inativos e esgotados). */
  .get("/", async (c) => {
    const db = c.var.db;
    const [cats, prods, groups, items, links] = await Promise.all([
      db.select().from(schema.categories).orderBy(asc(schema.categories.sort)),
      db.select().from(schema.products).orderBy(asc(schema.products.sort), asc(schema.products.name)),
      db.select().from(schema.optionGroups).orderBy(asc(schema.optionGroups.name)),
      db.select().from(schema.optionItems).orderBy(asc(schema.optionItems.sort)),
      db.select().from(schema.productOptionGroups).orderBy(asc(schema.productOptionGroups.sort)),
    ]);
    c.header("cache-control", "no-store");
    return c.json({
      categories: cats.map((cat) => ({ ...cat, productCount: prods.filter((p) => p.categoryId === cat.id).length })),
      products: prods.map((p) => ({ ...p, imageUrl: imageUrl(p.imageKey), groupIds: links.filter((l) => l.productId === p.id).map((l) => l.groupId) })),
      groups: groups.map((g) => ({
        ...g,
        items: items.filter((i) => i.groupId === g.id),
        productCount: new Set(links.filter((l) => l.groupId === g.id).map((l) => l.productId)).size,
      })),
    });
  })

  // ---------- disponibilidade (atendente também pode) ----------
  .patch("/products/:id/availability", async (c) => {
    const { available } = await parseJson(c, z.object({ available: z.boolean() }));
    const r = await c.var.db.update(schema.products).set({ available, updatedAt: Date.now() }).where(eq(schema.products.id, c.req.param("id"))).returning({ id: schema.products.id });
    if (!r.length) throw bad("Produto não encontrado.", 404);
    return c.json({ ok: true });
  })
  .patch("/option-items/:id/availability", async (c) => {
    const { available } = await parseJson(c, z.object({ available: z.boolean() }));
    await c.var.db.update(schema.optionItems).set({ available }).where(eq(schema.optionItems.id, c.req.param("id")));
    return c.json({ ok: true });
  })

  // ---------- daqui para baixo: só admin ----------
  .use("/categories/*", requireAuth("admin"))
  .use("/products", requireAuth("admin"))
  .use("/products/:id", requireAuth("admin"))
  .use("/products/:id/duplicate", requireAuth("admin"))
  .use("/groups/*", requireAuth("admin"))
  .use("/groups", requireAuth("admin"))
  .use("/categories", requireAuth("admin"))

  .post("/categories", async (c) => {
    const body = await parseJson(c, z.object({ name: z.string().trim().min(2, "Informe o nome").max(40) }));
    const max = await c.var.db.select({ m: sql<number>`coalesce(max(${schema.categories.sort}), -1)` }).from(schema.categories);
    const id = newId();
    await c.var.db.insert(schema.categories).values({ id, name: body.name, sort: (max[0]?.m ?? -1) + 1, active: true });
    return c.json({ id }, 201);
  })
  .patch("/categories/:id", async (c) => {
    const body = await parseJson(c, z.object({ name: z.string().trim().min(2).max(40).optional(), active: z.boolean().optional() }));
    await c.var.db.update(schema.categories).set(body).where(eq(schema.categories.id, c.req.param("id")));
    return c.json({ ok: true });
  })
  .delete("/categories/:id", async (c) => {
    const id = c.req.param("id");
    const used = await c.var.db.query.products.findFirst({ where: eq(schema.products.categoryId, id) });
    if (used) throw bad("Esta categoria tem produtos. Mova ou exclua os produtos antes.", 409);
    await c.var.db.delete(schema.categories).where(eq(schema.categories.id, id));
    return c.json({ ok: true });
  })
  .post("/categories/reorder", async (c) => {
    const { ids } = await parseJson(c, z.object({ ids: z.array(z.string()).min(1).max(200) }));
    await c.var.db.batch(ids.map((id, i) => c.var.db.update(schema.categories).set({ sort: i }).where(eq(schema.categories.id, id))) as never);
    return c.json({ ok: true });
  })

  .post("/products", async (c) => {
    const p = await parseJson(c, productInput);
    const id = newId();
    const now = Date.now();
    const { groupIds, ...data } = p;
    await c.var.db.batch([
      c.var.db.insert(schema.products).values({ ...data, promoPriceCents: data.promoPriceCents ?? null, imageKey: data.imageKey ?? null, id, createdAt: now, updatedAt: now }),
      ...groupIds.map((g, i) => c.var.db.insert(schema.productOptionGroups).values({ productId: id, groupId: g, sort: i })),
    ] as never);
    return c.json({ id }, 201);
  })
  .put("/products/:id", async (c) => {
    const id = c.req.param("id");
    const p = await parseJson(c, productInput);
    const old = await c.var.db.query.products.findFirst({ where: eq(schema.products.id, id) });
    if (!old) throw bad("Produto não encontrado.", 404);
    const { groupIds, ...data } = p;
    await c.var.db.batch([
      c.var.db.update(schema.products).set({ ...data, promoPriceCents: data.promoPriceCents ?? null, imageKey: data.imageKey ?? null, updatedAt: Date.now() }).where(eq(schema.products.id, id)),
      c.var.db.delete(schema.productOptionGroups).where(eq(schema.productOptionGroups.productId, id)),
      ...groupIds.map((g, i) => c.var.db.insert(schema.productOptionGroups).values({ productId: id, groupId: g, sort: i })),
    ] as never);
    if (old.imageKey && old.imageKey !== data.imageKey) {
      // Só apaga a foto antiga se nenhum outro produto (ex.: duplicado) a usa
      const shared = await c.var.db.query.products.findFirst({ where: eq(schema.products.imageKey, old.imageKey) });
      if (!shared) c.executionCtx.waitUntil(deleteImage(c.env.IMAGES, old.imageKey));
    }
    return c.json({ ok: true });
  })
  .post("/products/:id/duplicate", async (c) => {
    const src = await c.var.db.query.products.findFirst({ where: eq(schema.products.id, c.req.param("id")) });
    if (!src) throw bad("Produto não encontrado.", 404);
    const links = await c.var.db.select().from(schema.productOptionGroups).where(eq(schema.productOptionGroups.productId, src.id));
    const id = newId();
    const now = Date.now();
    await c.var.db.batch([
      c.var.db.insert(schema.products).values({ ...src, id, name: `${src.name} (cópia)`, available: false, featured: false, sort: src.sort + 1, createdAt: now, updatedAt: now }),
      ...links.map((l) => c.var.db.insert(schema.productOptionGroups).values({ ...l, productId: id })),
    ] as never);
    return c.json({ id }, 201);
  })
  .delete("/products/:id", async (c) => {
    const old = await c.var.db.query.products.findFirst({ where: eq(schema.products.id, c.req.param("id")) });
    if (!old) throw bad("Produto não encontrado.", 404);
    await c.var.db.delete(schema.products).where(eq(schema.products.id, old.id));
    if (old.imageKey) {
      const shared = await c.var.db.query.products.findFirst({ where: eq(schema.products.imageKey, old.imageKey) });
      if (!shared) c.executionCtx.waitUntil(deleteImage(c.env.IMAGES, old.imageKey));
    }
    return c.json({ ok: true });
  })

  .post("/groups", async (c) => {
    const g = await parseJson(c, groupInput);
    const id = newId();
    await c.var.db.batch([
      c.var.db.insert(schema.optionGroups).values({ id, name: g.name, required: g.required, min: g.min, max: g.max }),
      ...g.items.map((it, i) => c.var.db.insert(schema.optionItems).values({ id: newId(), groupId: id, name: it.name, priceCents: it.priceCents, available: it.available, sort: i })),
    ] as never);
    return c.json({ id }, 201);
  })
  .put("/groups/:id", async (c) => {
    const id = c.req.param("id");
    const g = await parseJson(c, groupInput);
    const existing = await c.var.db.select().from(schema.optionItems).where(eq(schema.optionItems.groupId, id));
    const keep = new Set(g.items.map((i) => i.id).filter(Boolean) as string[]);
    const remove = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
    await c.var.db.batch([
      c.var.db.update(schema.optionGroups).set({ name: g.name, required: g.required, min: g.min, max: g.max }).where(eq(schema.optionGroups.id, id)),
      ...(remove.length ? [c.var.db.delete(schema.optionItems).where(inArray(schema.optionItems.id, remove))] : []),
      ...g.items.map((it, i) =>
        it.id && existing.some((e) => e.id === it.id)
          ? c.var.db.update(schema.optionItems).set({ name: it.name, priceCents: it.priceCents, available: it.available, sort: i }).where(eq(schema.optionItems.id, it.id))
          : c.var.db.insert(schema.optionItems).values({ id: newId(), groupId: id, name: it.name, priceCents: it.priceCents, available: it.available, sort: i }),
      ),
    ] as never);
    return c.json({ ok: true });
  })
  .delete("/groups/:id", async (c) => {
    await c.var.db.delete(schema.optionGroups).where(eq(schema.optionGroups.id, c.req.param("id")));
    return c.json({ ok: true });
  });
