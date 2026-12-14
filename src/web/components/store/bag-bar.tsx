import { Link } from "react-router";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { formatBRL } from "@shared/money";
import { plural } from "@/lib/text";

/** Barra fixa inferior: "Ver sacola • 3 itens • R$ 89,70". Dá um "pulo" sempre que entra um item. */
export function BagBar({ count, totalCents }: { count: number; totalCents: number }) {
  if (count === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-background via-background/80 to-transparent pb-[env(safe-area-inset-bottom)] pt-6">
      <div className="mx-auto max-w-xl px-3 pb-3">
        <Link
          key={count}
          to="/sacola"
          className="bag-bump shine pointer-events-auto relative flex h-16 items-center gap-3 overflow-hidden rounded-pill bg-primary pl-2 pr-5 text-primary-foreground shadow-glow hover:bg-primary-hover"
        >
          <span className="relative flex size-12 items-center justify-center rounded-pill bg-black/25">
            <ShoppingBag className="size-5" aria-hidden />
            <span className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-pill bg-white px-1 text-xs font-extrabold text-primary">{count}</span>
          </span>
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="font-heading text-base font-extrabold uppercase [font-stretch:115%]">Ver sacola</span>
            <span className="text-xs font-medium opacity-90">{plural(count, "item", "itens")}</span>
          </span>
          <span className="font-heading text-lg font-extrabold [font-stretch:110%]">{formatBRL(totalCents)}</span>
          <ArrowRight className="size-5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
