/**
 * Hash de senha com PBKDF2-SHA256 via Web Crypto (nativo: roda fora do JavaScript e é rápido,
 * o que importa no limite de 10 ms de CPU do plano gratuito do Workers).
 * Formato: pbkdf2-sha256$<iterações>$<salt base64>$<hash base64>
 * As iterações ficam gravadas em cada hash, então dá para aumentar depois sem quebrar senhas antigas.
 */
export const PBKDF2_ITERATIONS = 50_000;

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
}

export async function hashPassword(password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, iterations);
  return `pbkdf2-sha256$${iterations}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, iter, saltB64, hashB64] = stored.split("$");
  if (alg !== "pbkdf2-sha256") return false;
  const actual = new Uint8Array(await derive(password, unb64(saltB64), Number(iter)));
  const expected = unb64(hashB64);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i]; // comparação em tempo constante
  return diff === 0;
}
