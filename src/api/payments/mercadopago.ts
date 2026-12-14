/**
 * Mercado Pago — Checkout Transparente via Orders API (/v1/orders), a integração recomendada atualmente.
 * Docs: developers.mercadopago.com.br › Checkout API (via Orders) — Pix, cartão (Card Payment Brick) e Webhooks.
 * Chamadas REST com fetch (sem SDK Node, que não é garantido no Workers).
 */
import type { CardCharge, PaymentProvider, PaymentState, PixCharge, WebhookEvent } from "./provider";
import { PaymentError } from "./provider";

const API = "https://api.mercadopago.com";
const amount = (cents: number) => (cents / 100).toFixed(2);

type MpOrder = {
  id: string;
  status: string;
  status_detail?: string;
  transactions?: {
    payments?: {
      id: string;
      status?: string;
      status_detail?: string;
      payment_method?: { qr_code?: string; qr_code_base64?: string; ticket_url?: string };
    }[];
  };
};

export function mapOrderStatus(status: string, _detail?: string): PaymentState {
  switch (status) {
    case "processed": // accredited (ou partially_refunded: o pedido segue pago)
      return "paid";
    case "refunded":
      return "refunded";
    case "expired":
      return "expired";
    case "canceled":
    case "cancelled":
      return "cancelled";
    case "failed":
      return "failed";
    default: // created, processing, action_required
      return "pending";
  }
}

const FAIL_MESSAGES: Record<string, string> = {
  rejected_by_issuer: "Pagamento recusado pelo banco emissor. Tente outro cartão.",
  insufficient_amount: "Saldo/limite insuficiente. Tente outro cartão.",
  bad_filled_card_data: "Dados do cartão incorretos. Revise e tente de novo.",
  high_risk: "Pagamento recusado por segurança. Tente outro cartão ou pague na entrega.",
  processing_error: "Não foi possível processar o pagamento. Tente novamente.",
};

export class MercadoPagoProvider implements PaymentProvider {
  readonly name = "mercadopago" as const;
  constructor(
    private accessToken: string,
    readonly publicKey: string | null,
    private webhookSecret: string | null,
  ) {}

  private async call<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
    const res = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.accessToken}`,
        "content-type": "application/json",
        accept: "application/json",
        ...(idempotencyKey ? { "x-idempotency-key": idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      console.error("mercadopago error", res.status, path, text.slice(0, 500));
      throw new PaymentError(`Mercado Pago respondeu ${res.status}`);
    }
    return (text ? JSON.parse(text) : {}) as T;
  }

  async createPix(input: Parameters<PaymentProvider["createPix"]>[0]): Promise<PixCharge> {
    const minutes = Math.max(30, Math.round((input.expiresAt - Date.now()) / 60000));
    const order = await this.call<MpOrder>(
      "POST",
      "/v1/orders",
      {
        type: "online",
        processing_mode: "automatic",
        external_reference: input.orderId,
        total_amount: amount(input.amountCents),
        description: input.description,
        payer: { email: input.payer.email, first_name: input.payer.name.split(" ")[0] },
        transactions: {
          payments: [{ amount: amount(input.amountCents), payment_method: { id: "pix", type: "bank_transfer" }, expiration_time: `PT${minutes}M` }],
        },
      },
      `pix-${input.orderId}`,
    );
    const pm = order.transactions?.payments?.[0]?.payment_method;
    if (!pm?.qr_code) throw new PaymentError("Mercado Pago não retornou o código Pix");
    return { paymentId: order.id, qrCode: pm.qr_code, qrCodeBase64: pm.qr_code_base64 || null, expiresAt: input.expiresAt };
  }

  async createCard(input: Parameters<PaymentProvider["createCard"]>[0]): Promise<CardCharge> {
    const order = await this.call<MpOrder>(
      "POST",
      "/v1/orders",
      {
        type: "online",
        processing_mode: "automatic",
        external_reference: input.orderId,
        total_amount: amount(input.amountCents),
        payer: { email: input.payer.email, ...(input.payer.identification ? { identification: input.payer.identification } : {}) },
        transactions: {
          payments: [
            {
              amount: amount(input.amountCents),
              payment_method: { id: input.paymentMethodId, type: input.paymentTypeId, token: input.token, installments: input.installments },
            },
          ],
        },
      },
      // O token é de uso único: cada tentativa tem chave própria
      `card-${input.orderId}-${input.token.slice(-16)}`,
    );
    const pay = order.transactions?.payments?.[0];
    const state = mapOrderStatus(order.status, order.status_detail);
    const detail = pay?.status_detail ?? order.status_detail ?? "";
    return {
      paymentId: order.id,
      state,
      message: state === "failed" ? FAIL_MESSAGES[detail] ?? "Pagamento recusado. Tente outro cartão." : undefined,
    };
  }

  async getStatus(paymentId: string): Promise<PaymentState> {
    const order = await this.call<MpOrder>("GET", `/v1/orders/${encodeURIComponent(paymentId)}`);
    return mapOrderStatus(order.status, order.status_detail);
  }

  async cancel(paymentId: string): Promise<void> {
    try {
      await this.call("POST", `/v1/orders/${encodeURIComponent(paymentId)}/cancel`, undefined, `cancel-${paymentId}`);
    } catch (e) {
      console.warn("cancel failed (ignored)", paymentId, e);
    }
  }

  /**
   * Assinatura: header `x-signature: ts=<ts>,v1=<hmac>`; manifesto `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`
   * assinado com HMAC-SHA256 usando a "assinatura secreta" do painel de Webhooks.
   * data.id vem da query string (?data.id=...) e é comparado em minúsculas quando alfanumérico.
   */
  async verifyWebhook(request: Request, rawBody: string): Promise<WebhookEvent | null> {
    if (!this.webhookSecret) {
      console.error("MP_WEBHOOK_SECRET não configurado — webhook rejeitado");
      return null;
    }
    const url = new URL(request.url);
    let body: { data?: { id?: string }; type?: string; action?: string } = {};
    try { body = JSON.parse(rawBody || "{}"); } catch { /* corpo inválido */ }
    const dataId = url.searchParams.get("data.id") ?? body.data?.id;
    const sig = request.headers.get("x-signature") ?? "";
    const requestId = request.headers.get("x-request-id") ?? "";
    const parts = Object.fromEntries(sig.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
    if (!dataId || !parts.ts || !parts.v1) return null;

    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(this.webhookSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sign = async (id: string) => {
      const manifest = `id:${id};request-id:${requestId};ts:${parts.ts};`;
      const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
      return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
    };
    const candidates = [...new Set([dataId.toLowerCase(), dataId])];
    for (const id of candidates) {
      if (timingSafeEqual(await sign(id), parts.v1)) {
        return { eventId: `mp:${body.action ?? body.type ?? "event"}:${dataId}:${parts.ts}`, paymentId: dataId };
      }
    }
    return null;
  }
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
