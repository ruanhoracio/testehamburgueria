import { Flame } from "lucide-react";
import type { MenuProduct } from "@shared/types";
import { Price } from "./price";
import { ProductImage } from "./product-image";

/** "Mais pedidos": carrossel no celular, grade no computador. */
export function Featured({ products, onOpen }: { products: MenuProduct[]; onOpen: (p: MenuProduct) => void }) {
  if (!products.length) return null;
  return (
    <section aria-labelledby="destaques" className="mx-auto max-w-7xl pt-8 md:px-8 md:pt-12">
      <div className="flex items-center gap-2 px-4 md:px-0">
        <Flame className="size-6 text-accent" aria-hidden />
        <h2 id="destaques" className="font-display text-2xl md:text-4xl">
          Mais <span className="text-accent">pedidos</span>
        </h2>
      </div>
      <div className="no-scrollbar mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 md:grid md:snap-none md:grid-cols-4 md:gap-4 md:overflow-visible md:px-0">
        {products.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onOpen(p)}
            style={{ "--delay": `${i * 80}ms` } as React.CSSProperties}
            className="reveal-up group relative w-[72vw] max-w-72 shrink-0 snap-start overflow-hidden rounded-card border border-border bg-surface text-left shadow-card transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-primary/60 hover:shadow-glow md:w-auto md:max-w-none"
          >
            <ProductImage src={p.imageUrl} className="aspect-[4/5] w-full transition-transform duration-700 group-hover:scale-110" />
            <span className="absolute left-3 top-3 rounded-pill bg-primary px-2.5 py-1 text-[0.65rem] font-extrabold uppercase tracking-widest text-primary-foreground shadow-glow">
              Top {i + 1}
            </span>
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent p-4 pt-20">
              <h3 className="text-lg font-extrabold uppercase leading-tight text-white [font-stretch:115%] md:text-xl">{p.name}</h3>
              <div className="mt-1 flex items-center justify-between gap-2">
                <Price price={p.priceCents} promo={p.promoPriceCents} className="text-lg text-white" />
                <span className="rounded-pill border border-white/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white transition-colors group-hover:border-primary group-hover:bg-primary">
                  Pedir
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
