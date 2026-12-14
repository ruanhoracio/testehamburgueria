import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import type { MenuOptionGroup, MenuProduct } from "@shared/types";
import { formatBRL } from "@shared/money";
import { groupHint, groupMin, unitPrice, validateSelections, type Selections } from "@shared/pricing";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { QuantityStepper } from "@/components/ui/quantity";
import { Textarea } from "@/components/ui/textarea";
import { bag } from "@/lib/bag";
import { cn } from "@/lib/utils";
import { Price } from "./price";
import { ProductImage } from "./product-image";

const NOTE_MAX = 140;

export function ProductSheet({ product, onClose }: { product: MenuProduct | null; onClose: () => void }) {
  return (
    <Sheet open={!!product} onOpenChange={(o) => !o && onClose()} title={product?.name ?? "Produto"} hideTitle>
      {product && <ProductForm key={product.id} product={product} onDone={onClose} />}
    </Sheet>
  );
}

function ProductForm({ product, onDone }: { product: MenuProduct; onDone: () => void }) {
  const [sel, setSel] = useState<Selections>({});
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const groupRefs = useRef<Record<string, HTMLFieldSetElement | null>>({});

  const errors = useMemo(() => validateSelections(product, sel), [product, sel]);
  const unit = unitPrice(product, sel);
  const total = unit * qty;
  const soldOut = !product.available;

  useEffect(() => setShowErrors(false), [product.id]);

  function toggle(g: MenuOptionGroup, itemId: string) {
    setSel((prev) => {
      const cur = prev[g.id] ?? [];
      if (g.max === 1) return { ...prev, [g.id]: cur[0] === itemId && !g.required ? [] : [itemId] };
      if (cur.includes(itemId)) return { ...prev, [g.id]: cur.filter((i) => i !== itemId) };
      if (cur.length >= g.max) return prev;
      return { ...prev, [g.id]: [...cur, itemId] };
    });
  }

  function add() {
    if (Object.keys(errors).length) {
      setShowErrors(true);
      const first = product.groups.find((g) => errors[g.id]);
      if (first) groupRefs.current[first.id]?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    bag.add({ productId: product.id, quantity: qty, note: note.slice(0, NOTE_MAX), selections: sel });
    toast.success(`${qty}x ${product.name} na sacola`);
    onDone();
  }

  return (
    <div className="flex min-h-full flex-col">
      <ProductImage src={product.imageUrl} muted={soldOut} className="aspect-[4/3] w-full sm:aspect-[16/9]" />
      <div className="space-y-2 px-5 pt-4">
        <h2 className="font-display text-[1.75rem]">{product.name}</h2>
        {product.description && <p className="text-muted-foreground">{product.description}</p>}
        <div className="flex items-center gap-2">
          <Price price={product.priceCents} promo={product.promoPriceCents} className="text-lg" />
          {soldOut && <Badge>Esgotado</Badge>}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {product.groups.map((g) => {
          const chosen = sel[g.id] ?? [];
          const err = showErrors ? errors[g.id] : undefined;
          const single = g.max === 1;
          return (
            <fieldset
              key={g.id}
              ref={(el) => { groupRefs.current[g.id] = el; }}
              className={cn("border-y bg-muted/60", err && "bg-danger-soft")}
              aria-describedby={`hint-${g.id}`}
            >
              <legend className="sr-only">{g.name}</legend>
              <div className="flex items-start justify-between gap-3 px-5 py-3">
                <div>
                  <p className="font-semibold" aria-hidden>{g.name}</p>
                  <p id={`hint-${g.id}`} className={cn("text-sm", err ? "font-medium text-danger" : "text-muted-foreground")}>
                    {err ?? groupHint(g)}
                    {!single && chosen.length > 0 && ` · ${chosen.length}/${g.max}`}
                  </p>
                </div>
                {groupMin(g) > 0 ? (
                  <Badge variant={chosen.length >= groupMin(g) ? "success" : "solid"}>
                    {chosen.length >= groupMin(g) ? <><Check className="size-3" /> Ok</> : "Obrigatório"}
                  </Badge>
                ) : (
                  <Badge>Opcional</Badge>
                )}
              </div>
              <ul className="divide-y bg-surface">
                {g.items.map((it) => {
                  const checked = chosen.includes(it.id);
                  const blocked = !it.available || (!single && !checked && chosen.length >= g.max);
                  return (
                    <li key={it.id}>
                      <label className={cn("flex min-h-14 cursor-pointer items-center gap-3 px-5 py-2", blocked && !checked && "cursor-not-allowed opacity-50")}>
                        <span className="flex-1">
                          <span className="block">{it.name}</span>
                          {!it.available && <span className="text-sm text-muted-foreground">Indisponível</span>}
                        </span>
                        {it.priceCents > 0 && <span className="text-sm text-muted-foreground">+ {formatBRL(it.priceCents)}</span>}
                        <input
                          type={single ? "radio" : "checkbox"}
                          name={g.id}
                          checked={checked}
                          disabled={blocked && !checked}
                          onChange={() => toggle(g, it.id)}
                          onClick={(e) => {
                            // Permite desmarcar rádio de grupo opcional
                            if (single && checked && !g.required) { e.preventDefault(); toggle(g, it.id); }
                          }}
                          className="size-6 shrink-0 accent-[var(--color-primary)]"
                        />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })}
      </div>

      <div className="space-y-2 px-5 py-4">
        <label htmlFor="obs" className="font-semibold">Alguma observação?</label>
        <Textarea
          id="obs"
          value={note}
          maxLength={NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex.: sem cebola, por favor"
          rows={2}
        />
        <p className="text-right text-xs text-muted-foreground">{note.length}/{NOTE_MAX}</p>
      </div>

      <div className="sticky bottom-0 mt-auto flex items-center gap-3 border-t bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <QuantityStepper value={qty} onChange={setQty} />
        <Button className="flex-1" size="lg" onClick={add} disabled={soldOut}>
          {soldOut ? "Esgotado" : <>Adicionar • {formatBRL(total)}</>}
        </Button>
      </div>
    </div>
  );
}
