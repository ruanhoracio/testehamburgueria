/** Normaliza para busca: minúsculo e sem acentos ("Pão" → "pao"). */
export const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Link do WhatsApp com mensagem opcional. `phone` só com dígitos e DDI (5548999999999). */
export const waLink = (phone: string, text?: string) =>
  `https://wa.me/${phone.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
