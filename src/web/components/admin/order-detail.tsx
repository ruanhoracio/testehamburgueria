import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, MapPin, Printer, XCircle } from "lucide-react";
import type { AdminOrder } from "@shared/types";
import { nextStatus, TRANSITIONS, type OrderStatus } from "@shared/constants";
import { formatBRL } from "@shared/money";
import { formatAddress, formatDateTime, formatPhone, formatTime, mapsLink } from "@shared/format";
import { optionLines } from "@shared/pricing";
import { ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL } from "@shared/labels";
import { api } from "@/lib/api";
import { useOrderStatus } from "@/lib/admin";
import { waLink } from "@/lib/text";
import { Sheet, Modal } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/input";
import { WhatsAppIcon } from "@/components/store/whatsapp-fab";
import { ACTION_LABEL } from "./order-card";
import { OriginBadge, PaymentBadge, TypeBadge } from "./order-badges";
import { printOrder } from "./print-ticket";

const CANCEL_REASONS = ["Cliente desistiu", "Produto em falta", "Fora da área de entrega", "Loja sem condições de atender", "Pedido duplicado", "Sem resposta do cliente"];

type Event = { id: string; status: string; note: string | null; createdAt: number; userId: string | null };

export function OrderDetail({ order, onClose, autoPrint }: { order: AdminOrder | null; onClose: () => void; autoPrint: boolean }) {
  return (
    <Sheet open={!!order} onOpenChange={(o) => !o && onClose()} title={order ? `Pedido #${order.shortCode}` : "Pedido"} className="sm:max-w-xl">
      {order && <Detail o={order} onClose={onClose} autoPrint={autoPrint} />}
    </Sheet>
  );
}

