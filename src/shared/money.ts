/** Valores monetários trafegam e são armazenados em centavos (inteiros). Formatação só na interface. */
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function formatBRL(cents: number): string {
  // Intl usa espaço não separável entre "R$" e o número; normalizamos para espaço comum.
  return brl.format(cents / 100).replace(/ /g, " ");
}

/** "29,90" | "29.90" | "R$ 29,90" → 2990. Retorna null se inválido. */
export function parseBRL(input: string): number | null {
  const clean = input.replace(/[^\d,.-]/g, "").trim();
  if (!clean) return null;
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
