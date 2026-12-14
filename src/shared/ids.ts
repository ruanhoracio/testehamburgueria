/** Geração de ids e códigos com crypto.getRandomValues (funciona no Worker, no navegador e no Node 20+). */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // sem 0/O/1/I/L para não confundir

export function randomCode(length: number, alphabet = ALPHABET): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export const newId = () => crypto.randomUUID();

/** Código público da URL do pedido: 12 caracteres (~59 bits) — não sequencial nem adivinhável. */
export const newPublicCode = () => randomCode(12).toLowerCase();

/** Código curto exibido (#A7K2): os 4 primeiros caracteres do código público. */
export const shortCodeOf = (publicCode: string) => publicCode.slice(0, 4).toUpperCase();
