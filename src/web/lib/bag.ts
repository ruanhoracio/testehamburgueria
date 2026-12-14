/**
 * Sacola do cliente, persistida no localStorage e sincronizada entre abas.
 * Guarda só ids + seleção; preço e disponibilidade são sempre recalculados a partir do cardápio atual
 * (resolveBag) — e de novo no servidor na hora de criar o pedido.
 */
import { useSyncExternalStore } from "react";
import type { PublicMenu, MenuProduct } from "@shared/types";
import { optionsSnapshot, unitPrice, validateSelections, type OptionSnapshot, type Selections } from "@shared/pricing";

export type BagItem = {
  key: string;
  productId: string;
  quantity: number;
  note: string;
  selections: Selections;
};

export type BagState = { items: BagItem[]; coupon: string | null; table: number | null };

const KEY = "bh:bag:v1";
const EMPTY: BagState = { items: [], coupon: null, table: null };

function load(): BagState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<BagState>;
    return { items: Array.isArray(parsed.items) ? parsed.items : [], coupon: parsed.coupon ?? null, table: parsed.table ?? null };
  } catch {
    return EMPTY;
  }
}

let state: BagState = typeof window === "undefined" ? EMPTY : load();
const listeners = new Set<() => void>();

function set(next: BagState) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* modo privado / cota */ }
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      state = load();
      listeners.forEach((l) => l());
    }
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useBag = () => useSyncExternalStore(subscribe, () => state, () => EMPTY);

/** Mesma combinação de produto + opções + observação vira uma linha só (soma a quantidade). */
const signature = (i: Pick<BagItem, "productId" | "note" | "selections">) =>
  JSON.stringify([i.productId, i.note.trim(), Object.entries(i.selections).filter(([, v]) => v.length).map(([k, v]) => [k, [...v].sort()]).sort()]);

export const bag = {
  add(item: Omit<BagItem, "key">) {
    const sig = signature(item);
    const existing = state.items.find((i) => signature(i) === sig);
    if (existing) {
      set({ ...state, items: state.items.map((i) => (i === existing ? { ...i, quantity: Math.min(99, i.quantity + item.quantity) } : i)) });
    } else {
      set({ ...state, items: [...state.items, { ...item, note: item.note.trim(), key: crypto.randomUUID() }] });
    }
  },
  setQuantity(key: string, quantity: number) {
    if (quantity <= 0) return bag.remove(key);
    set({ ...state, items: state.items.map((i) => (i.key === key ? { ...i, quantity: Math.min(99, quantity) } : i)) });
  },
  remove(key: string) {
    set({ ...state, items: state.items.filter((i) => i.key !== key) });
  },
  clear() {
    set({ ...state, items: [], coupon: null });
  },
  setCoupon(code: string | null) {
    set({ ...state, coupon: code });
  },
  setTable(table: number | null) {
    set({ ...state, table });
  },
};

export type ResolvedLine = {
  item: BagItem;
  product: MenuProduct | null;
  name: string;
  imageUrl: string | null;
  unitPriceCents: number;
  totalCents: number;
  options: OptionSnapshot[];
  /** Problema que impede finalizar (produto esgotado/removido, opção indisponível…) */
  issue: string | null;
};

/** Cruza a sacola com o cardápio atual: preço vigente, disponibilidade e validade das opções. */
export function resolveBag(items: BagItem[], menu: PublicMenu | undefined) {
  const products = new Map(menu?.categories.flatMap((c) => c.products.map((p) => [p.id, p] as const)) ?? []);
  const lines: ResolvedLine[] = items.map((item) => {
    const product = products.get(item.productId) ?? null;
    if (!product) {
      return { item, product, name: "Produto indisponível", imageUrl: null, unitPriceCents: 0, totalCents: 0, options: [], issue: "Este produto saiu do cardápio. Remova-o para continuar." };
    }
    const errors = validateSelections(product, item.selections);
    const unit = unitPrice(product, item.selections);
    const issue = !product.available
      ? "Produto esgotado. Remova-o para continuar."
      : Object.keys(errors).length
        ? "As opções deste item mudaram. Remova e adicione de novo."
        : null;
    return {
      item,
      product,
      name: product.name,
      imageUrl: product.imageUrl,
      unitPriceCents: unit,
      totalCents: unit * item.quantity,
      options: optionsSnapshot(product, item.selections),
      issue,
    };
  });
  const subtotalCents = lines.reduce((a, l) => a + (l.issue ? 0 : l.totalCents), 0);
  const count = items.reduce((a, i) => a + i.quantity, 0);
  return { lines, subtotalCents, count, hasIssues: lines.some((l) => l.issue) };
}
