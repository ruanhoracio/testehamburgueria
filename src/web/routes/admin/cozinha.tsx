import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router";
import { ArrowLeft, Check, Maximize, Minimize } from "lucide-react";
import { optionLines } from "@shared/pricing";
import { formatTime } from "@shared/format";
import { useAdminSettings, useOrderAlarm, useOrderStatus, useOrdersBoard } from "@/lib/admin";
import { elapsedLabel, elapsedMin, useNow } from "@/lib/use-now";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { cn } from "@/lib/utils";
import type { AdminOutletContext } from "./layout";

/** Modo KDS: só pedidos "Em preparo", fontes grandes, botão "Pronto". Para tablet/TV na cozinha. */
export function KitchenDisplay() {
  const { sound } = useOutletContext<AdminOutletContext>();
  const board = useOrdersBoard();
  const settings = useAdminSettings();
  const mutation = useOrderStatus();
  const now = useNow(15_000);
  const [fs, setFs] = useState(false);

  useEffect(() => {
    const h = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  const preparing = (board.data ?? []).filter((o) => o.status === "preparing").sort((a, b) => (a.acceptedAt ?? 0) - (b.acceptedAt ?? 0));
  const waiting = (board.data ?? []).filter((o) => o.status === "new" || o.status === "pending_confirmation").length;
  useOrderAlarm(waiting > 0, sound);
  const lateAfter = settings.data?.lateAfterMinutes ?? 45;

  return (
    <main className="min-h-dvh bg-foreground p-4 text-background">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <Button asChild variant="secondary" size="sm"><Link to="/admin/pedidos"><ArrowLeft /> Pedidos</Link></Button>
        <h1 className="text-3xl font-bold">Cozinha</h1>
        <span className="text-xl">{preparing.length} em preparo</span>
        {waiting > 0 && <span className="animate-blink rounded-pill bg-primary px-3 py-1 text-lg font-bold text-primary-foreground">{waiting} aguardando aceite</span>}
        <span className={cn("ml-auto size-3 rounded-pill", board.connected ? "bg-success" : "bg-warning")} title={board.connected ? "Ao vivo" : "Reconectando"} />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}
        >
          {fs ? <Minimize /> : <Maximize />} {fs ? "Sair da tela cheia" : "Tela cheia"}
        </Button>
      </header>

      {board.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-80 rounded-card opacity-20" />)}</div>
      ) : board.isError ? (
        <div className="rounded-card bg-surface text-foreground"><ErrorState onRetry={() => board.refetch()} /></div>
      ) : preparing.length === 0 ? (
        <div className="rounded-card bg-surface text-foreground"><EmptyState title="Nenhum pedido em preparo" description="Os pedidos aceitos aparecem aqui automaticamente." /></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {preparing.map((o) => {
            const min = elapsedMin(o.acceptedAt ?? o.createdAt, now);
            const late = min >= lateAfter;
            return (
              <article key={o.id} className={cn("flex flex-col rounded-card bg-surface p-5 text-foreground", late && "ring-4 ring-danger")}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-4xl font-bold">#{o.shortCode}</p>
                    <p className="text-lg font-semibold text-muted-foreground">
                      {o.type === "table" ? `MESA ${o.tableNumber}` : o.type === "pickup" ? "RETIRADA" : "ENTREGA"} · {o.customerName.split(" ")[0]} · {formatTime(o.createdAt)}
                    </p>
                  </div>
                  <span className={cn("rounded-pill px-3 py-1 text-2xl font-bold tabular-nums", late ? "bg-danger text-danger-foreground" : "bg-muted")}>{elapsedLabel(min)}</span>
                </div>
                <ul className="mt-4 flex-1 space-y-3">
                  {o.items.map((it, i) => (
                    <li key={i} className="border-b pb-3 last:border-0">
                      <p className="text-2xl font-bold"><span className="text-primary">{it.quantity}x</span> {it.name}</p>
                      {optionLines(it.options).map((l, j) => <p key={j} className="text-xl">• {l}</p>)}
                      {it.note && <p className="mt-1 rounded-input bg-warning-soft px-3 py-1 text-xl font-bold text-warning">⚠ {it.note}</p>}
                    </li>
                  ))}
                </ul>
                <Button
                  size="lg"
                  variant="success"
                  className="mt-4 h-20 w-full text-2xl"
                  disabled={mutation.isPending && mutation.variables?.id === o.id}
                  onClick={() => mutation.mutate({ id: o.id, status: "ready" })}
                >
                  <Check className="!size-8" /> Pronto
                </Button>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
