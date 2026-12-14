/**
 * Horário de funcionamento — todo cálculo em America/Sao_Paulo, independente do fuso do servidor/navegador.
 */
export const TIMEZONE = "America/Sao_Paulo";

export type Shift = { open: string; close: string }; // "HH:MM"; close < open = vira a madrugada
export type WeeklyHours = Record<string, Shift[]>; // "0" (domingo) … "6" (sábado)
export type ManualStatus = "auto" | "open" | "closed";

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"] as const;

const dtf = new Intl.DateTimeFormat("en-US", {
  timeZone: TIMEZONE,
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Dia da semana (0–6) e minuto do dia no fuso de São Paulo. */
export function spNow(date = new Date()): { weekday: number; minute: number } {
  const parts = Object.fromEntries(dtf.formatToParts(date).map((p) => [p.type, p.value]));
  return { weekday: WD[parts.weekday], minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

function isWithin(hours: WeeklyHours, weekday: number, minute: number): boolean {
  // Turnos do próprio dia
  for (const s of hours[String(weekday)] ?? []) {
    const o = toMin(s.open);
    const c = toMin(s.close);
    if (c > o ? minute >= o && minute < c : minute >= o) return true;
  }
  // Turnos de ontem que atravessam a meia-noite
  const y = (weekday + 6) % 7;
  for (const s of hours[String(y)] ?? []) {
    const o = toMin(s.open);
    const c = toMin(s.close);
    if (c <= o && minute < c) return true;
  }
  return false;
}

export type StoreStatus = {
  open: boolean;
  reason: "manual_open" | "manual_closed" | "schedule";
  /** Texto pronto para exibir, ex.: "Abre hoje às 18:00" / "Abre terça às 18:00" */
  nextOpening: string | null;
};

export function getStoreStatus(hours: WeeklyHours, manual: ManualStatus, now = new Date()): StoreStatus {
  if (manual === "open") return { open: true, reason: "manual_open", nextOpening: null };
  const { weekday, minute } = spNow(now);
  const scheduledOpen = isWithin(hours, weekday, minute);
  if (manual === "auto" && scheduledOpen) return { open: true, reason: "schedule", nextOpening: null };
  return {
    open: false,
    reason: manual === "closed" ? "manual_closed" : "schedule",
    nextOpening: nextOpeningLabel(hours, weekday, minute),
  };
}

function nextOpeningLabel(hours: WeeklyHours, weekday: number, minute: number): string | null {
  for (let offset = 0; offset < 8; offset++) {
    const wd = (weekday + offset) % 7;
    const shifts = [...(hours[String(wd)] ?? [])].sort((a, b) => toMin(a.open) - toMin(b.open));
    for (const s of shifts) {
      const o = toMin(s.open);
      if (offset === 0 && o <= minute) continue; // turno de hoje que já começou
      const day = offset === 0 ? "hoje" : offset === 1 ? "amanhã" : WEEKDAYS[wd].toLowerCase();
      return `Abre ${day} às ${s.open}`;
    }
  }
  return null;
}
