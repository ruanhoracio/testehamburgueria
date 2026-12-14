import { Check } from "lucide-react";
import type { PublicOrder } from "@shared/types";
import { formatTime } from "@shared/format";
import { cn } from "@/lib/utils";

type Step = { key: string; label: string; at: number | null };

export function stepsFor(o: Pick<PublicOrder, "type" | "createdAt" | "paidAt" | "acceptedAt" | "readyAt" | "dispatchedAt" | "completedAt">): Step[] {
  const received = o.paidAt ?? o.createdAt;
  if (o.type === "delivery") {
    return [
      { key: "new", label: "Recebido", at: received },
      { key: "preparing", label: "Em preparo", at: o.acceptedAt },
      { key: "ready", label: "Pronto", at: o.readyAt },
      { key: "out_for_delivery", label: "Saiu para entrega", at: o.dispatchedAt },
      { key: "completed", label: "Entregue", at: o.completedAt },
    ];
  }
  return [
    { key: "new", label: "Recebido", at: received },
    { key: "preparing", label: "Em preparo", at: o.acceptedAt },
    { key: "ready", label: o.type === "pickup" ? "Pronto para retirada" : "Pronto", at: o.readyAt },
    { key: "completed", label: o.type === "pickup" ? "Retirado" : "Servido", at: o.completedAt },
  ];
}

export function StatusTimeline({ order }: { order: PublicOrder }) {
  const steps = stepsFor(order);
  const current = steps.findIndex((s) => s.key === order.status);
  return (
    <ol className="space-y-0" aria-label="Andamento do pedido">
      {steps.map((s, i) => {
        const done = i < current || order.status === "completed";
        const active = i === current && order.status !== "completed";
        return (
          <li key={s.key} className="flex gap-3" aria-current={active ? "step" : undefined}>
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-pill border-2 text-sm font-bold",
                  done && "border-success bg-success text-success-foreground",
                  active && "border-primary bg-primary text-primary-foreground",
                  !done && !active && "border-input bg-surface text-muted-foreground",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              {i < steps.length - 1 && <span className={cn("my-1 w-0.5 flex-1 min-h-6", done ? "bg-success" : "bg-border")} />}
            </div>
            <div className="pb-5 pt-1">
              <p className={cn("font-semibold", !done && !active && "text-muted-foreground")}>{s.label}</p>
              {s.at && (done || active) && <p className="text-sm text-muted-foreground">{formatTime(s.at)}</p>}
              {active && <p className="sr-only">Etapa atual</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
