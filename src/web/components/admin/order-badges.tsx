import type { AdminOrder } from "@shared/types";
import { ORDER_TYPE_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, ORIGIN_LABEL } from "@shared/labels";
import { Badge } from "@/components/ui/badge";

export function TypeBadge({ o }: { o: Pick<AdminOrder, "type" | "tableNumber"> }) {
  return <Badge variant="info">{o.type === "table" ? `Mesa ${o.tableNumber}` : o.type === "pickup" ? "Retirada" : ORDER_TYPE_LABEL.delivery}</Badge>;
}
export function OriginBadge({ o }: { o: Pick<AdminOrder, "origin"> }) {
  return <Badge variant={o.origin === "whatsapp" ? "success" : "neutral"}>{ORIGIN_LABEL[o.origin]}</Badge>;
}
export function PaymentBadge({ o }: { o: Pick<AdminOrder, "paymentMethod" | "paymentStatus"> }) {
  const v = o.paymentStatus === "paid" ? "success" : o.paymentStatus === "pending" ? "warning" : o.paymentStatus === "on_delivery" ? "neutral" : "danger";
  return (
    <Badge variant={v} title={PAYMENT_METHOD_LABEL[o.paymentMethod]}>
      {PAYMENT_METHOD_LABEL[o.paymentMethod]} · {PAYMENT_STATUS_LABEL[o.paymentStatus]}
    </Badge>
  );
}
