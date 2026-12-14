import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ShoppingBag, Tag, X } from "lucide-react";
import { formatBRL } from "@shared/money";
import { optionLines } from "@shared/pricing";
import { useMenu, useStore } from "@/lib/queries";
import { bag, resolveBag, useBag } from "@/lib/bag";
import { api, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { QuantityStepper } from "@/components/ui/quantity";
import { ProductImage } from "@/components/store/product-image";

export type CouponPreview = { code: string; discountCents: number; label: string };

/** Valida o cupom aplicado contra o subtotal atual (o servidor revalida ao criar o pedido). */
export function useCouponPreview(code: string | null, subtotalCents: number) {
  return useQuery({
    queryKey: ["coupon", code, subtotalCents],
    queryFn: () => api<CouponPreview>("/public/coupons/validate", { method: "POST", json: { code, subtotalCents } }),
    enabled: !!code && subtotalCents > 0,
    retry: false,
    staleTime: 60_000,
  });
}

export function BagPage() {
  const menu = useMenu();
  const store = useStore();
  const state = useBag();
  const navigate = useNavigate();
  const { lines, subtotalCents, count, hasIssues } = resolveBag(state.items, menu.data);
  const coupon = useCouponPreview(state.coupon, subtotalCents);
  const discount = coupon.data?.discountCents ?? 0;

  if (menu.isLoading || store.isLoading) {
    return (
      <>
        <PageHeader title="Sacola" />
        <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 w-full rounded-card" />)}</div>
      </>
    );
  }
  if (menu.isError || store.isError || !store.data) {
    return <><PageHeader title="Sacola" /><ErrorState onRetry={() => { menu.refetch(); store.refetch(); }} /></>;
  }

  const s = store.data;
  if (count === 0) {
    return (
      <>
        <PageHeader title="Sacola" />
        <EmptyState
          icon={<ShoppingBag />}
          title="Sua sacola está vazia"
          description="Escolha seus itens no cardápio para começar."
          action={<Button asChild><Link to="/cardapio">Ver cardápio</Link></Button>}
        />
      </>
    );
  }

  const belowMin = subtotalCents < s.minOrderCents;
  const blocked = hasIssues || belowMin || !s.status.open;

  return (
    <>
      <PageHeader
        title="Sacola"
        action={<Button variant="ghost" size="sm" onClick={() => bag.clear()}>Limpar</Button>}
      />
      <main className="space-y-4 p-4 pb-40">
        <ul className="space-y-3">
          {lines.map((l) => (
            <li key={l.item.key}>
              <Card className={l.issue ? "p-3 ring-2 ring-danger" : "p-3"}>
                <div className="flex gap-3">
                  <ProductImage src={l.imageUrl} className="size-16 shrink-0 rounded-input" />
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-2">
                      <h2 className="font-semibold">{l.name}</h2>
                      <span className="shrink-0 font-semibold">{formatBRL(l.totalCents)}</span>
                    </div>
                    {optionLines(l.options).length > 0 && (
                      <ul className="mt-1 text-sm text-muted-foreground">
                        {optionLines(l.options).map((o, i) => <li key={i}>• {o}</li>)}
                      </ul>
                    )}
                    {l.item.note && <p className="mt-1 text-sm text-muted-foreground">Obs: {l.item.note}</p>}
                    {l.item.quantity > 1 && <p className="mt-1 text-xs text-muted-foreground">{formatBRL(l.unitPriceCents)} cada</p>}
                  </div>
                </div>
                {l.issue && (
                  <p role="alert" className="mt-2 flex items-center gap-2 text-sm font-medium text-danger">
                    <AlertTriangle className="size-4 shrink-0" /> {l.issue}
                  </p>
                )}
                <div className="mt-2 flex items-center justify-end gap-2">
                  {l.issue ? (
                    <Button variant="outline" size="sm" onClick={() => bag.remove(l.item.key)}>Remover</Button>
                  ) : (
                    <QuantityStepper
                      size="sm"
                      value={l.item.quantity}
                      allowRemove
                      onChange={(v) => bag.setQuantity(l.item.key, v)}
                      label={`Quantidade de ${l.name}`}
                    />
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>

        <Button asChild variant="outline" className="w-full"><Link to="/cardapio">Adicionar mais itens</Link></Button>

        <CouponBox applied={state.coupon} preview={coupon.data} error={coupon.error} loading={coupon.isFetching} />

        <Card className="space-y-2 p-4">
          <Row label="Subtotal" value={formatBRL(subtotalCents)} />
          <Row label="Taxa de entrega" value="Calculada no checkout" muted />
          {discount > 0 && <Row label={`Desconto (${coupon.data?.code})`} value={`− ${formatBRL(discount)}`} accent />}
          <div className="border-t pt-2">
            <Row label="Total" value={formatBRL(subtotalCents - discount)} strong />
          </div>
        </Card>

        {belowMin && (
          <p role="status" className="rounded-card bg-warning-soft p-3 text-sm text-warning">
            O pedido mínimo é {formatBRL(s.minOrderCents)}. Faltam {formatBRL(s.minOrderCents - subtotalCents)}.
          </p>
        )}
        {!s.status.open && (
          <p role="status" className="rounded-card bg-warning-soft p-3 text-sm text-warning">
            A loja está fechada. {s.status.nextOpening ?? ""}
          </p>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-2xl p-3">
          <Button size="lg" className="w-full" disabled={blocked} onClick={() => navigate("/checkout")}>
            {!s.status.open ? "Loja fechada" : `Continuar • ${formatBRL(subtotalCents - discount)}`}
          </Button>
        </div>
      </div>
    </>
  );
}

function CouponBox({ applied, preview, error, loading }: { applied: string | null; preview?: CouponPreview; error: unknown; loading: boolean }) {
  const [code, setCode] = useState("");
  if (applied) {
    return (
      <Card className="flex items-center gap-3 p-4">
        <Tag className="size-5 text-primary" aria-hidden />
        <div className="flex-1">
          <p className="font-semibold">{applied}</p>
          <p className={error ? "text-sm text-danger" : "text-sm text-muted-foreground"}>
            {loading ? "Validando…" : error ? (error instanceof ApiError ? error.message : "Não foi possível validar.") : preview?.label}
          </p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Remover cupom" onClick={() => bag.setCoupon(null)}><X /></Button>
      </Card>
    );
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) bag.setCoupon(code.trim().toUpperCase());
        setCode("");
      }}
    >
      <label htmlFor="cupom" className="sr-only">Cupom de desconto</label>
      <Input id="cupom" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Cupom de desconto" autoCapitalize="characters" maxLength={40} />
      <Button type="submit" variant="secondary" disabled={!code.trim()}>Aplicar</Button>
    </form>
  );
}

export function Row({ label, value, muted, strong, accent }: { label: string; value: string; muted?: boolean; strong?: boolean; accent?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "text-lg font-bold" : ""}`}>
      <span className={muted ? "text-muted-foreground" : ""}>{label}</span>
      <span className={accent ? "font-semibold text-success" : muted ? "text-muted-foreground" : ""}>{value}</span>
    </div>
  );
}
