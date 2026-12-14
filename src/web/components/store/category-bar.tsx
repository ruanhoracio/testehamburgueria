import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** Barra de categorias fixa no topo com rolagem horizontal; a categoria ativa acompanha a rolagem (scroll-spy). */
export function CategoryBar({
  categories,
  active,
  onSelect,
}: {
  categories: { id: string; name: string }[];
  active: string | null;
  onSelect: (id: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-cat="${active}"]`);
    const box = scroller.current;
    if (!el || !box) return;
    box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  return (
    <nav aria-label="Categorias" className="sticky top-0 z-30 border-y border-border bg-background/85 backdrop-blur-md">
      <div
        ref={scroller}
        className="no-scrollbar mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 py-2.5 [mask-image:linear-gradient(90deg,transparent,black_16px,black_calc(100%-24px),transparent)] md:px-8 md:[mask-image:none]"
      >
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            data-cat={c.id}
            onClick={() => onSelect(c.id)}
            aria-current={active === c.id ? "true" : undefined}
            className={cn(
              "h-11 shrink-0 rounded-pill px-5 font-heading text-sm font-bold uppercase tracking-wide [font-stretch:115%] transition-[background-color,color,box-shadow,transform] active:scale-95",
              active === c.id ? "bg-primary text-primary-foreground shadow-glow" : "border border-border bg-surface/80 text-muted-foreground hover:border-primary/50 hover:text-foreground",
            )}
          >
            {c.name}
          </button>
        ))}
      </div>
    </nav>
  );
}

/** Categoria visível com base na rolagem (robusto para seções de tamanhos variados). */
export function activeCategory(ids: string[], offset: number): string | null {
  let current: string | null = ids[0] ?? null;
  for (const id of ids) {
    const el = document.getElementById(`cat-${id}`);
    if (el && el.getBoundingClientRect().top - offset <= 8) current = id;
  }
  // No fim da página, ativa a última categoria
  if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = ids[ids.length - 1] ?? current;
  return current;
}
