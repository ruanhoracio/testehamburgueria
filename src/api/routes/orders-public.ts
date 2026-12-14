import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { cardPaymentInput, createOrderInput } from "@shared/schemas";
import type { PaymentConfig } from "@shared/types";
import { waLinkServer } from "../util";
import type { AppBindings } from "../env";
import { schema } from "../db";
import { clientIp, enforce } from "../ratelimit";
import { bad, parseJson } from "../validate";
import { confirmPayment, createOrder, expireOrder, notifyOrder, toPublicOrder } from "../order-service";
import { loadSettings } from "../store";
import { getPaymentProvider, isLocalHost, PaymentError } from "../payments/provider";

const CODE_RE = /^[a-z0-9]{12}$/;

export const publicOrderRoutes = new Hono<AppBindings>()
  .get("/payment-config", (c) => {
    const p = getPaymentProvider(c.env);
    return c.json<PaymentConfig>({ provider: p.name, publicKey: p.publicKey });
  })

  .post("/orders", async (c) => {
    const ip = clientIp(c);
    await enforce(c.env.DB, `order:${ip}`, 8, 600, "Você fez muitos pedidos em pouco tempo. Aguarde alguns minutos.");
    const input = await parseJson(c, createOrderInput);
    await enforce(c.env.DB, `order-phone:${input.customer.whatsapp}`, 8, 600, "Muitos pedidos para este número. Aguarde alguns minutos.");
    const { order, whatsappMessage } = await createOrder(c, input);
    const settings = whatsappMessage ? await loadSettings(c.var.db) : null;
    return c.json(
      {
        publicCode: order.publicCode,
        shortCode: order.shortCode,
        status: order.status,
        whatsappUrl: whatsappMessage && settings ? waLinkServer(settings.whatsapp, whatsappMessage) : null,
      },
      201,
    );
  })

  .get("/orders/:code", async (c) => {
    const code = c.req.param("code");
    if (!CODE_RE.test(code)) throw bad("Pedido não encontrado.", 404);
    const o = await c.var.db.query.orders.findFirst({ where: eq(schema.orders.publicCode, code) });
    if (!o) throw bad("Pedido não encontrado.", 404);
    c.header("cache-control", "no-store");
    return c.json(await toPublicOrder(c.var.db, o));
  })

  /** Pagamento com cartão: o front envia apenas o TOKEN gerado pelo formulário do gateway (o número do cartão nunca passa por aqui). */
  .post("/orders/:code/pay/card", async (c) => {
    const code = c.req.param("code");
    await enforce(c.env.DB, `card:${clientIp(c)}`, 10, 600);
    const input = await parseJson(c, cardPaymentInput);
    const o = await c.var.db.query.orders.findFirst({ where: eq(schema.orders.publicCode, code) });
    if (!o) throw bad("Pedido não encontrado.", 404);
    if (o.paymentMethod !== "card_online") throw bad("Este pedido não é de pagamento com cartão online.");
    if (o.status !== "awaiting_payment") throw bad("Este pedido não está aguardando pagamento.", 409);
    if (o.paymentExpiresAt && o.paymentExpiresAt < Date.now()) throw bad("O prazo para pagamento expirou. Faça um novo pedido.", 409);

    const provider = getPaymentProvider(c.env);
    let result;
    try {
      result = await provider.createCard({
        orderId: o.id,
        amountCents: o.totalCents, // valor sempre do banco
        token: input.token,
        paymentMethodId: input.paymentMethodId,
        paymentTypeId: input.paymentTypeId,
        installments: input.installments,
        payer: { email: input.payer.email, identification: input.payer.identification ?? null },
      });
    } catch (e) {
      console.error("card payment failed", e);
      throw bad(e instanceof PaymentError ? "Não foi possível processar o cartão agora. Tente novamente." : "Erro no pagamento.", 409);
    }
    await c.var.db
      .update(schema.orders)
      .set({ paymentId: result.paymentId, paymentProvider: provider.name, updatedAt: Date.now() })
      .where(eq(schema.orders.id, o.id));

    if (result.state === "paid") await confirmPayment(c.env, c.var.db, c.executionCtx, o.id);
    else if (result.state === "failed") return c.json({ state: result.state, error: result.message ?? "Pagamento recusado." }, 402);
    else notifyOrder(c.env, c.executionCtx, o);
    return c.json({ state: result.state });
  })

  /** Só no provedor simulado (sem credenciais): permite testar o fluxo de pagamento localmente. */
  .post("/orders/:code/pay/simulate", async (c) => {
    // Dupla trava: provedor simulado E requisição vinda de host local (ou PAYMENT_PROVIDER=mock explícito)
    if (getPaymentProvider(c.env).name !== "mock") throw bad("Indisponível.", 404);
    if (c.env.PAYMENT_PROVIDER !== "mock" && !isLocalHost(new URL(c.req.url).hostname)) throw bad("Indisponível.", 404);
    const body = await c.req.json<{ outcome?: "paid" | "expired" }>().catch(() => ({ outcome: "paid" as const }));
    const o = await c.var.db.query.orders.findFirst({ where: eq(schema.orders.publicCode, c.req.param("code")) });
    if (!o) throw bad("Pedido não encontrado.", 404);
    if (body.outcome === "expired") await expireOrder(c.env, c.var.db, c.executionCtx, o.id, "Pix expirado sem pagamento (simulação)");
    else await confirmPayment(c.env, c.var.db, c.executionCtx, o.id);
    return c.json({ ok: true });
  })

  /** WebSocket da página de acompanhamento (canal só deste pedido). */
  .get("/orders/:code/ws", async (c) => {
    if (c.req.header("upgrade")?.toLowerCase() !== "websocket") throw bad("Esperado WebSocket.", 400);
    const code = c.req.param("code");
    if (!CODE_RE.test(code)) throw bad("Pedido não encontrado.", 404);
    const o = await c.var.db.query.orders.findFirst({ where: eq(schema.orders.publicCode, code), columns: { id: true } });
    if (!o) throw bad("Pedido não encontrado.", 404);
    const stub = c.env.HUB.get(c.env.HUB.idFromName("hub"));
    return stub.fetch(new Request(`https://hub/connect?channel=${encodeURIComponent(`order:${code}`)}`, c.req.raw));
  });
