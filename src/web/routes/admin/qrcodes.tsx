import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Download, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAdminSettings } from "@/lib/admin";
import { waLink } from "@/lib/text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";

const CTA = "Aponte a câmera e faça seu pedido";

type QrItem = { title: string; subtitle: string; url: string; file: string };

/** Lê um token de cor do tema (para o PDF/PNG seguirem a identidade visual). */
function themeColor(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
}

const hexToRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
};

/** Desenha o cartão (QR + textos) num canvas para baixar em PNG. */
async function renderCard(item: QrItem, storeName: string): Promise<HTMLCanvasElement> {
  const W = 1200, H = 1600;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const primary = themeColor("--color-primary", "#c2410c");
  const ink = themeColor("--color-foreground", "#1c1917");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, W, 220);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 84px 'Bricolage Grotesque Variable', system-ui, sans-serif";
  ctx.fillText(storeName, W / 2, 140, W - 120);
  const qr = document.createElement("canvas");
  await QRCode.toCanvas(qr, item.url, { width: 900, margin: 2, errorCorrectionLevel: "M", color: { dark: ink, light: "#ffffff" } });
  ctx.drawImage(qr, (W - 900) / 2, 300);
  ctx.fillStyle = ink;
  ctx.font = "700 72px 'Bricolage Grotesque Variable', system-ui, sans-serif";
  ctx.fillText(item.title, W / 2, 1310, W - 120);
  ctx.font = "500 52px 'Inter Variable', system-ui, sans-serif";
  ctx.fillText(CTA, W / 2, 1410, W - 120);
  ctx.fillStyle = "#57534e";
  ctx.font = "400 34px 'Inter Variable', system-ui, sans-serif";
  ctx.fillText(item.subtitle, W / 2, 1490, W - 120);
  return canvas;
}

async function downloadPng(item: QrItem, storeName: string) {
  const canvas = await renderCard(item, storeName);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `${item.file}.png`;
  a.click();
}

/** PDF A4 com 1 cartão por página (fácil de recortar/plastificar). */
async function downloadPdf(items: QrItem[], storeName: string, filename: string) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const p = hexToRgb(themeColor("--color-primary", "#c2410c"));
  const primary = rgb(p.r, p.g, p.b);
  const ink = rgb(0.11, 0.1, 0.09);
  // Fontes padrão do PDF usam WinAnsi: acentos do português funcionam.
  for (const item of items) {
    const page = pdf.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();
    const center = (text: string, font: typeof bold, size: number, y: number, color = ink) => {
      const w = font.widthOfTextAtSize(text, size);
      page.drawText(text, { x: (width - w) / 2, y, size, font, color });
    };
    page.drawRectangle({ x: 0, y: height - 120, width, height: 120, color: primary });
    center(storeName, bold, 34, height - 78, rgb(1, 1, 1));
    const png = await QRCode.toDataURL(item.url, { width: 900, margin: 2, errorCorrectionLevel: "M" });
    const img = await pdf.embedPng(png);
    const size = 400;
    page.drawImage(img, { x: (width - size) / 2, y: height - 170 - size, width: size, height: size });
    center(item.title, bold, 36, height - 640);
    center(CTA, regular, 22, height - 685);
    center(item.subtitle, regular, 12, height - 720, rgb(0.34, 0.33, 0.31));
  }
  const bytes = await pdf.save();
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function QrPreview({ item }: { item: QrItem }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(item.url, { width: 320, margin: 1 }).then((s) => alive && setSrc(s));
    return () => { alive = false; };
  }, [item.url]);
  return src ? <img src={src} alt={`QR code: ${item.title}`} className="size-40 rounded-input border bg-white p-1" /> : <Skeleton className="size-40" />;
}

export function AdminQrCodes() {
  const settings = useAdminSettings();
  const [tab, setTab] = useState<"menu" | "tables" | "whatsapp">("menu");
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(0);
  const origin = window.location.origin;

  useEffect(() => { if (settings.data && !to) setTo(settings.data.tableCount || 1); }, [settings.data, to]);

  const s = settings.data;
  const items = useMemo<QrItem[]>(() => {
    if (!s) return [];
    if (tab === "menu") return [{ title: "Nosso cardápio", subtitle: origin.replace(/^https?:\/\//, ""), url: `${origin}/`, file: "qr-cardapio" }];
    if (tab === "whatsapp") return [{ title: "Fale no WhatsApp", subtitle: "Pedidos e dúvidas", url: waLink(s.whatsapp, "Olá! Gostaria de fazer um pedido."), file: "qr-whatsapp" }];
    const list: QrItem[] = [];
    for (let n = Math.max(1, from); n <= Math.min(to, 500); n++) list.push({ title: `Mesa ${n}`, subtitle: "Peça direto pelo celular", url: `${origin}/cardapio?mesa=${n}`, file: `qr-mesa-${n}` });
    return list;
  }, [s, tab, from, to, origin]);

  if (settings.isLoading) return <main className="p-6"><Skeleton className="h-80 w-full rounded-card" /></main>;
  if (settings.isError || !s) return <ErrorState onRetry={() => settings.refetch()} />;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch { toast.error("Não foi possível gerar o arquivo."); } finally { setBusy(false); }
  };

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-3 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">QR codes</h1>
        <div className="ml-auto"><Tabs label="Tipo de QR code" value={tab} onChange={setTab} items={[["menu", "Cardápio"], ["tables", "Mesas"], ["whatsapp", "WhatsApp"]]} /></div>
      </div>
      <p className="text-sm text-muted-foreground">
        {tab === "menu" && "Leva direto ao cardápio digital. Use em vitrine, panfletos e redes sociais."}
        {tab === "tables" && "Cada mesa tem seu QR: o pedido já chega com o número da mesa preenchido."}
        {tab === "whatsapp" && "Abre uma conversa com o WhatsApp da loja."}
      </p>

      {tab === "tables" && (
        <Card className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1"><Label htmlFor="qr-from">Da mesa</Label><Input id="qr-from" type="number" min={1} value={from} onChange={(e) => setFrom(Number(e.target.value) || 1)} className="w-28" /></div>
          <div className="space-y-1"><Label htmlFor="qr-to">Até a mesa</Label><Input id="qr-to" type="number" min={1} value={to} onChange={(e) => setTo(Number(e.target.value) || 1)} className="w-28" /></div>
          <p className="pb-3 text-sm text-muted-foreground">{items.length} QR code(s)</p>
          <Button className="ml-auto" disabled={busy || !items.length} onClick={() => run(() => downloadPdf(items, s.name, "qr-mesas"))}>
            {busy ? <Loader2 className="animate-spin" /> : <FileText />} Baixar PDF de todas
          </Button>
        </Card>
      )}

      {items.length === 0 ? (
        <p className="text-muted-foreground">Ajuste o intervalo de mesas.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.slice(0, tab === "tables" ? 60 : 1).map((it) => (
            <Card key={it.url} className="flex flex-col items-center gap-3 p-5 text-center">
              <QrPreview item={it} />
              <div>
                <p className="font-bold">{it.title}</p>
                <p className="text-sm text-muted-foreground">{CTA}</p>
                <p className="mt-1 break-all text-xs text-muted-foreground">{it.url.length > 60 ? `${it.url.slice(0, 60)}…` : it.url}</p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => downloadPng(it, s.name))}><Download /> PNG</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => downloadPdf([it], s.name, it.file))}><FileText /> PDF</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      {tab === "tables" && items.length > 60 && <p className="text-sm text-muted-foreground">Mostrando 60 de {items.length}. O PDF inclui todas.</p>}
    </main>
  );
}
