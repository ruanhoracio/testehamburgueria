import { Plus } from "lucide-react";
import type { MenuProduct } from "@shared/types";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Price } from "./price";
import { ProductImage } from "./product-image";

export function ProductCard({ product, onOpen }: { product: MenuProduct; onOpen: (p: MenuProduct) => void }) {
  const soldOut = !product.available;
  return (
    <button
      type="button"
      onClick={() => onOpen(product)}
      className={cn(
        "reveal-on-scroll group relative flex w-full gap-3 overflow-hidden rounded-card border border-border bg-gradient-to-br from-surface to-surface/60 p-3 text-left shadow-card backdrop-blur transition-[transform,border-color,box-shadow] duration-300 hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-glow active:scale-[0.99] md:p-4",
        soldOut && "opacity-60",
      )}
      aria-label={`${product.name}${soldOut ? " — esgotado" : ""}`}
    >
      <div className="flex min-w-0 flex-1 flex-col py-0.5">
        <h3 className="text-base font-extrabold uppercase leading-tight [font-stretch:115%] md:text-lg">{product.name}</h3>
        <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">{product.description}</p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
          <Price price={product.priceCents} promo={product.promoPriceCents} className="text-lg" />
          {soldOut && <Badge variant="neutral">Esgotado</Badge>}
          {!soldOut && product.promoPriceCents != null && <Badge variant="solid">Promoção</Badge>}
        </div>
      </div>
      <div className="relative shrink-0">
        <ProductImage src={product.imageUrl} muted={soldOut} className="size-28 overflow-hidden rounded-input sm:size-32 [&_img]:transition-transform [&_img]:duration-500 group-hover:[&_img]:scale-110" />
        {!soldOut && (
          <span aria-hidden className="absolute -bottom-1.5 -right-1.5 flex size-9 items-center justify-center rounded-pill bg-primary text-primary-foreground shadow-glow ring-4 ring-surface transition-transform group-hover:scale-110">
            <Plus className="size-5" strokeWidth={3} />
          </span>
        )}
      </div>
    </button>
  );
}
