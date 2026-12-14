/** Mensagem formatada do pedido para o WhatsApp da loja. */
import { formatBRL } from "./money";
import { formatAddress, formatPhone, type Address } from "./format";
import { ORDER_TYPE_LABEL, PAYMENT_METHOD_LABEL } from "./labels";
import { optionLines, type OptionSnapshot } from "./pricing";

export type WhatsAppOrder = {
  storeName: string;
  shortCode: string;
  items: { name: string; quantity: number; totalCents: number; note: string | null; options: OptionSnapshot[] }[];
  subtotalCents: number;
  deliveryFeeCents: number;
  deliveryZone: string | null;
  discountCents: number;
  couponCode: string | null;
  totalCents: number;
  type: string;
  tableNumber: number | null;
  address: Address | null;
  paymentMethod: string;
  changeForCents: number | null;
  customerName: string;
  customerWhatsapp: string;
  trackingUrl?: string;
};

export function buildWhatsAppMessage(o: WhatsAppOrder): string {
  const L: string[] = [];
  L.push(`*Novo pedido – ${o.storeName}*`);
  L.push(`Pedido #${o.shortCode}`);
  L.push("");
  for (const it of o.items) {
    L.push(`${it.quantity}x ${it.name} — ${formatBRL(it.totalCents)}`);
    for (const line of optionLines(it.options)) L.push(`   • ${line}`);
    if (it.note) L.push(`   Obs: ${it.note}`);
  }
  L.push("");
  L.push(`Subtotal: ${formatBRL(o.subtotalCents)}`);
  if (o.type === "delivery") L.push(`Entrega${o.deliveryZone ? ` (${o.deliveryZone})` : ""}: ${formatBRL(o.deliveryFeeCents)}`);
  if (o.discountCents > 0) L.push(`Desconto${o.couponCode ? ` (${o.couponCode})` : ""}: − ${formatBRL(o.discountCents)}`);
  L.push(`*Total: ${formatBRL(o.totalCents)}*`);
  L.push("");
  L.push(`Tipo: ${o.type === "table" ? `${ORDER_TYPE_LABEL.table} – Mesa ${o.tableNumber}` : ORDER_TYPE_LABEL[o.type]}`);
  if (o.address) L.push(`Endereço: ${formatAddress(o.address, { withRef: true })}`);
  let pay = PAYMENT_METHOD_LABEL[o.paymentMethod] ?? o.paymentMethod;
  if (o.type !== "delivery") pay = pay.replace("na entrega", o.type === "pickup" ? "na retirada" : "no local");
  if (o.paymentMethod === "cash" && o.changeForCents) pay += ` (troco para ${formatBRL(o.changeForCents)})`;
  L.push(`Pagamento: ${pay}`);
  L.push(`Nome: ${o.customerName} – ${formatPhone(o.customerWhatsapp)}`);
  if (o.trackingUrl) {
    L.push("");
    L.push(`Acompanhe: ${o.trackingUrl}`);
  }
  return L.join("\n");
}
