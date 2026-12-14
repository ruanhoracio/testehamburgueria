/**
 * Modelo de dados (D1 / SQLite).
 * - Valores monetários sempre em centavos (INTEGER).
 * - Datas como epoch em milissegundos (INTEGER, UTC).
 * - Campos JSON como TEXT, validados com Zod em src/shared/schemas.ts.
 * Depois de alterar este arquivo: `npm run db:generate` cria a migration em db/migrations.
 */
import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";

const bool = (name: string) => integer(name, { mode: "boolean" });
const ts = (name: string) => integer(name); // epoch ms

// ---------- Loja ----------
export const storeSettings = sqliteTable("store_settings", {
  id: integer("id").primaryKey(), // sempre 1 (linha única)
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  address: text("address").notNull().default(""),
  logoKey: text("logo_key"),
  whatsapp: text("whatsapp").notNull(), // só dígitos, com DDI: 5548999999999
  /** JSON: { "0": [{"open":"18:00","close":"23:30"}], ... } (0 = domingo) */
  hours: text("hours").notNull(),
  /** auto = segue horários; open/closed = forçado pelo botão do admin */
  manualStatus: text("manual_status", { enum: ["auto", "open", "closed"] }).notNull().default("auto"),
  prepMinutes: integer("prep_minutes").notNull().default(25),
  deliveryMinutes: integer("delivery_minutes").notNull().default(40),
  minOrderCents: integer("min_order_cents").notNull().default(0),
  lateAfterMinutes: integer("late_after_minutes").notNull().default(45),
  payPixOnline: bool("pay_pix_online").notNull().default(true),
  payCardOnline: bool("pay_card_online").notNull().default(true),
  payCash: bool("pay_cash").notNull().default(true),
  payCardMachine: bool("pay_card_machine").notNull().default(true),
  payPixOffline: bool("pay_pix_offline").notNull().default(true),
  payWhatsapp: bool("pay_whatsapp").notNull().default(true),
  typeDelivery: bool("type_delivery").notNull().default(true),
  typePickup: bool("type_pickup").notNull().default(true),
  typeTable: bool("type_table").notNull().default(true),
  tableCount: integer("table_count").notNull().default(10),
  autoPrint: bool("auto_print").notNull().default(false),
  updatedAt: ts("updated_at").notNull(),
});

// ---------- Cardápio ----------
export const categories = sqliteTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
  active: bool("active").notNull().default(true),
});

export const products = sqliteTable(
  "products",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id").notNull().references(() => categories.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    priceCents: integer("price_cents").notNull(),
    promoPriceCents: integer("promo_price_cents"),
    imageKey: text("image_key"),
    featured: bool("featured").notNull().default(false),
    available: bool("available").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: ts("created_at").notNull(),
    updatedAt: ts("updated_at").notNull(),
  },
  (t) => [index("products_category_idx").on(t.categoryId, t.sort)],
);

export const optionGroups = sqliteTable("option_groups", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  required: bool("required").notNull().default(false),
  min: integer("min").notNull().default(0),
  max: integer("max").notNull().default(1),
});

export const optionItems = sqliteTable(
  "option_items",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id").notNull().references(() => optionGroups.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    priceCents: integer("price_cents").notNull().default(0),
    available: bool("available").notNull().default(true),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [index("option_items_group_idx").on(t.groupId, t.sort)],
);

