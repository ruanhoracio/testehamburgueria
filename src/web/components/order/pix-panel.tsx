import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Check, Clock } from "lucide-react";
import { toast } from "sonner";
import { formatBRL } from "@shared/money";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function useCountdown(until: number | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!until) return null;
  const left = Math.max(0, until - now);
  return { left, label: `${String(Math.floor(left / 60000)).padStart(2, "0")}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}` };
}

export function PixPanel({
  code,
  base64,
  expiresAt,
  totalCents,
  onSimulate,
}: {
  code: string | null;
  base64: string | null;
  expiresAt: number | null;
  totalCents: number;
  onSimulate?: (outcome: "paid" | "expired") => void;
}) {
  const [qr, setQr] = useState<string | null>(base64 ? `data:image/png;base64,${base64}` : null);
  const [copied, setCopied] = useState(false);
  const cd = useCountdown(expiresAt);

  // Sem imagem do gateway (ex.: sandbox): gera o QR a partir do copia-e-cola
  useEffect(() => {
    if (base64 || !code) return;
    QRCode.toDataURL(code, { margin: 1, width: 480, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr(null));
  }, [code, base64]);

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success("Código Pix copiado");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Não foi possível copiar. Selecione o código e copie manualmente.");
    }
  }

  const expired = cd != null && cd.left === 0;

  return (
    <Card className="space-y-4 p-5 text-center">
      <div>
        <h2 className="text-xl font-bold">Pague com Pix</h2>
        <p className="text-muted-foreground">Total: <strong className="text-foreground">{formatBRL(totalCents)}</strong></p>
      </div>
      {cd && (
        <p className={`inline-flex items-center gap-2 rounded-pill px-3 py-1 text-sm font-semibold ${cd.left < 120_000 ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning"}`} role="timer" aria-live="off">
          <Clock className="size-4" aria-hidden /> {expired ? "Expirado" : `Expira em ${cd.label}`}
        </p>
      )}
      <div className="mx-auto w-full max-w-64">
        {qr ? <img src={qr} alt="QR Code do Pix" className="aspect-square w-full rounded-input border bg-white p-2" /> : <Skeleton className="aspect-square w-full" />}
      </div>
      <ol className="mx-auto max-w-sm space-y-1 text-left text-sm text-muted-foreground">
        <li>1. Abra o app do seu banco e escolha <strong>Pix</strong>.</li>
        <li>2. Escaneie o QR Code ou use o <strong>copia e cola</strong>.</li>
        <li>3. Confirme. Esta tela atualiza sozinha quando o pagamento cair.</li>
      </ol>
      {code && (
        <div className="space-y-2">
          <label htmlFor="pix-code" className="sr-only">Código Pix copia e cola</label>
          <textarea id="pix-code" readOnly value={code} rows={3} onFocus={(e) => e.currentTarget.select()} className="w-full resize-none rounded-input border bg-muted p-3 font-mono text-xs break-all" />
          <Button className="w-full" onClick={copy} disabled={expired}>
            {copied ? <Check /> : <Copy />} {copied ? "Copiado!" : "Copiar código Pix"}
          </Button>
        </div>
      )}
      <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <span className="size-2 animate-pulse rounded-pill bg-primary" aria-hidden /> Aguardando pagamento…
      </p>
      {onSimulate && (
        <div className="rounded-input border border-dashed p-3 text-sm">
          <p className="mb-2 text-muted-foreground">Modo de teste (sem gateway configurado)</p>
          <div className="flex gap-2">
            <Button size="sm" variant="success" className="flex-1" onClick={() => onSimulate("paid")}>Simular pagamento</Button>
            <Button size="sm" variant="outline" className="flex-1" onClick={() => onSimulate("expired")}>Simular expiração</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
