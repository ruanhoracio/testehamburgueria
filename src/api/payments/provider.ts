/**
 * Interface do gateway de pagamento. Para trocar por Asaas, Pagar.me etc., implemente esta interface
 * num novo arquivo e registre em getPaymentProvider().
 */
import type { Env } from "../env";
import { MercadoPagoProvider } from "./mercadopago";
import { MockProvider } from "./mock";

export type PaymentState = "paid" | "pending" | "failed" | "expired" | "cancelled" | "refunded";

export type PixCharge = {
  paymentId: string;
  /** Código copia-e-cola */
  qrCode: string;
  /** PNG em base64 (pode vir vazio no sandbox; o front gera o QR a partir do qrCode) */
  qrCodeBase64: string | null;
  expiresAt: number;
};

export type CardCharge = { paymentId: string; state: PaymentState; message?: string };

export type WebhookEvent = { eventId: string; paymentId: string };

export interface PaymentProvider {
  readonly name: "mercadopago" | "mock" | "none";
  /** Public key para o formulário tokenizado de cartão (null quando não se aplica). */
  readonly publicKey: string | null;
  createPix(input: {
    orderId: string;
    amountCents: number;
    description: string;
    payer: { name: string; email: string };
    expiresAt: number;
  }): Promise<PixCharge>;
  createCard(input: {
    orderId: string;
    amountCents: number;
    token: string;
    paymentMethodId: string;
    paymentTypeId: "credit_card" | "debit_card";
    installments: number;
    payer: { email: string; identification?: { type: string; number: string } | null };
  }): Promise<CardCharge>;
  /** Consulta o status REAL na API do gateway (nunca confiar só no corpo do webhook). */
  getStatus(paymentId: string): Promise<PaymentState>;
  cancel(paymentId: string): Promise<void>;
  /** Valida a assinatura do webhook. Retorna null se inválida ou irrelevante. */
  verifyWebhook(request: Request, rawBody: string): Promise<WebhookEvent | null>;
}

export class PaymentError extends Error {}

/** Hosts de desenvolvimento local (onde o provedor simulado é permitido). */
export const isLocalHost = (hostname: string) =>
  hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]" || hostname.endsWith(".localhost");

/**
 * Escolhe o gateway:
 * - Mercado Pago quando PAYMENT_PROVIDER=mercadopago e MP_ACCESS_TOKEN existe;
 * - simulado (mock) só em desenvolvimento local (APP_URL em localhost) ou com PAYMENT_PROVIDER=mock explícito;
 * - caso contrário, pagamento online fica INDISPONÍVEL (nunca cai no simulado em produção).
 */
export function getPaymentProvider(env: Env): PaymentProvider {
  if (env.PAYMENT_PROVIDER === "mercadopago" && env.MP_ACCESS_TOKEN) {
    return new MercadoPagoProvider(env.MP_ACCESS_TOKEN, env.MP_PUBLIC_KEY ?? null, env.MP_WEBHOOK_SECRET ?? null);
  }
  let local = false;
  try { local = isLocalHost(new URL(env.APP_URL).hostname); } catch { /* APP_URL inválida */ }
  if (env.PAYMENT_PROVIDER === "mock" || local) return new MockProvider();
  return new UnavailableProvider();
}

const UNAVAILABLE = "Pagamento online indisponível no momento. Escolha pagar na entrega ou na retirada.";

/** Usado quando não há credenciais em produção: recusa cobranças online com mensagem clara. */
class UnavailableProvider implements PaymentProvider {
  readonly name = "none" as const;
  readonly publicKey = null;
  async createPix(): Promise<PixCharge> { throw new PaymentError(UNAVAILABLE); }
  async createCard(): Promise<CardCharge> { throw new PaymentError(UNAVAILABLE); }
  async getStatus(): Promise<PaymentState> { return "pending"; }
  async cancel() {}
  async verifyWebhook() { return null; }
}
