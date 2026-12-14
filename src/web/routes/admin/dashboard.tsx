import { useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { formatBRL } from "@shared/money";
import { ORIGIN_LABEL, PAYMENT_METHOD_LABEL, ORDER_TYPE_LABEL } from "@shared/labels";
import { api } from "@/lib/api";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type Bucket = { key: string; count: number; revenue: number };
type Dashboard = {
  range: number; from: number; revenueCents: number; orders: number; avgTicketCents: number; cancelled: number;
  byOrigin: Bucket[]; byPayment: Bucket[]; byType: Bucket[];
  byHour: { hour: number; count: number }[];
  topProducts: { name: string; quantity: number; revenue: number }[];
};
type Range = "today" | "7d" | "30d";

export function AdminDashboard() {
  const [range, setRange] = useState<Range>("today");
  const q = useQuery({
    queryKey: ["admin-dashboard", range],
    queryFn: () => api<Dashboard>(`/admin/dashboard?range=${range}`),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const d = q.data;

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-3 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <div className="ml-auto"><Tabs label="Período" value={range} onChange={setRange} items={[["today", "Hoje"], ["7d", "7 dias"], ["30d", "30 dias"]]} /></div>
      </div>
      <p className="text-sm text-muted-foreground">Vendas consideram pedidos confirmados (exclui cancelados, aguardando pagamento e aguardando confirmação).</p>

      {q.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-card" />)}</div>
      ) : q.isError || !d ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : (
        <div className={cn("space-y-4 transition-opacity", q.isFetching && q.isPlaceholderData && "opacity-60")}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Faturamento" value={formatBRL(d.revenueCents)} />
            <Stat label="Pedidos" value={String(d.orders)} />
            <Stat label="Ticket médio" value={formatBRL(d.avgTicketCents)} />
            <Stat label="Cancelados" value={String(d.cancelled)} />
          </div>

          {d.orders === 0 ? (
            <Card><EmptyState title="Nenhuma venda no período" description="Os números aparecem aqui assim que os pedidos forem confirmados." /></Card>
          ) : (
            <>
              <Card className="p-5">
                <h2 className="text-lg font-bold">Pedidos por hora</h2>
                <HourChart data={d.byHour} />
              </Card>
              <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                <Breakdown title="Por origem" rows={d.byOrigin} labels={ORIGIN_LABEL} />
                <Breakdown title="Por pagamento" rows={d.byPayment} labels={PAYMENT_METHOD_LABEL} />
                <Breakdown title="Por tipo" rows={d.byType} labels={ORDER_TYPE_LABEL} />
              </div>
              <Card className="p-5">
                <h2 className="mb-3 text-lg font-bold">Top 10 produtos</h2>
                <BarList
                  rows={d.topProducts.map((p) => ({ label: p.name, value: p.quantity, detail: `${p.quantity} un · ${formatBRL(p.revenue)}` }))}
                  ranked
                />
              </Card>
            </>
          )}
        </div>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 whitespace-nowrap font-heading text-2xl font-bold tabular-nums xl:text-3xl">{value}</p>
    </Card>
  );
}

/** Barras horizontais de série única (cor primária, sem legenda; o valor fica em texto ao lado). */
function BarList({ rows, ranked }: { rows: { label: string; value: number; detail: string }[]; ranked?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-muted-foreground">Sem dados.</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r, i) => (
        <li key={r.label} className="group" title={`${r.label}: ${r.detail}`}>
          <div className="mb-1 flex flex-wrap justify-between gap-x-3 text-sm">
            <span className="min-w-0 font-medium">{ranked && <span className="mr-1 text-muted-foreground">{i + 1}.</span>}{r.label}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{r.detail}</span>
          </div>
          <div className="h-2.5 w-full" aria-hidden>
            <div className="h-full rounded-r-[4px] bg-primary transition-opacity group-hover:opacity-80" style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Breakdown({ title, rows, labels }: { title: string; rows: Bucket[]; labels: Record<string, string> }) {
  const total = rows.reduce((a, r) => a + r.count, 0) || 1;
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  return (
    <Card className="p-5">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      <BarList rows={sorted.map((r) => ({ label: labels[r.key] ?? r.key, value: r.count, detail: `${r.count} · ${Math.round((r.count / total) * 100)}% · ${formatBRL(r.revenue)}` }))} />
    </Card>
  );
}

/** Colunas verticais 0–23h com tooltip ao passar o mouse/foco e tabela acessível. */
function HourChart({ data }: { data: { hour: number; count: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  // Mostra só a faixa com movimento (com 1h de folga), para não espremer as barras
  const active = data.filter((h) => h.count > 0).map((h) => h.hour);
  const lo = Math.max(0, Math.min(...active) - 1);
  const hi = Math.min(23, Math.max(...active) + 1);
  const shown = data.filter((h) => h.hour >= lo && h.hour <= hi);
  const max = Math.max(1, ...shown.map((h) => h.count));
  const peak = shown.reduce((a, b) => (b.count > a.count ? b : a), shown[0]);
  const ticks = [max, Math.round(max / 2), 0].filter((v, i, a) => a.indexOf(v) === i);

  return (
    <div className="mt-2">
      <p className="mb-3 text-sm text-muted-foreground">Pico às {peak.hour}h, com {peak.count} pedido(s).</p>
      <div className="flex gap-2">
        <div className="flex h-48 flex-col justify-between pb-6 text-right text-xs tabular-nums text-muted-foreground" aria-hidden>
          {ticks.map((t) => <span key={t}>{t}</span>)}
        </div>
        <div className="relative flex-1">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-42 border-t border-dashed border-border" aria-hidden />
          <div className="pointer-events-none absolute inset-x-0 top-21 border-t border-dashed border-border" aria-hidden />
          <div className="flex h-48 items-end gap-0.5" role="img" aria-label="Gráfico de pedidos por hora; a tabela abaixo traz os valores.">
            {shown.map((h) => (
              <button
                key={h.hour}
                type="button"
                className="group relative flex h-full flex-1 flex-col justify-end pb-6 outline-none"
                onMouseEnter={() => setHover(h.hour)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(h.hour)}
                onBlur={() => setHover(null)}
                aria-label={`${h.hour}h: ${h.count} pedido(s)`}
              >
                <span
                  className={cn("mx-auto block w-full max-w-8 rounded-t-[4px] bg-primary transition-opacity", hover !== null && hover !== h.hour && "opacity-50")}
                  style={{ height: h.count ? `${(h.count / max) * 168}px` : "0px" }}
                />
                <span className="absolute inset-x-0 bottom-0 border-t border-border pt-1 text-center text-xs tabular-nums text-muted-foreground">{h.hour}h</span>
                {hover === h.hour && (
                  <span className="absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-input bg-foreground px-2 py-1 text-xs font-semibold text-background shadow-raised" style={{ bottom: `${(h.count / max) * 168 + 28}px` }}>
                    {h.hour}h · {h.count} pedido(s)
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted-foreground">Ver tabela</summary>
        <table className="mt-2 w-full max-w-sm">
          <thead><tr className="text-left"><th scope="col" className="py-1">Hora</th><th scope="col" className="py-1 text-right">Pedidos</th></tr></thead>
          <tbody>{shown.map((h) => <tr key={h.hour} className="border-t"><td className="py-1">{h.hour}h</td><td className="py-1 text-right tabular-nums">{h.count}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
