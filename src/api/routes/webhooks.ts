import { Hono } from "hono";
import { eq, isNotNull, and } from "drizzle-orm";
import type { AppBindings } from "../env";
import { schema } from "../db";
import { getPaymentProvider } from "../payments/provider";
import { confirmPayment, expireOrder } from "../order-service";

/**
 * Webhook do gateway:
 * 1) valida a assinatura; 2) idempotência por evento (tabela webhook_events);
 * 3) consulta o status REAL na API do gateway antes de mudar o pedido.
 */
export const webhookRoutes = new Hono<AppBindings>().post("/mercadopago", async (c) => {
  const provider = getPaymentProvider(c.env);
  if (provider.name !== "mercadopago") return c.json({ error: "gateway não configurado" }, 404);

  const raw = await c.req.text();
  const event = await provider.verifyWebhook(c.req.raw, raw);
  if (!event) return c.json({ error: "assinatura inválida" }, 401);

  const db = c.var.db;
  const already = await db.query.webhookEvents.findFirst({
    where: and(eq(schema.webhookEvents.id, event.eventId), isNotNull(schema.webhookEvents.processedAt)),
  });
  if (already) return c.json({ ok: true, duplicate: true });
  await db.insert(schema.webhookEvents).values({ id: event.eventId, provider: provider.name, receivedAt: Date.now() }).onConflictDoNothing();

  const order = await db.query.orders.findFirst({ where: eq(schema.orders.paymentId, event.paymentId) });
  if (order) {
    const state = await provider.getStatus(event.paymentId); // fonte da verdade
    if (state === "paid") await confirmPayment(c.env, db, c.executionCtx, order.id);
    else if (state === "expired" || state === "cancelled") {
      await expireOrder(c.env, db, c.executionCtx, order.id, state === "expired" ? "Pix expirado sem pagamento" : "Pagamento cancelado", state === "expired" ? "expired" : "failed");
    } else if (state === "failed" && order.paymentMethod === "card_online" && order.status === "awaiting_payment") {
      // cartão recusado: o pedido continua aguardando — o cliente pode tentar outro cartão até o prazo
      await db.update(schema.orders).set({ paymentStatus: "pending", updatedAt: Date.now() }).where(eq(schema.orders.id, order.id));
    }
  }
  await db.update(schema.webhookEvents).set({ processedAt: Date.now() }).where(eq(schema.webhookEvents.id, event.eventId));
  return c.json({ ok: true });
});
