/** Rótulos em pt-BR para os enums do banco. */
export const ORDER_STATUS_LABEL: Record<string, string> = {
  awaiting_payment: "Aguardando pagamento",
  pending_confirmation: "Aguardando confirmação",
  new: "Recebido",
  preparing: "Em preparo",
  ready: "Pronto",
  out_for_delivery: "Saiu para entrega",
  completed: "Entregue",
  cancelled: "Cancelado",
};
export const ORDER_TYPE_LABEL: Record<string, string> = {
  delivery: "Entrega",
  pickup: "Retirada no balcão",
  table: "Consumo no local",
};
export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  pix_online: "Pix online",
  card_online: "Cartão online",
  cash: "Dinheiro",
  card_machine: "Maquininha",
  pix_offline: "Pix na entrega",
};
export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  pending: "Aguardando",
  paid: "Pago",
  on_delivery: "Na entrega",
  failed: "Falhou",
  expired: "Expirado",
  refunded: "Estornado",
};
export const ORIGIN_LABEL: Record<string, string> = { app: "App", whatsapp: "WhatsApp" };
