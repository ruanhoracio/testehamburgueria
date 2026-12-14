/** Formatação de telefone, CEP, datas — tudo no fuso de São Paulo. */
import { TIMEZONE } from "./hours";

export const onlyDigits = (s: string) => s.replace(/\D/g, "");

/** "5548999999999" | "48999999999" → "(48) 99999-9999" */
export function formatPhone(raw: string): string {
  let d = onlyDigits(raw);
  if (d.length > 11 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return raw;
}

/** Máscara progressiva para digitação do celular. */
export function maskPhone(raw: string): string {
  const d = onlyDigits(raw).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function maskCep(raw: string): string {
  const d = onlyDigits(raw).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Celular BR com DDI 55 (13 dígitos) a partir do que o cliente digitou. */
export function toE164BR(raw: string): string {
  const d = onlyDigits(raw);
  return d.startsWith("55") && d.length >= 12 ? d : `55${d}`;
}

const timeFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" });
const dateTimeFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TIMEZONE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dateFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TIMEZONE, day: "2-digit", month: "2-digit", year: "numeric" });

export const formatTime = (ms: number) => timeFmt.format(ms);
export const formatDateTime = (ms: number) => dateTimeFmt.format(ms).replace(",", "");
export const formatDate = (ms: number) => dateFmt.format(ms);

export type Address = { cep: string; street: string; number: string; complement: string; neighborhood: string; reference: string };

export function formatAddress(a: Address, opts: { withRef?: boolean } = {}): string {
  const line = `${a.street}, ${a.number}${a.complement ? ` (${a.complement})` : ""} – ${a.neighborhood}`;
  return opts.withRef && a.reference ? `${line}. Ref.: ${a.reference}` : line;
}

export function mapsLink(a: Address, city = ""): string {
  const q = `${a.street}, ${a.number} - ${a.neighborhood}${city ? `, ${city}` : ""} ${a.cep}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
