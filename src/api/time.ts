/** Meia-noite em São Paulo (UTC-3, sem horário de verão desde 2019) de `daysAgo` dias atrás, em epoch ms. */
export function spDayStart(daysAgo = 0, now = Date.now()): number {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(now).split("-").map(Number);
  return Date.UTC(y, m - 1, d - daysAgo, 3, 0);
}
