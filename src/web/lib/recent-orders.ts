/** Pedidos feitos neste aparelho (para o atalho "Acompanhar pedido" na home). */
const KEY = "bh:orders:v1";
export type RecentOrder = { code: string; shortCode: string; createdAt: number };

export function getRecentOrders(): RecentOrder[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as RecentOrder[];
  } catch {
    return [];
  }
}

export function addRecentOrder(o: RecentOrder) {
  const list = [o, ...getRecentOrders().filter((x) => x.code !== o.code)].slice(0, 10);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* ignore */ }
}
