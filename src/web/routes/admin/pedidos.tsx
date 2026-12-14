import { useCallback, useMemo, useState } from "react";
import { useOutletContext } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Wifi, WifiOff, VolumeX } from "lucide-react";
import type { AdminOrder } from "@shared/types";
import { nextStatus, type OrderStatus } from "@shared/constants";
import { formatBRL } from "@shared/money";
import { api } from "@/lib/api";
import { useAudioReady, notifyBrowser, useAdminSettings, useOrderAlarm, useOrderStatus, useOrdersBoard } from "@/lib/admin";
import { useNow } from "@/lib/use-now";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { OrderCard } from "@/components/admin/order-card";
import { OrderDetail } from "@/components/admin/order-detail";
import { printOrder } from "@/components/admin/print-ticket";
import { cn } from "@/lib/utils";
import type { AdminOutletContext } from "./layout";

const COLUMNS: { key: string; title: string; statuses: OrderStatus[] }[] = [
  { key: "new", title: "Novos", statuses: ["pending_confirmation", "new"] },
  { key: "preparing", title: "Em preparo", statuses: ["preparing"] },
  { key: "ready", title: "Prontos", statuses: ["ready"] },
  { key: "out", title: "Saiu para entrega", statuses: ["out_for_delivery"] },
  { key: "done", title: "Concluídos hoje", statuses: ["completed"] },
];

type Tab = "board" | "awaiting" | "cancelled";

export function AdminOrders() {
  const { sound } = useOutletContext<AdminOutletContext>();
  const settings = useAdminSettings();
  const [tab, setTab] = useState<Tab>("board");
  const [openId, setOpenId] = useState<string | null>(null);
  const now = useNow(30_000);
  const audioOk = useAudioReady();
  const mutation = useOrderStatus();

  const onNew = useCallback((fresh: AdminOrder[]) => {
    for (const o of fresh) notifyBrowser(`Novo pedido #${o.shortCode}`, `${o.customerName} · ${formatBRL(o.totalCents)}`);
  }, []);
  const board = useOrdersBoard(onNew);
  const cancelled = useQuery({
    queryKey: ["admin-orders", "cancelled"],
    queryFn: () => api<AdminOrder[]>("/admin/orders?view=cancelled"),
    enabled: tab === "cancelled",
  });

  const orders = board.data ?? [];
  const pendingAccept = orders.filter((o) => o.status === "new" || o.status === "pending_confirmation");
  const awaiting = orders.filter((o) => o.status === "awaiting_payment");
  useOrderAlarm(pendingAccept.length > 0, sound);

  const byColumn = useMemo(
    () =>
      COLUMNS.map((c) => ({
        ...c,
        orders: orders
          .filter((o) => c.statuses.includes(o.status))
          .sort((a, b) => (c.key === "done" ? b.updatedAt - a.updatedAt : (a.paidAt ?? a.createdAt) - (b.paidAt ?? b.createdAt))),
      })),
    [orders],
  );

  const all = [...orders, ...(cancelled.data ?? [])];
  const open = all.find((o) => o.id === openId) ?? null;
  const lateAfter = settings.data?.lateAfterMinutes ?? 45;
  const autoPrint = settings.data?.autoPrint ?? false;

  const advance = (o: AdminOrder) => {
    const to = nextStatus(o.status, o.type);
    if (!to) return;
    mutation.mutate({ id: o.id, status: to }, { onSuccess: (updated) => { if (to === "preparing" && autoPrint) printOrder(updated); } });
  };

  return (
    <main className="p-3 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Pedidos</h1>
        <span className={cn("inline-flex items-center gap-1 rounded-pill px-2 py-0.5 text-xs font-semibold", board.connected ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
          {board.connected ? <Wifi className="size-3" /> : <WifiOff className="size-3" />} {board.connected ? "Ao vivo" : "Reconectando…"}
        </span>
        {pendingAccept.length > 0 && sound && !audioOk && (
          <span className="inline-flex items-center gap-1 rounded-pill bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
            <VolumeX className="size-3" /> Clique em qualquer lugar para liberar o som
          </span>
        )}
        <div role="tablist" aria-label="Visualização" className="ml-auto flex gap-1 rounded-pill bg-muted p-1">
          {([
            ["board", "Quadro"],
            ["awaiting", `Aguardando pagamento (${awaiting.length})`],
            ["cancelled", "Cancelados"],
          ] as [Tab, string][]).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("min-h-11 rounded-pill px-3 text-sm font-semibold", tab === k ? "bg-surface shadow-card" : "text-muted-foreground")}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {board.isLoading ? (
        <div className="flex gap-3 overflow-hidden">{COLUMNS.map((c) => <Skeleton key={c.key} className="h-96 w-72 shrink-0 rounded-card" />)}</div>
      ) : board.isError ? (
        <ErrorState onRetry={() => board.refetch()} />
      ) : tab === "board" ? (
        // Colunas com rolagem horizontal e "snap" no celular/tablet
        <div className="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-4 md:mx-0 md:px-0">
          {byColumn.map((col) => (
            <section key={col.key} aria-labelledby={`col-${col.key}`} className="flex w-[85vw] max-w-80 shrink-0 snap-start flex-col rounded-card bg-muted/70 p-2 sm:w-72">
              <h2 id={`col-${col.key}`} className="flex items-center justify-between px-2 py-2 font-bold">
                {col.title}
                <span className={cn("rounded-pill px-2 text-sm", col.key === "new" && col.orders.length ? "animate-blink bg-primary text-primary-foreground" : "bg-surface")}>{col.orders.length}</span>
              </h2>
              <div className="flex flex-col gap-2">
                {col.orders.length === 0 ? (
                  <p className="px-2 py-8 text-center text-sm text-muted-foreground">Nenhum pedido</p>
                ) : (
                  col.orders.map((o) => (
                    <OrderCard key={o.id} o={o} now={now} lateAfter={lateAfter} onOpen={() => setOpenId(o.id)} onAdvance={() => advance(o)} busy={mutation.isPending && mutation.variables?.id === o.id} />
                  ))
                )}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <List
          orders={tab === "awaiting" ? awaiting : cancelled.data ?? []}
          loading={tab === "cancelled" && cancelled.isLoading}
          empty={tab === "awaiting" ? "Nenhum pedido aguardando pagamento online." : "Nenhum pedido cancelado nos últimos 7 dias."}
          now={now}
          lateAfter={lateAfter}
          onOpen={setOpenId}
        />
      )}

      <OrderDetail order={open} onClose={() => setOpenId(null)} autoPrint={autoPrint} />
    </main>
  );
}

function List({ orders, loading, empty, now, lateAfter, onOpen }: { orders: AdminOrder[]; loading: boolean; empty: string; now: number; lateAfter: number; onOpen: (id: string) => void }) {
  if (loading) return <Skeleton className="h-64 w-full rounded-card" />;
  if (!orders.length) return <EmptyState title={empty} />;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {orders.map((o) => <OrderCard key={o.id} o={o} now={now} lateAfter={lateAfter} onOpen={() => onOpen(o.id)} onAdvance={() => {}} busy={false} />)}
    </div>
  );
}
