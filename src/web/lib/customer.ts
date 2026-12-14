/** Dados do cliente salvos no aparelho para a próxima compra (sem cadastro). */
const KEY = "bh:customer:v1";
export type SavedAddress = { cep: string; street: string; number: string; complement: string; neighborhood: string; reference: string; zoneId: string };
export type SavedCustomer = { name: string; whatsapp: string; address?: SavedAddress };

export function getSavedCustomer(): SavedCustomer | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as SavedCustomer | null;
  } catch {
    return null;
  }
}
export function saveCustomer(c: SavedCustomer) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ }
}
