import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import type { AdminOrder } from "@shared/types";
import { formatBRL } from "@shared/money";
import { formatAddress, formatDateTime, formatPhone } from "@shared/format";
import { optionLines } from "@shared/pricing";
import { ORDER_TYPE_LABEL, ORIGIN_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from "@shared/labels";

/** Comanda para impressora térmica de 80 mm (layout próprio via @media print em globals.css). */
function Ticket({ o, storeName }: { o: AdminOrder; storeName: string }) {
  return (
    <div className="ticket">
      <p className="t-center t-bold">{storeName}</p>
      <p className="t-center t-xl t-bold">#{o.shortCode}</p>
      <p className="t-center">{formatDateTime(o.createdAt)} · {ORIGIN_LABEL[o.origin]}</p>
      <p className="t-center t-bold t-lg">{o.type === "table" ? `MESA ${o.tableNumber}` : ORDER_TYPE_LABEL[o.type].toUpperCase()}</p>
      <hr />
      {o.items.map((it, i) => (
        <div key={i} className="t-item">
          <div className="t-row t-bold"><span>{it.quantity}x {it.name}</span><span>{formatBRL(it.totalCents)}</span></div>
          {optionLines(it.options).map((l, j) => <div key={j}>  - {l}</div>)}
          {it.note && <div className="t-bold">  OBS: {it.note}</div>}
        </div>
      ))}
      <hr />
      <div className="t-row"><span>Subtotal</span><span>{formatBRL(o.subtotalCents)}</span></div>
      {o.type === "delivery" && <div className="t-row"><span>Entrega</span><span>{formatBRL(o.deliveryFeeCents)}</span></div>}
      {o.discountCents > 0 && <div className="t-row"><span>Desconto</span><span>-{formatBRL(o.discountCents)}</span></div>}
      <div className="t-row t-bold t-lg"><span>TOTAL</span><span>{formatBRL(o.totalCents)}</span></div>
      <p>Pagamento: {PAYMENT_METHOD_LABEL[o.paymentMethod]} ({PAYMENT_STATUS_LABEL[o.paymentStatus]})</p>
      {o.changeForCents ? <p className="t-bold">Troco para {formatBRL(o.changeForCents)} = {formatBRL(o.changeForCents - o.totalCents)}</p> : null}
      <hr />
      <p className="t-bold">{o.customerName}</p>
      <p>{formatPhone(o.customerWhatsapp)}</p>
      {o.address && <p>{formatAddress(o.address, { withRef: true })}</p>}
    </div>
  );
}

let printRequest: ((o: AdminOrder) => void) | null = null;

/** Dispara a impressão da comanda de um pedido. */
export function printOrder(o: AdminOrder) {
  printRequest?.(o);
}

/** Montado uma vez no layout do admin. */
export function PrintHost({ storeName }: { storeName: string }) {
  const [order, setOrder] = useState<AdminOrder | null>(null);
  useEffect(() => {
    printRequest = (o) => setOrder(o);
    return () => { printRequest = null; };
  }, []);
  useEffect(() => {
    if (!order) return;
    const t = setTimeout(() => {
      window.print();
      setOrder(null);
    }, 60);
    return () => clearTimeout(t);
  }, [order]);
  return createPortal(<div id="print-root" aria-hidden>{order && <Ticket o={order} storeName={storeName} />}</div>, document.body);
}
