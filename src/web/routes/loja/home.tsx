import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { Search, X, Receipt, Store } from "lucide-react";
import type { MenuProduct } from "@shared/types";
import { useMenu, useStore } from "@/lib/queries";
import { resolveBag, useBag } from "@/lib/bag";
import { normalize, plural } from "@/lib/text";
import { cn } from "@/lib/utils";
import { getRecentOrders } from "@/lib/recent-orders";
import { InstallCard } from "@/components/store/install-card";
import { StoreHeader } from "@/components/store-header";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { CategoryBar, activeCategory } from "@/components/store/category-bar";
import { Featured } from "@/components/store/featured";
import { ProductCard } from "@/components/store/product-card";
import { ProductSheet } from "@/components/store/product-sheet";
import { BagBar } from "@/components/store/bag-bar";
import { WhatsAppFab } from "@/components/store/whatsapp-fab";

const BAR_OFFSET = 64; // altura da barra de categorias fixa

export function HomePage() {
  const menu = useMenu();
  const store = useStore();
  const bagState = useBag();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const scrollingTo = useRef<string | null>(null);

  const categories = menu.data?.categories ?? [];
  const allProducts = useMemo(() => categories.flatMap((c) => c.products), [categories]);
  const featured = useMemo(() => allProducts.filter((p) => p.featured && p.available), [allProducts]);
  const resolved = resolveBag(bagState.items, menu.data);
  const recent = useMemo(() => getRecentOrders().filter((o) => Date.now() - o.createdAt < 12 * 3600_000)[0], []);

  // Sheet do produto controlado pela URL (?produto=id): o botão "voltar" do celular fecha o sheet.
  const productId = params.get("produto");
  const openProduct = allProducts.find((p) => p.id === productId) ?? null;
  const open = (p: MenuProduct) =>
    setParams((prev) => { const n = new URLSearchParams(prev); n.set("produto", p.id); return n; }, { state: { sheet: true } });
  const close = () => {
    if ((location.state as { sheet?: boolean } | null)?.sheet) navigate(-1);
    else setParams((prev) => { const n = new URLSearchParams(prev); n.delete("produto"); return n; }, { replace: true });
  };

  // Scroll-spy
  const ids = useMemo(() => categories.map((c) => c.id), [categories]);
  const onScroll = useCallback(() => {
    if (scrollingTo.current) return;
    setActive(activeCategory(ids, BAR_OFFSET));
  }, [ids]);
  useEffect(() => {
    let raf = 0;
    const handler = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(onScroll); };
    const end = () => { scrollingTo.current = null; onScroll(); };
    window.addEventListener("scroll", handler, { passive: true });
    window.addEventListener("scrollend", end);
    onScroll();
    return () => { window.removeEventListener("scroll", handler); window.removeEventListener("scrollend", end); cancelAnimationFrame(raf); };
  }, [onScroll]);

  const goTo = (id: string) => {
    setQuery("");
    setActive(id);
    scrollingTo.current = id;
    document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => { scrollingTo.current = null; }, 900); // fallback sem evento scrollend
  };

  const q = normalize(query);
  const results = q ? allProducts.filter((p) => normalize(`${p.name} ${p.description}`).includes(q)) : [];

  if (menu.isLoading) return <HomeSkeleton />;
  if (menu.isError) return <><StoreHeader /><ErrorState onRetry={() => menu.refetch()} /></>;

  const s = store.data;
  const bagVisible = resolved.count > 0;

  return (
    <>
      <StoreHeader />

      <div className="mx-auto max-w-7xl px-4 md:px-8">
        {s && !s.status.open && (
          <div role="status" className="reveal-up mt-4 flex gap-3 rounded-card border border-warning/30 bg-warning-soft p-4 text-sm text-warning">
            <Store className="size-5 shrink-0" aria-hidden />
            <p>
              <strong>Estamos fechados agora.</strong> {s.status.nextOpening ? `${s.status.nextOpening}. ` : ""}
              Você pode montar seu pedido e finalizar quando abrirmos.
            </p>
          </div>
        )}

        <InstallCard />
        {recent && (
          <Link to={`/pedido/${recent.code}`} className="mt-3 flex min-h-12 items-center gap-3 rounded-card border border-info/30 bg-info-soft px-4 text-sm font-medium text-info">
            <Receipt className="size-5" aria-hidden /> Acompanhar pedido #{recent.shortCode}
          </Link>
        )}

        <div className="pt-4 md:max-w-xl">
          <label htmlFor="busca" className="sr-only">Buscar no cardápio</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 z-10 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              id="busca"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar: smash, bacon, batata…"
              className="h-13 w-full rounded-pill border border-border bg-surface/80 pl-12 pr-12 text-base shadow-card backdrop-blur transition-colors placeholder:text-muted-foreground focus:border-primary"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Limpar busca" className="absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-pill hover:bg-muted">
                <X className="size-5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {q ? (
        <main className={cn("mx-auto max-w-7xl px-4 pt-4 md:px-8", bagVisible ? "pb-40" : "pb-28")} aria-live="polite">
          <p className="mb-3 text-sm text-muted-foreground">{results.length} resultado(s) para “{query}”</p>
          {results.length === 0 ? (
            <EmptyState title="Nada encontrado" description="Tente outro nome ou navegue pelas categorias." icon={<Search />} />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {results.map((p) => <ProductCard key={p.id} product={p} onOpen={open} />)}
            </div>
          )}
        </main>
      ) : categories.length === 0 ? (
        <EmptyState title="Cardápio vazio" description="Nenhum produto disponível no momento." />
      ) : (
        <>
          <Featured products={featured} onOpen={open} />
          <div className="mt-6">
            <CategoryBar categories={categories} active={active} onSelect={goTo} />
          </div>
          <main className={cn("mx-auto max-w-7xl px-4 md:px-8", bagVisible ? "pb-40" : "pb-28")}>
            {categories.map((cat, ci) => (
              <section key={cat.id} id={`cat-${cat.id}`} aria-labelledby={`h-${cat.id}`} style={{ scrollMarginTop: BAR_OFFSET }} className="pt-8 md:pt-12">
                <div className="mb-4 flex items-end gap-3 md:mb-6">
                  <span aria-hidden className="font-display text-4xl text-primary/40 md:text-6xl">{String(ci + 1).padStart(2, "0")}</span>
                  <h2 id={`h-${cat.id}`} className="font-display text-2xl md:text-4xl">{cat.name}</h2>
                  <span aria-hidden className="mb-2 h-px flex-1 bg-gradient-to-r from-primary/60 to-transparent" />
                  <span className="mb-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{plural(cat.products.length, "item", "itens")}</span>
                </div>
                <div className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
                  {cat.products.map((p) => <ProductCard key={p.id} product={p} onOpen={open} />)}
                </div>
              </section>
            ))}
          </main>
        </>
      )}

      {s && <WhatsAppFab phone={s.whatsapp} raised={bagVisible} />}
      <BagBar count={resolved.count} totalCents={resolved.subtotalCents} />
      <ProductSheet product={openProduct} onClose={close} />
    </>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="Carregando cardápio" className="mx-auto max-w-7xl px-4 md:px-8">
      <div className="space-y-4 py-6"><Skeleton className="h-14 w-32" /><Skeleton className="h-16 w-72" /><Skeleton className="h-4 w-56" /></div>
      <Skeleton className="h-12 w-full rounded-pill md:max-w-xl" />
      <div className="mt-8 flex gap-3 overflow-hidden md:grid md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[4/5] w-[72vw] max-w-72 shrink-0 rounded-card md:w-auto md:max-w-none" />)}</div>
      <div className="flex gap-2 py-6">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-24 rounded-pill" />)}</div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-36 w-full rounded-card" />)}</div>
    </div>
  );
}
