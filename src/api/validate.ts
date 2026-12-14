import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";

/** Lê e valida o JSON do corpo com Zod. Erros viram 400 com a primeira mensagem em pt-BR. */
export async function parseJson<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new HTTPException(400, { message: "Corpo da requisição inválido." });
  }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new HTTPException(400, { message: first?.message && !first.message.startsWith("Invalid") ? first.message : "Dados inválidos. Revise o formulário." });
  }
  return r.data;
}

export const bad = (message: string, status: 400 | 403 | 404 | 409 | 422 | 429 = 422) => new HTTPException(status, { message });
