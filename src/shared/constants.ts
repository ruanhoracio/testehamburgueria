/** Enums compartilhados entre banco, API e front. */
export const ORDER_STATUSES = [
  "awaiting_payment", // Pix/cartão online aguardando confirmação do gateway
  "pending_confirmation", // pedido pelo WhatsApp aguardando o atendente
  "new",
  "preparing",
  "ready",
  "out_for_delivery",
  "completed",
  "cancelled",
] as const;
export const ORDER_ORIGINS = ["app", "whatsapp"] as const;
export const ORDER_TYPES = ["delivery", "pickup", "table"] as const;
export const PAYMENT_METHODS = ["pix_online", "card_online", "cash", "card_machine", "pix_offline"] as const;
export const PAYMENT_STATUSES = ["pending", "paid", "on_delivery", "failed", "expired", "refunded"] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type OrderOrigin = (typeof ORDER_ORIGINS)[number];
export type OrderType = (typeof ORDER_TYPES)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ONLINE_METHODS: PaymentMethod[] = ["pix_online", "card_online"];
export const isOnline = (m: PaymentMethod) => ONLINE_METHODS.includes(m);

/** Tempo para pagar online antes do cancelamento automático (o Mercado Pago aceita no mínimo 30 min para Pix). */
export const ONLINE_PAYMENT_MINUTES = 30;

/** Transições de status permitidas no painel. */
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  awaiting_payment: ["cancelled"], // "new" só via confirmação de pagamento
  pending_confirmation: ["new", "cancelled"],
  new: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["out_for_delivery", "completed", "cancelled"],
  out_for_delivery: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

/** Próximo passo "natural" de um pedido (botão principal do card no kanban). */
export function nextStatus(status: OrderStatus, type: OrderType): OrderStatus | null {
  switch (status) {
    case "pending_confirmation": return "new";
    case "new": return "preparing";
    case "preparing": return "ready";
    case "ready": return type === "delivery" ? "out_for_delivery" : "completed";
    case "out_for_delivery": return "completed";
    default: return null;
  }
}
