import { eq, asc } from "drizzle-orm";
import { getStoreStatus, type WeeklyHours } from "@shared/hours";
import type { PublicMenu, PublicStore, MenuOptionGroup } from "@shared/types";
import { schema } from "./db";
import type { AppBindings } from "./env";

type Db = AppBindings["Variables"]["db"];

export const imageUrl = (key: string | null) => (key ? `/img/${key}` : null);

export async function loadSettings(db: Db) {
  const row = await db.query.storeSettings.findFirst({ where: eq(schema.storeSettings.id, 1) });
  if (!row) throw new Error("store_settings vazio — rode o seed");
  return row;
}

export async function loadPublicStore(db: Db): Promise<PublicStore> {
  const [s, zones] = await Promise.all([
    loadSettings(db),
    db.select().from(schema.deliveryZones).where(eq(schema.deliveryZones.active, true)).orderBy(asc(schema.deliveryZones.neighborhood)),
  ]);
  const hours = JSON.parse(s.hours) as WeeklyHours;
  return {
    name: s.name,
    description: s.description,
    address: s.address,
    logoUrl: imageUrl(s.logoKey),
    whatsapp: s.whatsapp,
    hours,
    status: getStoreStatus(hours, s.manualStatus),
    prepMinutes: s.prepMinutes,
    deliveryMinutes: s.deliveryMinutes,
    minOrderCents: s.minOrderCents,
    payments: {
      pixOnline: s.payPixOnline,
      cardOnline: s.payCardOnline,
      cash: s.payCash,
      cardMachine: s.payCardMachine,
      pixOffline: s.payPixOffline,
      whatsapp: s.payWhatsapp,
    },
    orderTypes: { delivery: s.typeDelivery, pickup: s.typePickup, table: s.typeTable },
    tableCount: s.tableCount,
    deliveryZones: zones.map((z) => ({ id: z.id, neighborhood: z.neighborhood, feeCents: z.feeCents })),
  };
}

/** Cardápio público: só categorias ativas; produtos esgotados vêm marcados (available=false) para exibir o selo. */
export async function loadPublicMenu(db: Db): Promise<PublicMenu> {
  const [cats, prods, groups, items, links] = await Promise.all([
    db.select().from(schema.categories).where(eq(schema.categories.active, true)).orderBy(asc(schema.categories.sort)),
    db.select().from(schema.products).orderBy(asc(schema.products.sort)),
    db.select().from(schema.optionGroups),
    db.select().from(schema.optionItems).orderBy(asc(schema.optionItems.sort)),
    db.select().from(schema.productOptionGroups).orderBy(asc(schema.productOptionGroups.sort)),
  ]);

  const groupMap = new Map<string, MenuOptionGroup>(
    groups.map((g) => [g.id, { id: g.id, name: g.name, required: g.required, min: g.min, max: g.max, items: [] }]),
  );
  for (const it of items) {
    groupMap.get(it.groupId)?.items.push({ id: it.id, name: it.name, priceCents: it.priceCents, available: it.available });
  }
  const groupsByProduct = new Map<string, MenuOptionGroup[]>();
  for (const l of links) {
    const g = groupMap.get(l.groupId);
    if (!g) continue;
    const arr = groupsByProduct.get(l.productId) ?? [];
    arr.push(g);
    groupsByProduct.set(l.productId, arr);
  }

  return {
    categories: cats
      .map((c) => ({
        id: c.id,
        name: c.name,
        products: prods
          .filter((p) => p.categoryId === c.id)
          .map((p) => ({
            id: p.id,
            categoryId: p.categoryId,
            name: p.name,
            description: p.description,
            priceCents: p.priceCents,
            promoPriceCents: p.promoPriceCents,
            imageUrl: imageUrl(p.imageKey),
            featured: p.featured,
            available: p.available,
            groups: groupsByProduct.get(p.id) ?? [],
          })),
      }))
      .filter((c) => c.products.length > 0),
  };
}
