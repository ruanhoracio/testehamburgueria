/**
 * Regras de negócio dos pedidos: criação (com recálculo total no servidor), transições de status,
 * confirmação/expiração de pagamento e publicação em tempo real.
 */
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { Context } from "hono";
import { getStoreStatus, type WeeklyHours } from "@shared/hours";
import { optionsSnapshot, unitPrice, validateSelections } from "@shared/pricing";
import { formatBRL } from "@shared/money";
import { newId, newPublicCode, shortCodeOf } from "@shared/ids";
import { toE164BR, type Address } from "@shared/format";
import { buildWhatsAppMessage } from "@shared/whatsapp";
import { createOrderInput } from "@shared/schemas";
import {
  ONLINE_PAYMENT_MINUTES,
  TRANSITIONS,
  isOnline,
  type OrderStatus,
  type PaymentStatus,
} from "@shared/constants";
import type { AdminOrder, MenuProduct, PublicOrder } from "@shared/types";
import type { z } from "zod";
import { schema } from "./db";
import type { AppBindings, Env } from "./env";
import { loadPublicMenu, loadSettings } from "./store";
import { evaluateCoupon } from "./coupons";
import { bad } from "./validate";
import { publish } from "./realtime";
import { getPaymentProvider, PaymentError } from "./payments/provider";

type Db = AppBindings["Variables"]["db"];
export type OrderRow = typeof schema.orders.$inferSelect;
type ItemRow = typeof schema.orderItems.$inferSelect;
/** Só precisamos de waitUntil (compatível com o ctx do Workers e do Hono). */
export type Waiter = { waitUntil(p: Promise<unknown>): void };

// ---------------------------------------------------------------- views

function itemView(i: ItemRow) {
  return {
    name: i.nameSnapshot,
    quantity: i.quantity,
    unitPriceCents: i.unitPriceCents,
    totalCents: i.totalCents,
    note: i.note,
    options: JSON.parse(i.optionsSnapshot),
  };
}

async function zoneName(db: Db, id: string | null) {
  if (!id) return null;
  const z = await db.query.deliveryZones.findFirst({ where: eq(schema.deliveryZones.id, id) });
  return z?.neighborhood ?? null;
}

export async function toPublicOrder(db: Db, o: OrderRow): Promise<PublicOrder> {
  const [items, settings, zone] = await Promise.all([
    db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, o.id)),
    loadSettings(db),
    zoneName(db, o.deliveryZoneId),
  ]);
  const pd = o.paymentData ? (JSON.parse(o.paymentData) as { qrCode?: string; qrCodeBase64?: string | null }) : null;
  return {
    publicCode: o.publicCode,
    shortCode: o.shortCode,
    status: o.status,
    origin: o.origin,
    type: o.type,
    tableNumber: o.tableNumber,
    customerName: o.customerName,
    address: o.address ? (JSON.parse(o.address) as Address) : null,
    deliveryZone: zone,
    items: items.map(itemView),
    subtotalCents: o.subtotalCents,
    deliveryFeeCents: o.deliveryFeeCents,
    discountCents: o.discountCents,
    totalCents: o.totalCents,
    couponCode: o.couponCode,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    changeForCents: o.changeForCents,
    cancelReason: o.cancelReason,
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    acceptedAt: o.acceptedAt,
    readyAt: o.readyAt,
    dispatchedAt: o.dispatchedAt,
    completedAt: o.completedAt,
    cancelledAt: o.cancelledAt,
    payment: isOnline(o.paymentMethod)
      ? {
          provider: o.paymentProvider,
          expiresAt: o.paymentExpiresAt,
          pixCode: o.status === "awaiting_payment" ? pd?.qrCode ?? null : null,
          pixQrBase64: o.status === "awaiting_payment" ? pd?.qrCodeBase64 ?? null : null,
        }
      : null,
    store: { name: settings.name, whatsapp: settings.whatsapp, prepMinutes: settings.prepMinutes, deliveryMinutes: settings.deliveryMinutes },
  };
}

