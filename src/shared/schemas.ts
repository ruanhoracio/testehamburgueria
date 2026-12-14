/** Contratos de entrada validados com Zod — os mesmos no front (formulários) e no servidor. */
import { z } from "zod";
import { ORDER_TYPES, PAYMENT_METHODS, ORDER_ORIGINS } from "./constants";
import { onlyDigits } from "./format";

export const orderItemInput = z.object({
  productId: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(99),
  note: z.string().trim().max(140).default(""),
  selections: z.record(z.string().max(64), z.array(z.string().max(64)).max(20)).default({}),
});

export const addressInput = z.object({
  cep: z.string().transform(onlyDigits).refine((v) => v.length === 8, "CEP inválido"),
  street: z.string().trim().min(2, "Informe a rua").max(120),
  number: z.string().trim().min(1, "Informe o número").max(20),
  complement: z.string().trim().max(80).default(""),
  neighborhood: z.string().trim().max(80).default(""),
  reference: z.string().trim().max(120).default(""),
  zoneId: z.string().min(1, "Escolha o bairro"),
});

export const createOrderInput = z.object({
  origin: z.enum(ORDER_ORIGINS),
  type: z.enum(ORDER_TYPES),
  tableNumber: z.number().int().min(1).max(999).nullish(),
  customer: z.object({
    name: z.string().trim().min(2, "Informe seu nome").max(80),
    whatsapp: z.string().transform(onlyDigits).refine((v) => v.length === 10 || v.length === 11 || v.length === 13, "WhatsApp inválido"),
  }),
  address: addressInput.nullish(),
  paymentMethod: z.enum(PAYMENT_METHODS),
  changeForCents: z.number().int().min(0).max(1_000_000).nullish(),
  couponCode: z.string().trim().max(40).nullish(),
  items: z.array(orderItemInput).min(1, "Sua sacola está vazia").max(50),
});
export type CreateOrderInput = z.input<typeof createOrderInput>;

export const cardPaymentInput = z.object({
  token: z.string().min(8).max(200),
  paymentMethodId: z.string().min(2).max(40),
  paymentTypeId: z.enum(["credit_card", "debit_card"]).default("credit_card"),
  installments: z.number().int().min(1).max(12).default(1),
  issuerId: z.union([z.string(), z.number()]).nullish(),
  payer: z.object({
    email: z.email().max(120),
    identification: z.object({ type: z.string().max(10), number: z.string().max(20) }).nullish(),
  }),
});
export type CardPaymentInput = z.input<typeof cardPaymentInput>;
