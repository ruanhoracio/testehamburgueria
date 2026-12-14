import { useCallback, useRef } from "react";
import { Link, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Clock, MapPin, MessageCircleQuestion, Receipt } from "lucide-react";
import { toast } from "sonner";
import type { PublicOrder } from "@shared/types";
import { formatBRL } from "@shared/money";
import { formatAddress, formatTime } from "@shared/format";
import { optionLines } from "@shared/pricing";
import { ORDER_TYPE_LABEL, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL } from "@shared/labels";
import { api, ApiError } from "@/lib/api";
import { useLiveChannel } from "@/lib/realtime";
import { waLink } from "@/lib/text";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusTimeline } from "@/components/order/status-timeline";
import { PixPanel } from "@/components/order/pix-panel";
import { CardPanel } from "@/components/order/card-panel";
import { WhatsAppIcon } from "@/components/store/whatsapp-fab";
import { Row } from "./sacola";

export function OrderTrackingPage() {
  const { codigo = "" } = useParams();
  const qc = useQueryClient();
  const key = ["order", codigo];
  const connectedRef = useRef(false);

  const q = useQuery({
    queryKey: key,
    queryFn: () => api<PublicOrder>(`/public/orders/${codigo}`),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
    // Plano B do tempo real: polling (mais frequente enquanto aguarda pagamento)
    refetchInterval: (query) => {
      const st = query.state.data?.status;
      if (st === "completed" || st === "cancelled") return false;
      if (connectedRef.current) return 60_000;
      return st === "awaiting_payment" ? 4_000 : 10_000;
    },
  });

  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ["order", codigo] }), [qc, codigo]);
  const done = q.data?.status === "completed" || q.data?.status === "cancelled";
  const connected = useLiveChannel(done || !codigo ? null : `/api/public/orders/${codigo}/ws`, () => refresh());
  connectedRef.current = connected;

  if (q.isLoading) {
    return (
      <>
        <PageHeader title="Seu pedido" />
        <div className="space-y-3 p-4"><Skeleton className="h-24 w-full rounded-card" /><Skeleton className="h-72 w-full rounded-card" /></div>
      </>
    );
  }
  if (q.error instanceof ApiError && q.error.status === 404) {
    return (
      <>
        <PageHeader title="Seu pedido" />
        <EmptyState title="Pedido não encontrado" description="Confira o link que você recebeu." action={<Button asChild><Link to="/cardapio">Ver cardápio</Link></Button>} />
      </>
    );
  }
  if (q.isError || !q.data) return <><PageHeader title="Seu pedido" /><ErrorState onRetry={() => q.refetch()} /></>;

  const o = q.data;
  const storeWa = waLink(o.store.whatsapp, `Olá! Sobre o meu pedido #${o.shortCode}.`);
  const simulate = async (outcome: "paid" | "expired") => {
    try {
      await api(`/public/orders/${codigo}/pay/simulate`, { method: "POST", json: { outcome } });
      refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Erro");
    }
  };
  const estimateFrom = o.acceptedAt ?? o.paidAt ?? o.createdAt;
  // "Tempo de entrega" configurado no admin já inclui o preparo; retirada/mesa usam o tempo de preparo
  const etaMin = o.type === "delivery" ? o.store.deliveryMinutes : o.store.prepMinutes;
  const showEta = ["new", "preparing", "ready", "out_for_delivery"].includes(o.status);

  return (
    <>
      <PageHeader title={`Pedido #${o.shortCode}`} />
      <main className="space-y-4 p-4 pb-16">
        {/* Cabeçalho de status */}
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">Pedido feito às {formatTime(o.createdAt)}</p>
              <h1 className="mt-1 text-2xl font-bold">
                {o.status === "awaiting_payment" && "Aguardando pagamento"}
                {o.status === "pending_confirmation" && "Aguardando a loja confirmar"}
                {o.status === "cancelled" && "Pedido cancelado"}
                {["new", "preparing", "ready", "out_for_delivery", "completed"].includes(o.status) && greeting(o)}
              </h1>
            </div>
            <Badge variant={connected ? "success" : "neutral"} aria-label={connected ? "Atualização ao vivo" : "Atualização automática"}>
              <span className={`size-2 rounded-pill ${connected ? "bg-success" : "bg-muted-foreground"}`} /> {connected ? "Ao vivo" : "Auto"}
            </Badge>
          </div>
          {showEta && (
            <p className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="size-4" aria-hidden /> Previsão: {formatTime(estimateFrom + etaMin * 60_000)}–{formatTime(estimateFrom + (etaMin + 15) * 60_000)}
            </p>
          )}
          {o.status === "pending_confirmation" && (
            <p className="mt-2 text-muted-foreground">Recebemos seu pedido pelo WhatsApp. Assim que a loja confirmar, você acompanha tudo por aqui.</p>
          )}
          {o.status === "cancelled" && (
            <p className="mt-2 flex gap-2 rounded-input bg-danger-soft p-3 text-sm text-danger">
              <Ban className="size-4 shrink-0" aria-hidden /> {o.cancelReason ?? "Este pedido foi cancelado."}
            </p>
          )}
        </Card>

        {o.status === "awaiting_payment" && o.paymentMethod === "pix_online" && (
          <PixPanel
            code={o.payment?.pixCode ?? null}
            base64={o.payment?.pixQrBase64 ?? null}
            expiresAt={o.payment?.expiresAt ?? null}
            totalCents={o.totalCents}
            onSimulate={o.payment?.provider === "mock" ? simulate : undefined}
          />
        )}
        {o.status === "awaiting_payment" && o.paymentMethod === "card_online" && (
          <CardPanel code={codigo} totalCents={o.totalCents} onPaid={refresh} />
        )}

        {!["awaiting_payment", "pending_confirmation", "cancelled"].includes(o.status) && (
          <Card className="p-5">
            <StatusTimeline order={o} />
          </Card>
        )}

        <Button asChild variant="whatsapp" className="w-full">
          <a href={storeWa} target="_blank" rel="noopener noreferrer"><WhatsAppIcon className="size-5" /> Falar com a loja no WhatsApp</a>
        </Button>

        {/* Resumo */}
        <Card className="space-y-3 p-5">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Receipt className="size-5" aria-hidden /> Resumo</h2>
          <ul className="space-y-3">
            {o.items.map((it, i) => (
              <li key={i} className="flex justify-between gap-3">
                <div>
                  <p className="font-medium">{it.quantity}x {it.name}</p>
                  {optionLines(it.options).map((l, j) => <p key={j} className="text-sm text-muted-foreground">• {l}</p>)}
                  {it.note && <p className="text-sm text-muted-foreground">Obs: {it.note}</p>}
                </div>
                <span className="shrink-0">{formatBRL(it.totalCents)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1 border-t pt-3">
            <Row label="Subtotal" value={formatBRL(o.subtotalCents)} />
            {o.type === "delivery" && <Row label={`Entrega${o.deliveryZone ? ` (${o.deliveryZone})` : ""}`} value={formatBRL(o.deliveryFeeCents)} />}
            {o.discountCents > 0 && <Row label={`Desconto${o.couponCode ? ` (${o.couponCode})` : ""}`} value={`− ${formatBRL(o.discountCents)}`} accent />}
            <div className="border-t pt-2"><Row label="Total" value={formatBRL(o.totalCents)} strong /></div>
          </div>
          <dl className="space-y-2 border-t pt-3 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Tipo</dt><dd>{o.type === "table" ? `Mesa ${o.tableNumber}` : ORDER_TYPE_LABEL[o.type]}</dd></div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted-foreground">Pagamento</dt>
              <dd className="text-right">
                {PAYMENT_METHOD_LABEL[o.paymentMethod]}
                {o.changeForCents ? ` · troco p/ ${formatBRL(o.changeForCents)}` : ""}
                <Badge className="ml-2" variant={o.paymentStatus === "paid" ? "success" : o.paymentStatus === "pending" ? "warning" : "neutral"}>
                  {PAYMENT_STATUS_LABEL[o.paymentStatus]}
                </Badge>
              </dd>
            </div>
            {o.address && (
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground"><MapPin className="inline size-4" aria-hidden /> Endereço</dt>
                <dd className="text-right">{formatAddress(o.address, { withRef: true })}</dd>
              </div>
            )}
          </dl>
        </Card>

        <div className="flex flex-col items-center gap-2 pt-2 text-center text-sm text-muted-foreground">
          <MessageCircleQuestion className="size-5" aria-hidden />
          <p>Guarde este link para acompanhar o pedido.</p>
          <Button asChild variant="link"><Link to="/cardapio">Voltar ao cardápio</Link></Button>
        </div>
      </main>
    </>
  );
}

function greeting(o: PublicOrder) {
  switch (o.status) {
    case "new": return "Pedido recebido!";
    case "preparing": return "Seu pedido está sendo preparado";
    case "ready": return o.type === "pickup" ? "Pronto para retirada!" : o.type === "table" ? "Pronto! Já vai para a mesa" : "Pronto! Aguardando o entregador";
    case "out_for_delivery": return "Saiu para entrega!";
    case "completed": return o.type === "delivery" ? "Pedido entregue. Bom apetite!" : "Pedido concluído. Bom apetite!";
    default: return "";
  }
}
