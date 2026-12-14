import type { AdminOrder } from "@shared/types";
import { nextStatus } from "@shared/constants";
import { formatBRL } from "@shared/money";
import { formatTime } from "@shared/format";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { elapsedLabel, elapsedMin } from "@/lib/use-now";
import { OriginBadge, PaymentBadge, TypeBadge } from "./order-badges";

export const ACTION_LABEL: Record<string, string> = {
  new: "Confirmar pedido",
  preparing: "Aceitar e preparar",
  ready: "Marcar como pronto",
  out_for_delivery: "Saiu para entrega",
  completed: "Concluir",
};

export function OrderCard({
  o,
  now,
  lateAfter,
  onOpen,
  onAdvance,
  busy,
}: {
  o: AdminOrder;
  now: number;
  lateAfter: number;
  onOpen: () => void;
  onAdvance: () => void;
  busy: boolean;
}) {
  const fresh = o.status === "new" || o.status === "pending_confirmation";
  const done = o.status === "completed" || o.status === "cancelled";
  const startedAt = o.paidAt ?? o.createdAt;
  const min = elapsedMin(startedAt, now);
  const late = !done && o.status !== "awaiting_payment" && min >= lateAfter;
  const next = nextStatus(o.status, o.type);
  const count = o.items.reduce((a, i) => a + i.quantity, 0);

  return (
    <article
      className={cn(
        "rounded-card bg-surface p-3 shadow-card",
        fresh && "ring-2 ring-primary",
        late && "ring-2 ring-danger",
      )}
      aria-label={`Pedido ${o.shortCode}`}
    >
      <button type="button" onClick={onOpen} className="block w-full text-left" aria-label={`Abrir pedido #${o.shortCode}`}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="flex items-center gap-2 text-lg font-bold">
              #{o.shortCode}
              {fresh && <span className="animate-blink rounded-pill bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">NOVO</span>}
            </p>
            <p className="text-sm text-muted-foreground">{formatTime(o.createdAt)} · {o.customerName}</p>
          </div>
          {!done && (
            <span className={cn("rounded-pill px-2 py-0.5 text-sm font-bold tabular-nums", late ? "bg-danger text-danger-foreground" : "bg-muted text-foreground")} title="Tempo decorrido">
              {elapsedLabel(min)}
            </span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <TypeBadge o={o} />
          <OriginBadge o={o} />
          <PaymentBadge o={o} />
        </div>
        <p className="mt-2 line-clamp-2 text-sm">
          {o.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}
        </p>
        <p className="mt-1 flex justify-between text-sm">
          <span className="text-muted-foreground">{count} {count === 1 ? "item" : "itens"}</span>
          <strong>{formatBRL(o.totalCents)}</strong>
        </p>
      </button>
      {next && (
        <Button size="sm" className="mt-3 w-full" variant={fresh ? "primary" : "secondary"} onClick={onAdvance} disabled={busy}>
          {ACTION_LABEL[next]}
        </Button>
      )}
    </article>
  );
}
