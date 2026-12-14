import { eq } from "drizzle-orm";
import { couponDiscount } from "@shared/pricing";
import { formatBRL } from "@shared/money";
import { schema } from "./db";
import type { AppBindings } from "./env";

type Db = AppBindings["Variables"]["db"];
export type CouponRow = typeof schema.coupons.$inferSelect;

export type CouponResult =
  | { ok: true; coupon: CouponRow; discountCents: number; label: string }
  | { ok: false; error: string };

/** Valida o cupom no servidor: ativo, dentro da validade, com usos disponíveis e pedido mínimo atingido. */
export async function evaluateCoupon(db: Db, rawCode: string, subtotalCents: number, now = Date.now()): Promise<CouponResult> {
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false, error: "Informe o código do cupom." };
  const coupon = await db.query.coupons.findFirst({ where: eq(schema.coupons.code, code) });
  if (!coupon || !coupon.active) return { ok: false, error: "Cupom inválido." };
  if (coupon.validFrom && now < coupon.validFrom) return { ok: false, error: "Este cupom ainda não está valendo." };
  if (coupon.validUntil && now > coupon.validUntil) return { ok: false, error: "Este cupom expirou." };
  if (coupon.maxUses != null && coupon.uses >= coupon.maxUses) return { ok: false, error: "Este cupom atingiu o limite de usos." };
  if (subtotalCents < coupon.minOrderCents) {
    return { ok: false, error: `Este cupom vale para pedidos a partir de ${formatBRL(coupon.minOrderCents)}.` };
  }
  const discountCents = couponDiscount(coupon, subtotalCents);
  const label = coupon.type === "percent" ? `${coupon.value}% de desconto` : `${formatBRL(coupon.value)} de desconto`;
  return { ok: true, coupon, discountCents, label };
}