/** Converte vários pedidos para a visão do painel (uma consulta para todos os itens). */
export async function toAdminOrders(db: Db, rows: OrderRow[]): Promise<AdminOrder[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const items: ItemRow[] = [];
  // D1 limita o número de parâmetros por consulta: busca em lotes
  for (let i = 0; i < ids.length; i += 80) {
    items.push(...(await db.select().from(schema.orderItems).where(inArray(schema.orderItems.orderId, ids.slice(i, i + 80)))));
  }
  const zones = new Map((await db.select().from(schema.deliveryZones)).map((z) => [z.id, z.neighborhood]));
  const byOrder = new Map<string, ItemRow[]>();
  for (const it of items) byOrder.set(it.orderId, [...(byOrder.get(it.orderId) ?? []), it]);
  return rows.map((o) => ({
    id: o.id,
    publicCode: o.publicCode,
    shortCode: o.shortCode,
    status: o.status,
    origin: o.origin,
    type: o.type,
    tableNumber: o.tableNumber,
    customerName: o.customerName,
    customerWhatsapp: o.customerWhatsapp,
    address: o.address ? JSON.parse(o.address) : null,
    deliveryZone: o.deliveryZoneId ? zones.get(o.deliveryZoneId) ?? null : null,
    items: (byOrder.get(o.id) ?? []).map(itemView),
    subtotalCents: o.subtotalCents,
    deliveryFeeCents: o.deliveryFeeCents,
    discountCents: o.discountCents,
    totalCents: o.totalCents,
    couponCode: o.couponCode,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    paymentProvider: o.paymentProvider,
    paymentId: o.paymentId,
    paymentExpiresAt: o.paymentExpiresAt,
    changeForCents: o.changeForCents,
    cancelReason: o.cancelReason,
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    acceptedAt: o.acceptedAt,
    readyAt: o.readyAt,
    dispatchedAt: o.dispatchedAt,
    completedAt: o.completedAt,
    cancelledAt: o.cancelledAt,
    updatedAt: o.updatedAt,
  }));
}

// ---------------------------------------------------------------- realtime

/** Avisa o painel e a página do cliente que o pedido mudou (os clientes recarregam os dados). */
export function notifyOrder(env: Env, ctx: Waiter | undefined, o: Pick<OrderRow, "id" | "publicCode" | "status">, kind = "order.updated") {
  const p = publish(env, ["admin", `order:${o.publicCode}`], { type: kind, id: o.id, status: o.status, at: Date.now() }).catch((e) =>
    console.warn("realtime publish failed", e),
  );
  if (ctx) ctx.waitUntil(p);
  return p;
}

// ---------------------------------------------------------------- criação

export type CreateOrderResult = { order: OrderRow; whatsappMessage: string | null };

