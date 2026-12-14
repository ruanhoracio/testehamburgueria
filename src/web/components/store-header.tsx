import { Clock, MapPin, ShoppingBag } from "lucide-react";
import { Link } from "react-router";
import { formatBRL } from "@shared/money";
import { useStore } from "@/lib/queries";
import { useBag } from "@/lib/bag";
import { waLink } from "@/lib/text";
import { WhatsAppIcon } from "./store/whatsapp-fab";
import { Badge } from "./ui/badge";
import { Skeleton } from "./ui/skeleton";

// Faíscas do hero: posições fixas (sem aleatório, para não "pular" a cada renderização)
const EMBERS = Array.from({ length: 16 }, (_, i) => ({
  left: `${(i * 37 + 7) % 100}%`,
  "--d": `${((i * 0.73) % 6).toFixed(2)}s`,
  "--t": `${5 + ((i * 1.3) % 4)}s`,
  "--dx": `${((i % 5) - 2) * 18}px`,
}));

/** Cabeçalho do cardápio: hero com a marca, chamada, status da loja e informações rápidas. */
export function StoreHeader() {
  const { data: store, isLoading, isError } = useStore();
  const { table } = useBag();

  if (isLoading) {
    return (
      <header className="mx-auto max-w-7xl space-y-4 px-4 py-6 md:px-8">
        <Skeleton className="h-14 w-32" />
        <Skeleton className="h-16 w-72" />
        <Skeleton className="h-4 w-56" />
      </header>
    );
  }
  if (isError || !store) return null;

  return (
    <header className="relative overflow-hidden border-b border-border">
      <div aria-hidden className="brand-stripes absolute inset-0 [mask-image:linear-gradient(180deg,black,transparent)]" />
      <div aria-hidden className="embers">
        {EMBERS.map((style, i) => <i key={i} style={style as React.CSSProperties} />)}
      </div>
      <img
        src="/brand/flame.svg"
        alt=""
        aria-hidden
        className="flame-breathe pointer-events-none absolute -right-14 top-6 h-60 opacity-25 md:right-[6%] md:top-4 md:h-[22rem] md:opacity-30"
      />

      <div className="relative mx-auto max-w-7xl px-4 pb-6 pt-4 md:px-8 md:pb-12 md:pt-6">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" aria-label={`${store.name} — abertura`} className="shrink-0">
            <img src={store.logoUrl ?? "/brand/logo-dark.svg"} alt={store.name} className="h-14 w-auto md:h-20" />
          </Link>
          <div className="flex flex-wrap justify-end gap-2">
            {table != null && store.orderTypes.table && <Badge variant="info">Mesa {table}</Badge>}
            {store.status.open ? (
              <Badge variant="success" className="gap-1.5"><span className="size-2 animate-pulse rounded-pill bg-success" />Aberto</Badge>
            ) : (
              <Badge variant="danger">● Fechado</Badge>
            )}
          </div>
        </div>

        <h1 className="sr-only">{store.name}</h1>
        <p className="reveal-up mt-5 max-w-3xl font-display text-[2.05rem] sm:text-5xl md:mt-10 md:text-7xl" aria-hidden>
          O verdadeiro <br />
          <span className="text-accent">sabor da brasa.</span>
        </p>
        {store.description && (
          <p className="reveal-up mt-3 max-w-md text-sm text-muted-foreground [--delay:120ms] md:mt-4 md:text-base">{store.description}</p>
        )}

        <ul className="reveal-up no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 text-sm font-medium [--delay:220ms] md:mx-0 md:flex-wrap md:px-0">
          <li className="flex shrink-0 items-center gap-1.5 rounded-pill border border-border bg-surface/70 px-3 py-2 backdrop-blur">
            <Clock className="size-4 text-accent" aria-hidden /> {store.deliveryMinutes}–{store.deliveryMinutes + 15} min
          </li>
          {store.minOrderCents > 0 && (
            <li className="flex shrink-0 items-center gap-1.5 rounded-pill border border-border bg-surface/70 px-3 py-2 backdrop-blur">
              <ShoppingBag className="size-4 text-accent" aria-hidden /> Mínimo {formatBRL(store.minOrderCents)}
            </li>
          )}
          {store.address && (
            <li className="flex shrink-0 items-center gap-1.5 rounded-pill border border-border bg-surface/70 px-3 py-2 backdrop-blur">
              <MapPin className="size-4 text-accent" aria-hidden /> {store.address}
            </li>
          )}
          <li className="shrink-0 md:hidden">
            <a
              href={waLink(store.whatsapp, "Olá! Vim pelo cardápio digital.")}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 rounded-pill bg-whatsapp px-3 py-2 font-semibold text-whatsapp-foreground"
            >
              <WhatsAppIcon className="size-4" /> WhatsApp
            </a>
          </li>
        </ul>
      </div>
    </header>
  );
}
