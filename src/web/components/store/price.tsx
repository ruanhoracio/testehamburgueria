import { formatBRL } from "@shared/money";
import { cn } from "@/lib/utils";

export function Price({ price, promo, className }: { price: number; promo: number | null; className?: string }) {
  if (promo != null && promo < price) {
    return (
      <span className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}>
        <span className="font-heading font-extrabold text-accent [font-stretch:110%]">{formatBRL(promo)}</span>
        <s className="text-sm text-muted-foreground" aria-label={`de ${formatBRL(price)}`}>{formatBRL(price)}</s>
      </span>
    );
  }
  return <span className={cn("font-heading font-extrabold [font-stretch:110%]", className)}>{formatBRL(price)}</span>;
}