export async function createOrder(c: Context<AppBindings>, input: z.output<typeof createOrderInput>): Promise<CreateOrderResult> {
  const db = c.var.db;
  const now = Date.now();
  const [settings, menu] = await Promise.all([loadSettings(db), loadPublicMenu(db)]);

  // Loja aberta
  const status = getStoreStatus(JSON.parse(settings.hours) as WeeklyHours, settings.manualStatus);
  if (!status.open) throw bad(`A loja está fechada no momento.${status.nextOpening ? ` ${status.nextOpening}.` : ""}`, 409);

  // Tipo de pedido
  const typeEnabled = { delivery: settings.typeDelivery, pickup: settings.typePickup, table: settings.typeTable }[input.type];
  if (!typeEnabled) throw bad("Este tipo de pedido não está disponível.");
  if (input.type === "table") {
    if (!input.tableNumber || input.tableNumber > settings.tableCount) throw bad("Número de mesa inválido.");
  }

  // Forma de pagamento
  const methodEnabled = {
    pix_online: settings.payPixOnline,
    card_online: settings.payCardOnline,
    cash: settings.payCash,
    card_machine: settings.payCardMachine,
    pix_offline: settings.payPixOffline,
  }[input.paymentMethod];
  if (!methodEnabled) throw bad("Esta forma de pagamento não está disponível.");
  if (input.origin === "whatsapp") {
    if (!settings.payWhatsapp) throw bad("Pedidos pelo WhatsApp estão desativados.");
    if (isOnline(input.paymentMethod)) throw bad("Para pedir pelo WhatsApp, escolha pagar na entrega/retirada.");
  }

  // Itens: preço sempre recalculado a partir do cardápio do banco
  const products = new Map<string, MenuProduct>(menu.categories.flatMap((cat) => cat.products.map((p) => [p.id, p] as const)));
  const lines = input.items.map((it) => {
    const p = products.get(it.productId);
    if (!p) throw bad("Um item da sua sacola não está mais no cardápio. Revise a sacola.", 409);
    if (!p.available) throw bad(`${p.name} está esgotado. Remova-o da sacola.`, 409);
    const errors = validateSelections(p, it.selections);
    const firstErr = Object.entries(errors)[0];
    if (firstErr) {
      const g = p.groups.find((x) => x.id === firstErr[0]);
      throw bad(`${p.name}: ${g ? `${g.name} — ` : ""}${firstErr[1]}`, 409);
    }
    const unit = unitPrice(p, it.selections);
    return { p, unit, quantity: it.quantity, note: it.note || null, options: optionsSnapshot(p, it.selections) };
  });
  const subtotal = lines.reduce((a, l) => a + l.unit * l.quantity, 0);
  if (subtotal < settings.minOrderCents) throw bad(`O pedido mínimo é ${formatBRL(settings.minOrderCents)}.`);

  // Entrega
  let fee = 0;
  let zone: typeof schema.deliveryZones.$inferSelect | undefined;
  if (input.type === "delivery") {
    if (!input.address) throw bad("Informe o endereço de entrega.");
    zone = await db.query.deliveryZones.findFirst({ where: eq(schema.deliveryZones.id, input.address.zoneId) });
    if (!zone || !zone.active) throw bad("Ainda não entregamos neste bairro.");
    fee = zone.feeCents;
  }

  // Cupom
  let discount = 0;
  let couponId: string | null = null;
  let couponCode: string | null = null;
  if (input.couponCode) {
    const r = await evaluateCoupon(db, input.couponCode, subtotal, now);
    if (!r.ok) throw bad(r.error);
    discount = r.discountCents;
    couponId = r.coupon.id;
    couponCode = r.coupon.code;
  }
  const total = subtotal + fee - discount;

  // Troco
  let changeFor: number | null = null;
  if (input.paymentMethod === "cash" && input.changeForCents) {
    if (input.changeForCents < total) throw bad(`O troco precisa ser para um valor maior que o total (${formatBRL(total)}).`);
    changeFor = input.changeForCents;
  }

  const id = newId();
  const publicCode = newPublicCode();
  const shortCode = shortCodeOf(publicCode);
  const online = isOnline(input.paymentMethod);
  const orderStatus: OrderStatus = online ? "awaiting_payment" : input.origin === "whatsapp" ? "pending_confirmation" : "new";
  const paymentStatus: PaymentStatus = online ? "pending" : "on_delivery";
  const address = input.type === "delivery" && input.address
    ? { cep: input.address.cep, street: input.address.street, number: input.address.number, complement: input.address.complement, neighborhood: zone!.neighborhood, reference: input.address.reference }
    : null;

  // Pix: gera a cobrança antes de gravar (se o gateway falhar, nada é salvo)
  let paymentId: string | null = null;
  let paymentData: string | null = null;
  let paymentExpiresAt: number | null = null;
  const provider = online ? getPaymentProvider(c.env) : null;
  if (online) paymentExpiresAt = now + ONLINE_PAYMENT_MINUTES * 60_000;
  if (input.paymentMethod === "pix_online" && provider) {
    try {
      const host = new URL(c.env.APP_URL).hostname;
      const pix = await provider.createPix({
        orderId: id,
        amountCents: total,
        description: `${settings.name} – Pedido #${shortCode}`,
        payer: { name: input.customer.name, email: `pedido.${shortCode.toLowerCase()}@${host.includes(".") ? host : "burgerhouse.app"}` },
        expiresAt: paymentExpiresAt!,
      });
      paymentId = pix.paymentId;
      paymentExpiresAt = pix.expiresAt;
      paymentData = JSON.stringify({ qrCode: pix.qrCode, qrCodeBase64: pix.qrCodeBase64 });
    } catch (e) {
      console.error("pix create failed", e);
      throw bad(e instanceof PaymentError ? "Não foi possível gerar o Pix agora. Tente de novo ou escolha outra forma de pagamento." : "Erro ao gerar o Pix.", 409);
    }
  }

  const order: typeof schema.orders.$inferInsert = {
    id,
    publicCode,
    shortCode,
    status: orderStatus,
    origin: input.origin,
    type: input.type,
    tableNumber: input.type === "table" ? input.tableNumber ?? null : null,
    customerName: input.customer.name,
    customerWhatsapp: toE164BR(input.customer.whatsapp),
    address: address ? JSON.stringify(address) : null,
    deliveryZoneId: zone?.id ?? null,
    subtotalCents: subtotal,
    deliveryFeeCents: fee,
    discountCents: discount,
    totalCents: total,
    couponCode,
    paymentMethod: input.paymentMethod,
    paymentStatus,
    changeForCents: changeFor,
    paymentProvider: provider?.name ?? null,
    paymentId,
    paymentExpiresAt,
    paymentData,
    createdAt: now,
    updatedAt: now,
  };

  const stmts = [
    db.insert(schema.orders).values(order),
    ...lines.map((l) =>
      db.insert(schema.orderItems).values({
        id: newId(),
        orderId: id,
        productId: l.p.id,
        nameSnapshot: l.p.name,
        unitPriceCents: l.unit,
        quantity: l.quantity,
        note: l.note,
        optionsSnapshot: JSON.stringify(l.options),
        totalCents: l.unit * l.quantity,
      }),
    ),
    db.insert(schema.orderEvents).values({ id: newId(), orderId: id, status: orderStatus, userId: null, note: `origem: ${input.origin}`, createdAt: now }),
  ];
  if (couponId) {
    stmts.push(db.insert(schema.couponRedemptions).values({ orderId: id, couponId, createdAt: now }) as never);
    stmts.push(db.update(schema.coupons).set({ uses: sql`${schema.coupons.uses} + 1` }).where(eq(schema.coupons.id, couponId)) as never);
  }
  await db.batch(stmts as [typeof stmts[0], ...typeof stmts]);

  const row = (await db.query.orders.findFirst({ where: eq(schema.orders.id, id) }))!;
  notifyOrder(c.env, c.executionCtx, row, "order.created");

  const whatsappMessage =
    input.origin === "whatsapp"
      ? buildWhatsAppMessage({
          storeName: settings.name,
          shortCode,
          items: lines.map((l) => ({ name: l.p.name, quantity: l.quantity, totalCents: l.unit * l.quantity, note: l.note, options: l.options })),
          subtotalCents: subtotal,
          deliveryFeeCents: fee,
          deliveryZone: zone?.neighborhood ?? null,
          discountCents: discount,
          couponCode,
          totalCents: total,
          type: input.type,
          tableNumber: order.tableNumber ?? null,
          address,
          paymentMethod: input.paymentMethod,
          changeForCents: changeFor,
          customerName: input.customer.name,
          customerWhatsapp: order.customerWhatsapp,
          trackingUrl: `${c.env.APP_URL.replace(/\/$/, "")}/pedido/${publicCode}`,
        })
      : null;

  return { order: row, whatsappMessage };
}

