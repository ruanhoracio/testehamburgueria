/**
 * Provedor SIMULADO — usado automaticamente quando não há credenciais do Mercado Pago.
 * Permite testar o fluxo inteiro localmente: a página do pedido mostra um botão "Simular pagamento".
 * Nunca é usado em produção com PAYMENT_PROVIDER=mercadopago e MP_ACCESS_TOKEN configurados.
 */
import type { CardCharge, PaymentProvider, PaymentState, PixCharge, WebhookEvent } from "./provider";

export class MockProvider implements PaymentProvider {
  readonly name = "mock" as const;
  readonly publicKey = null;

  async createPix(input: Parameters<PaymentProvider["createPix"]>[0]): Promise<PixCharge> {
    const id = `mock_${input.orderId}`;
    // Código fictício no formato EMV (não é pagável)
    const qrCode = `00020126580014BR.GOV.BCB.PIX0136${input.orderId.slice(0, 36)}5204000053039865406${(input.amountCents / 100).toFixed(2)}5802BR5912BURGER HOUSE6009SAO PAULO62070503***6304ABCD`;
    return { paymentId: id, qrCode, qrCodeBase64: null, expiresAt: input.expiresAt };
  }

  async createCard(input: Parameters<PaymentProvider["createCard"]>[0]): Promise<CardCharge> {
    const reject = input.token.includes("reject");
    return {
      paymentId: `mock_card_${input.orderId}_${Date.now()}`,
      state: reject ? "failed" : "paid",
      message: reject ? "Pagamento recusado (simulação)." : undefined,
    };
  }

  async getStatus(): Promise<PaymentState> {
    return "pending";
  }

  async cancel(): Promise<void> {}

  async verifyWebhook(): Promise<WebhookEvent | null> {
    return null;
  }
}
