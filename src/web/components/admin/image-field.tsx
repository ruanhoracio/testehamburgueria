import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { uploadImage } from "@/lib/image";
import { Button } from "@/components/ui/button";
import { ProductImage } from "@/components/store/product-image";

export function ImageField({ url, onChange, label = "Foto", maxSide }: { url: string | null; onChange: (v: { key: string; url: string } | null) => void; label?: string; maxSide?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex items-center gap-4">
      <ProductImage src={url} className="size-24 shrink-0 rounded-input" />
      <div className="flex flex-col gap-2">
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label={label}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            try {
              onChange(await uploadImage(f, maxSide));
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Falha no upload.");
            } finally {
              setBusy(false);
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <ImagePlus />} {url ? "Trocar foto" : "Enviar foto"}
        </Button>
        {url && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} disabled={busy}>
            <Trash2 /> Remover
          </Button>
        )}
        <p className="text-xs text-muted-foreground">A imagem é redimensionada e comprimida automaticamente.</p>
      </div>
    </div>
  );
}