// ---------------------------------------------------------------- transições

const STATUS_TIMESTAMP: Partial<Record<OrderStatus, keyof OrderRow>> = {
  preparing: "acceptedAt",
  ready: "readyAt",
  out_for_delivery: "dispatchedAt",
  completed: "completedAt",
  cancelled: "cancelledAt",
};

export async function transitionOrder(
  env: Env,
  db: Db,
  ctx: Waiter | undefined,
  orderId: string,
  to: OrderStatus,
  opts: { userId?: string | null; reason?: string | null } = {},
): Promise<OrderRow> {
  const o = await db.query.orders.findFirst({ where: eq(schema.orders.id, orderId) });
  if (!o) throw bad("Pedido não encontrado.", 404);
  if (!TRANSITIONS[o.status].includes(to)) throw bad("Este pedido não pode ir para esse status (talvez outra pessoa já o tenha movido).", 409);
  if (to === "out_for_delivery" && o.type !== "delivery") throw bad("Só pedidos de entrega saem para entrega.");
  if (to === "cancelled" && !opts.reason?.trim()) throw bad("Informe o motivo do cancelamento.");

  const now = Date.now();
  const patch: Partial<OrderRow> = { status: to, updatedAt: now };
  const tsKey = STATUS_TIMESTAMP[to];
  if (tsKey) (patch as Record<string, unknown>)[tsKey] = now;
  if (to === "cancelled") patch.cancelReason = opts.reason!.trim().slice(0, 200);
  // Pagamento na entrega é considerado recebido quando o pedido é concluído
  if (to === "completed" && o.paymentStatus === "on_delivery") {
    patch.paymentStatus = "paid";
    patch.paidAt = now;
  }

  // Atualização condicional: evita corrida entre dois atendentes
  const updated = await db
    .update(schema.orders)
    .set(patch)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.status, o.status)))
    .returning();
  if (!updated.length) throw bad("O pedido foi atualizado por outra pessoa. Recarregue.", 409);

  await db.insert(schema.orderEvents).values({ id: newId(), orderId, status: to, userId: opts.userId ?? null, note: opts.reason ?? null, createdAt: now });

  if (to === "cancelled") await releaseCoupon(db, orderId);
  // Cancelou um pedido online ainda não pago: cancela a cobrança no gateway
  if (to === "cancelled" && o.status === "awaiting_payment" && o.paymentId) {
    const p = getPaymentProvider(env).cancel(o.paymentId);
    if (ctx) ctx.waitUntil(p); else await p;
  }
  notifyOrder(env, ctx, updated[0]);
  return updated[0];
}