function Detail({ o, onClose, autoPrint }: { o: AdminOrder; onClose: () => void; autoPrint: boolean }) {
  const mutation = useOrderStatus();
  const [cancelOpen, setCancelOpen] = useState(false);
  const events = useQuery({
    queryKey: ["admin-order", o.id, o.status],
    queryFn: () => api<AdminOrder & { events: Event[] }>(`/admin/orders/${o.id}`),
  });
  const next = nextStatus(o.status, o.type);
  const canCancel = TRANSITIONS[o.status].includes("cancelled");

  const advance = (to: OrderStatus) =>
    mutation.mutate(
      { id: o.id, status: to },
      {
        onSuccess: (updated) => {
          if (to === "preparing" && autoPrint) printOrder(updated);
          if (to === "completed" || to === "out_for_delivery") onClose();
        },
      },
    );

  const customerWa = waLink(o.customerWhatsapp, `Olá, ${o.customerName.split(" ")[0]}! Aqui é da loja, sobre o seu pedido #${o.shortCode}.`);

  return (
    <div className="space-y-5 px-5 pb-6 pt-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="solid">{ORDER_STATUS_LABEL[o.status]}</Badge>
        <TypeBadge o={o} />
        <OriginBadge o={o} />
        <PaymentBadge o={o} />
        <span className="text-sm text-muted-foreground">{formatDateTime(o.createdAt)}</span>
      </div>

      {o.status === "cancelled" && o.cancelReason && (
        <p className="rounded-input bg-danger-soft p-3 text-sm text-danger">Cancelado: {o.cancelReason}</p>
      )}

      {/* Itens */}
      <section aria-labelledby="itens">
        <h3 id="itens" className="mb-2 font-bold">Itens</h3>
        <ul className="divide-y rounded-input border">
          {o.items.map((it, i) => (
            <li key={i} className="p-3">
              <div className="flex justify-between gap-3">
                <span className="font-semibold"><span className="text-lg">{it.quantity}x</span> {it.name}</span>
                <span>{formatBRL(it.totalCents)}</span>
              </div>
              {optionLines(it.options).length > 0 && (
                <ul className="mt-1 text-sm text-muted-foreground">{optionLines(it.options).map((l, j) => <li key={j}>• {l}</li>)}</ul>
              )}
              {it.note && <p className="mt-1 rounded-input bg-warning-soft px-2 py-1 text-sm font-semibold text-warning">Obs: {it.note}</p>}
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatBRL(o.subtotalCents)}</dd></div>
          {o.type === "delivery" && <div className="flex justify-between"><dt>Entrega{o.deliveryZone ? ` (${o.deliveryZone})` : ""}</dt><dd>{formatBRL(o.deliveryFeeCents)}</dd></div>}
          {o.discountCents > 0 && <div className="flex justify-between text-success"><dt>Desconto ({o.couponCode})</dt><dd>− {formatBRL(o.discountCents)}</dd></div>}
          <div className="flex justify-between text-base font-bold"><dt>Total</dt><dd>{formatBRL(o.totalCents)}</dd></div>
          <div className="flex justify-between"><dt>Pagamento</dt><dd>{PAYMENT_METHOD_LABEL[o.paymentMethod]}</dd></div>
          {o.changeForCents ? (
            <div className="flex justify-between font-semibold"><dt>Troco para {formatBRL(o.changeForCents)}</dt><dd>levar {formatBRL(o.changeForCents - o.totalCents)}</dd></div>
          ) : null}
        </dl>
      </section>

      {/* Cliente */}
      <section aria-labelledby="cliente" className="space-y-2">
        <h3 id="cliente" className="font-bold">Cliente</h3>
        <p>{o.customerName} · {formatPhone(o.customerWhatsapp)}</p>
        {o.address && (
          <p className="flex gap-2 text-sm"><MapPin className="size-4 shrink-0" aria-hidden /> {formatAddress(o.address, { withRef: true })} · CEP {o.address.cep}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="whatsapp"><a href={customerWa} target="_blank" rel="noopener noreferrer"><WhatsAppIcon className="size-5" /> Chamar no WhatsApp</a></Button>
          {o.address && <Button asChild size="sm" variant="outline"><a href={mapsLink(o.address)} target="_blank" rel="noopener noreferrer"><ExternalLink /> Abrir no Google Maps</a></Button>}
        </div>
      </section>

      {/* Histórico */}
      {events.data?.events && events.data.events.length > 0 && (
        <section aria-labelledby="hist">
          <h3 id="hist" className="mb-1 font-bold">Histórico</h3>
          <ol className="space-y-1 text-sm text-muted-foreground">
            {events.data.events.map((e) => (
              <li key={e.id}>{formatTime(e.createdAt)} — {ORDER_STATUS_LABEL[e.status] ?? e.status}{e.note && e.note !== "seed" ? ` (${e.note})` : ""}</li>
            ))}
          </ol>
        </section>
      )}

      {/* Ações */}
      <div className="sticky bottom-0 -mx-5 flex flex-wrap gap-2 border-t bg-surface px-5 pt-4">
        {next && (
          <Button className="flex-1" onClick={() => advance(next)} disabled={mutation.isPending}>
            {ACTION_LABEL[next]}
          </Button>
        )}
        {o.status === "ready" && o.type === "delivery" && (
          <Button variant="outline" onClick={() => advance("completed")} disabled={mutation.isPending}>Concluir</Button>
        )}
        <Button variant="outline" onClick={() => printOrder(o)}><Printer /> Imprimir</Button>
        {canCancel && (
          <Button variant="ghost" className="text-danger" onClick={() => setCancelOpen(true)}>
            <XCircle /> {o.status === "new" || o.status === "pending_confirmation" ? "Recusar" : "Cancelar"}
          </Button>
        )}
      </div>

      <CancelDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        busy={mutation.isPending}
        onConfirm={(reason) =>
          mutation.mutate({ id: o.id, status: "cancelled", reason }, { onSuccess: () => { setCancelOpen(false); onClose(); } })
        }
      />
    </div>
  );
}

function CancelDialog({ open, onOpenChange, onConfirm, busy }: { open: boolean; onOpenChange: (o: boolean) => void; onConfirm: (reason: string) => void; busy: boolean }) {
  const [reason, setReason] = useState("");
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Cancelar pedido"
      description="O cliente verá o motivo na página do pedido."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Voltar</Button>
          <Button variant="danger" disabled={!reason.trim() || busy} onClick={() => onConfirm(reason.trim())}>Cancelar pedido</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {CANCEL_REASONS.map((r) => (
            <button key={r} type="button" onClick={() => setReason(r)} className={`min-h-11 rounded-pill border px-3 text-sm ${reason === r ? "border-primary bg-primary-soft" : "hover:bg-muted"}`}>
              {r}
            </button>
          ))}
        </div>
        <Label htmlFor="motivo">Motivo</Label>
        <Textarea id="motivo" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} rows={2} />
      </div>
    </Modal>
  );
}
