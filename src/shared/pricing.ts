/**
 * Regras de preço e de opções — usadas no front (preço ao vivo) e no servidor (recalcula tudo na criação do pedido).
 * O servidor NUNCA confia em preço vindo do front: ele chama estas mesmas funções com o cardápio lido do banco.
 */
import type { MenuOptionGroup, MenuProduct } from "./types";

/** Seleção do cliente: groupId → ids dos itens escolhidos. */
export type Selections = Record<string, string[]>;

/** choice = grupo de escolha única obrigatória (ponto, tamanho, sabor): exibido sem "+". */
export type OptionSnapshot = { group: string; choice?: boolean; items: { name: string; priceCents: number }[] };

export const basePrice = (p: Pick<MenuProduct, "priceCents" | "promoPriceCents">) => p.promoPriceCents ?? p.priceCents;

/** Mínimo efetivo do grupo (obrigatório implica pelo menos 1). */
export const groupMin = (g: MenuOptionGroup) => (g.required ? Math.max(1, g.min) : g.min);

/** Texto de ajuda do grupo: "Escolha 1", "Escolha até 5", "Escolha de 1 a 2". */
export function groupHint(g: MenuOptionGroup): string {
  const min = groupMin(g);
  if (min === g.max) return `Escolha ${g.max}`;
  if (min === 0) return `Escolha até ${g.max}`;
  return `Escolha de ${min} a ${g.max}`;
}

/** Valida a seleção. Retorna erros por grupo (vazio = válido). */
export function validateSelections(product: MenuProduct, sel: Selections): Record<string, string> {
  const errors: Record<string, string> = {};
  const groupIds = new Set(product.groups.map((g) => g.id));
  for (const gid of Object.keys(sel)) {
    if (!groupIds.has(gid) && sel[gid].length > 0) errors[gid] = "Opção não pertence a este produto.";
  }
  for (const g of product.groups) {
    const chosen = sel[g.id] ?? [];
    const min = groupMin(g);
    if (new Set(chosen).size !== chosen.length) errors[g.id] = "Opção repetida.";
    else if (chosen.length < min) errors[g.id] = min === 1 ? "Escolha uma opção." : `Escolha pelo menos ${min}.`;
    else if (chosen.length > g.max) errors[g.id] = `Escolha no máximo ${g.max}.`;
    else {
      for (const id of chosen) {
        const item = g.items.find((i) => i.id === id);
        if (!item) errors[g.id] = "Opção inválida.";
        else if (!item.available) errors[g.id] = `${item.name} está indisponível.`;
      }
    }
  }
  return errors;
}

/** Preço unitário = preço (promocional, se houver) + adicionais escolhidos. */
export function unitPrice(product: MenuProduct, sel: Selections): number {
  let total = basePrice(product);
  for (const g of product.groups) {
    for (const id of sel[g.id] ?? []) total += g.items.find((i) => i.id === id)?.priceCents ?? 0;
  }
  return total;
}

/** Snapshot legível das opções, na ordem dos grupos/itens do cardápio (guardado no pedido). */
export function optionsSnapshot(product: MenuProduct, sel: Selections): OptionSnapshot[] {
  const out: OptionSnapshot[] = [];
  for (const g of product.groups) {
    const chosen = new Set(sel[g.id] ?? []);
    const items = g.items.filter((i) => chosen.has(i.id)).map((i) => ({ name: i.name, priceCents: i.priceCents }));
    if (items.length) out.push({ group: g.name, choice: g.max === 1 && groupMin(g) === 1, items });
  }
  return out;
}

/** Linhas de exibição: "Ao ponto", "+ Bacon". Usado na sacola, no WhatsApp, no admin e na comanda. */
export function optionLines(snapshot: OptionSnapshot[]): string[] {
  return snapshot.flatMap((g) => g.items.map((i) => (i.priceCents > 0 && !g.choice ? `+ ${i.name}` : i.name)));
}

export type CouponLike = { type: "percent" | "fixed"; value: number };

/** Desconto do cupom sobre o subtotal (não incide sobre a taxa de entrega). */
export function couponDiscount(c: CouponLike, subtotalCents: number): number {
  const raw = c.type === "percent" ? Math.round((subtotalCents * c.value) / 100) : c.value;
  return Math.max(0, Math.min(raw, subtotalCents));
}