// ---------------------------------------------------------------- pagamento

/** Pedido cancelado/expirado: devolve o uso do cupom (idempotente: a "redemption" só existe uma vez). */
async function releaseCoupon(db: Db, orderId: string) {
  const removed = await db.delete(schema.couponRedemptions).where(eq(schema.couponRedemptions.orderId, orderId)).returning();
  if (!removed.length) return;
  await db
    .update(schema.coupons)
    .set({ uses: sql`max(${schema.coupons.uses} - 1, 0)` })
    .where(eq(schema.coupons.id, removed[0].couponId));
}

/** Pagamento confirmado pelo gateway: o pedido entra como "Novo" no painel. Idempotente. */
export async function confirmPayment(env: Env, db: Db, ctx: Waiter | undefined, orderId: string) {
  const now = Date.now();
  const updated = await db
    .update(schema.orders)
    .set({ status: "new", paymentStatus: "paid", paidAt: now, updatedAt: now })
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.status, "awaiting_payment")))
    .returning();
  if (!updated.length) return null;
  await db.insert(schema.orderEvents).values({ id: newId(), orderId, status: "new", userId: null, note: "pagamento confirmado", createdAt: now });
  notifyOrder(env, ctx, updated[0], "order.created");
  return updated[0];
}

/** Pagamento expirado/cancelado no gateway, ou prazo vencido: cancela o pedido. Idempotente. */
export async function expireOrder(env: Env, db: Db, ctx: Waiter | undefined, orderId: string, reason: string, paymentStatus: PaymentStatus = "expired") {
  const now = Date.now();
  const updated = await db
    .update(schema.orders)
    .set({ status: "cancelled", paymentStatus, cancelReason: reason, cancelledAt: now, updatedAt: now })
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.status, "awaiting_payment")))
    .returning();
  if (!updated.length) return null;
  await releaseCoupon(db, orderId);
  await db.insert(schema.orderEvents).values({ id: newId(), orderId, status: "cancelled", userId: null, note: reason, createdAt: now });
  notifyOrder(env, ctx, updated[0]);
  return updated[0];
}

/** Rotina do cron: confere pagamentos pendentes vencidos no gateway e cancela os que expiraram. */
export async function expireOverduePayments(env: Env, db: Db, ctx: Waiter) {
  const now = Date.now();
  const overdue = await db
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.status, "awaiting_payment"), lt(schema.orders.paymentExpiresAt, now)))
    .limit(50);
  const provider = getPaymentProvider(env);
  for (const o of overdue) {
    // Última conferência: pode ter sido pago no último instante e o webhook ainda não chegou
    if (o.paymentId && o.paymentProvider === provider.name) {
      try {
        const st = await provider.getStatus(o.paymentId);
        if (st === "paid") {
          await confirmPayment(env, db, ctx, o.id);
          continue;
        }
        await provider.cancel(o.paymentId);
      } catch (e) {
        console.warn("status check failed", o.id, e);
      }
    }
    await expireOrder(env, db, ctx, o.id, o.paymentMethod === "pix_online" ? "Pix expirado sem pagamento" : "Pagamento online não concluído a tempo");
  }
  return overdue.length;
}
