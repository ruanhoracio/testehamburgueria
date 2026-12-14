import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { formatBRL } from "@shared/money";
import type { PaymentConfig } from "@shared/types";
import type { CardPaymentInput } from "@shared/schemas";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { MercadoPago?: any }
}

const SDK_URL = "https://sdk.mercadopago.com/js/v2";
let sdkPromise: Promise<void> | null = null;
function loadSdk() {
  if (window.MercadoPago) return Promise.resolve();
  sdkPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK_URL;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { sdkPromise = null; reject(new Error("sdk")); };
    document.head.appendChild(s);
  });
  return sdkPromise;
}

/**
 * Pagamento com cartão (Checkout Transparente): o formulário é o Card Payment Brick do Mercado Pago,
 * que tokeniza o cartão no navegador. Nosso servidor recebe só o token — nunca o número do cartão.
 */
export function CardPanel({ code, totalCents, onPaid }: { code: string; totalCents: number; onPaid: () => void }) {
  const config = useQuery({ queryKey: ["payment-config"], queryFn: () => api<PaymentConfig>("/public/payment-config"), staleTime: Infinity });

  return (
    <Card className="space-y-4 p-5">
      <div className="text-center">
        <h2 className="text-xl font-bold">Pague com cartão</h2>
        <p className="text-muted-foreground">Total: <strong className="text-foreground">{formatBRL(totalCents)}</strong></p>
      </div>
      {config.isLoading && <Skeleton className="h-64 w-full" />}
      {config.data?.provider === "mercadopago" && config.data.publicKey && (
        <BrickForm code={code} publicKey={config.data.publicKey} totalCents={totalCents} onPaid={onPaid} />
      )}
      {config.data?.provider === "mercadopago" && !config.data.publicKey && (
        <p className="text-sm text-danger">Pagamento com cartão indisponível (chave pública não configurada).</p>
      )}
      {config.data?.provider === "mock" && <MockCardForm code={code} onPaid={onPaid} />}
      <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="size-4" aria-hidden /> Dados do cartão protegidos pelo Mercado Pago
      </p>
    </Card>
  );
}

async function payWithToken(code: string, data: CardPaymentInput) {
  return api<{ state: string }>(`/public/orders/${code}/pay/card`, { method: "POST", json: data });
}

function BrickForm({ code, publicKey, totalCents, onPaid }: { code: string; publicKey: string; totalCents: number; onPaid: () => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let controller: any;
    let cancelled = false;
    loadSdk()
      .then(async () => {
        if (cancelled || !container.current) return;
        const mp = new window.MercadoPago(publicKey, { locale: "pt-BR" });
        controller = await mp.bricks().create("cardPayment", container.current.id, {
          initialization: { amount: totalCents / 100 },
          customization: { paymentMethods: { maxInstallments: 1 }, visual: { style: { theme: "default" } } },
          callbacks: {
            onReady: () => setStatus("ready"),
            onError: (e: unknown) => { console.error(e); },
            onSubmit: (formData: any, additionalData?: any) =>
              new Promise<void>((resolve, reject) => {
                setError(null);
                payWithToken(code, {
                  token: formData.token,
                  paymentMethodId: formData.payment_method_id,
                  paymentTypeId: additionalData?.paymentTypeId === "debit_card" ? "debit_card" : "credit_card",
                  installments: Number(formData.installments ?? 1),
                  issuerId: formData.issuer_id ?? null,
                  payer: { email: formData.payer?.email, identification: formData.payer?.identification ?? null },
                })
                  .then((r) => {
                    if (r.state === "paid") { toast.success("Pagamento aprovado!"); onPaid(); }
                    else toast.info("Pagamento em análise. Avisaremos aqui assim que for aprovado.");
                    resolve();
                  })
                  .catch((e) => {
                    setError(e instanceof ApiError ? e.message : "Não foi possível pagar. Tente novamente.");
                    reject();
                  });
              }),
          },
        });
      })
      .catch(() => setStatus("error"));
    return () => {
      cancelled = true;
      try { controller?.unmount(); } catch { /* já desmontado */ }
    };
  }, [code, publicKey, totalCents, onPaid]);

  return (
    <div>
      {status === "loading" && <Skeleton className="h-64 w-full" />}
      {status === "error" && <p className="text-sm text-danger">Não foi possível carregar o formulário de cartão. Verifique sua conexão e recarregue a página.</p>}
      <div id={`card-brick-${code}`} ref={container} />
      {error && <p role="alert" className="mt-2 rounded-input bg-danger-soft p-3 text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}

function MockCardForm({ code, onPaid }: { code: string; onPaid: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function pay(reject: boolean) {
    setBusy(true);
    setError(null);
    try {
      await payWithToken(code, { token: reject ? "mock-token-reject" : "mock-token-approve", paymentMethodId: "master", paymentTypeId: "credit_card", installments: 1, payer: { email: "teste@exemplo.com" } });
      toast.success("Pagamento aprovado (simulação)");
      onPaid();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 rounded-input border border-dashed p-4 text-sm">
      <p className="text-muted-foreground">Modo de teste: configure as credenciais do Mercado Pago para exibir o formulário real de cartão.</p>
      <Button className="w-full" onClick={() => pay(false)} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <CreditCard />} Pagar (simulação aprovada)</Button>
      <Button variant="outline" className="w-full" onClick={() => pay(true)} disabled={busy}>Simular cartão recusado</Button>
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
  );
}