export const productOptionGroups = sqliteTable(
  "product_option_groups",
  {
    productId: text("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    groupId: text("group_id").notNull().references(() => optionGroups.id, { onDelete: "cascade" }),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.productId, t.groupId] })],
);

export const deliveryZones = sqliteTable("delivery_zones", {
  id: text("id").primaryKey(),
  neighborhood: text("neighborhood").notNull(),
  feeCents: integer("fee_cents").notNull(),
  active: bool("active").notNull().default(true),
});

export const coupons = sqliteTable(
  "coupons",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(), // sempre MAIÚSCULO
    type: text("type", { enum: ["percent", "fixed"] }).notNull(),
    /** percent: 0–100 · fixed: centavos */
    value: integer("value").notNull(),
    minOrderCents: integer("min_order_cents").notNull().default(0),
    validFrom: ts("valid_from"),
    validUntil: ts("valid_until"),
    maxUses: integer("max_uses"),
    uses: integer("uses").notNull().default(0),
    active: bool("active").notNull().default(true),
    createdAt: ts("created_at").notNull(),
  },
  (t) => [uniqueIndex("coupons_code_idx").on(t.code)],
);

// ---------- Pedidos ----------
import { ORDER_STATUSES, ORDER_ORIGINS, ORDER_TYPES, PAYMENT_METHODS, PAYMENT_STATUSES } from "../src/shared/constants";
export { ORDER_STATUSES, ORDER_ORIGINS, ORDER_TYPES, PAYMENT_METHODS, PAYMENT_STATUSES };

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    /** código aleatório longo usado na URL /pedido/:publicCode (não adivinhável) */
    publicCode: text("public_code").notNull(),
    /** código curto exibido ao cliente e à cozinha: #A7K2 */
    shortCode: text("short_code").notNull(),
    status: text("status", { enum: ORDER_STATUSES }).notNull(),
    origin: text("origin", { enum: ORDER_ORIGINS }).notNull(),
    type: text("type", { enum: ORDER_TYPES }).notNull(),
    tableNumber: integer("table_number"),
    customerName: text("customer_name").notNull(),
    customerWhatsapp: text("customer_whatsapp").notNull(), // só dígitos
    /** JSON: { cep, street, number, complement, neighborhood, reference } */
    address: text("address"),
    deliveryZoneId: text("delivery_zone_id"),
    subtotalCents: integer("subtotal_cents").notNull(),
    deliveryFeeCents: integer("delivery_fee_cents").notNull().default(0),
    discountCents: integer("discount_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    couponCode: text("coupon_code"),
    paymentMethod: text("payment_method", { enum: PAYMENT_METHODS }).notNull(),
    paymentStatus: text("payment_status", { enum: PAYMENT_STATUSES }).notNull(),
    changeForCents: integer("change_for_cents"),
    paymentProvider: text("payment_provider"),
    paymentId: text("payment_id"),
    paymentExpiresAt: ts("payment_expires_at"),
    /** JSON com dados de exibição do Pix (qr base64 / copia-e-cola) */
    paymentData: text("payment_data"),
    cancelReason: text("cancel_reason"),
    createdAt: ts("created_at").notNull(),
    paidAt: ts("paid_at"),
    acceptedAt: ts("accepted_at"),
    readyAt: ts("ready_at"),
    dispatchedAt: ts("dispatched_at"),
    completedAt: ts("completed_at"),
    cancelledAt: ts("cancelled_at"),
    updatedAt: ts("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("orders_public_code_idx").on(t.publicCode),
    index("orders_status_idx").on(t.status, t.createdAt),
    index("orders_created_idx").on(t.createdAt),
    index("orders_customer_idx").on(t.customerWhatsapp),
    index("orders_payment_idx").on(t.paymentId),
  ],
);

export const orderItems = sqliteTable(
  "order_items",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    productId: text("product_id"),
    nameSnapshot: text("name_snapshot").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(), // preço do produto + opções, por unidade
    quantity: integer("quantity").notNull(),
    note: text("note"),
    /** JSON: [{ group, items: [{ name, priceCents }] }] */
    optionsSnapshot: text("options_snapshot").notNull().default("[]"),
    totalCents: integer("total_cents").notNull(),
  },
  (t) => [index("order_items_order_idx").on(t.orderId)],
);

export const orderEvents = sqliteTable(
  "order_events",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    userId: text("user_id"),
    note: text("note"),
    createdAt: ts("created_at").notNull(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId)],
);

export const couponRedemptions = sqliteTable("coupon_redemptions", {
  orderId: text("order_id").primaryKey().references(() => orders.id, { onDelete: "cascade" }),
  couponId: text("coupon_id").notNull().references(() => coupons.id, { onDelete: "cascade" }),
  createdAt: ts("created_at").notNull(),
});

/** Idempotência do webhook do gateway: cada evento é processado uma única vez. */
export const webhookEvents = sqliteTable("webhook_events", {
  id: text("id").primaryKey(), // provider:eventId
  provider: text("provider").notNull(),
  receivedAt: ts("received_at").notNull(),
  processedAt: ts("processed_at"),
});

// ---------- Equipe / autenticação ----------
export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(), // minúsculo
    name: text("name").notNull(),
    /** pbkdf2-sha256$<iterações>$<salt b64>$<hash b64> */
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["admin", "staff"] }).notNull(),
    active: bool("active").notNull().default(true),
    createdAt: ts("created_at").notNull(),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(), // SHA-256 do token do cookie (o token em si nunca é salvo)
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const invites = sqliteTable("invites", {
  id: text("id").primaryKey(), // SHA-256 do token do link
  role: text("role", { enum: ["admin", "staff"] }).notNull(),
  createdBy: text("created_by").notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull(),
});

/** Contadores simples de rate limit (janela fixa). */
export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(), // ex.: orders:<ip>:<janela>
  count: integer("count").notNull(),
  expiresAt: ts("expires_at").notNull(),
});
