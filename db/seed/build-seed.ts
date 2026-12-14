/**
 * Gera db/seed/seed.sql com a loja, o cardápio, a equipe e 15 pedidos de exemplo.
 * Uso: `npm run db:seed:local` (ou :remote). O seed APAGA os dados atuais antes de inserir.
 * Roda direto no Node 22+ (type stripping), sem build.
 */
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { hashPassword } from "../../src/api/password.ts";

// ---------- helpers ----------
const now = Date.now();
const sqlVal = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "number") return String(Math.round(v));
  return `'${String(v).replace(/'/g, "''")}'`;
};
const lines: string[] = [];
const insert = (table: string, row: Record<string, unknown>) => {
  const cols = Object.keys(row);
  lines.push(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((c) => sqlVal(row[c])).join(", ")});`);
};
const brl = (reais: number) => Math.round(reais * 100);
let codeCounter = 0;
const ALPHA = "23456789abcdefghjkmnpqrstuvwxyz";
const publicCode = () => {
  // aleatório de verdade (o seed também precisa de códigos não adivinháveis)
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  codeCounter++;
  return Array.from(bytes, (b) => ALPHA[b % ALPHA.length]).join("");
};

// ---------- limpeza (ordem respeita as chaves estrangeiras) ----------
for (const t of [
  "coupon_redemptions", "order_events", "order_items", "orders", "webhook_events", "rate_limits",
  "product_option_groups", "option_items", "option_groups", "products", "categories",
  "delivery_zones", "coupons", "sessions", "invites", "users", "store_settings",
]) lines.push(`DELETE FROM ${t};`);

// ---------- loja ----------
const shift = [{ open: "18:00", close: "23:30" }];
insert("store_settings", {
  id: 1,
  name: "Brasa Burger",
  description: "Burgers artesanais, blends selados na chapa e batata crocante.",
  address: "Rua Exemplo, 100 – Centro",
  logo_key: null,
  whatsapp: "5548999999999",
  // 0 = domingo … 6 = sábado. Aberto de terça a domingo, 18h–23h30. Segunda fechado.
  hours: JSON.stringify({ "0": shift, "1": [], "2": shift, "3": shift, "4": shift, "5": shift, "6": shift }),
  manual_status: "auto",
  prep_minutes: 25,
  delivery_minutes: 40,
  min_order_cents: brl(20),
  late_after_minutes: 45,
  pay_pix_online: true, pay_card_online: true, pay_cash: true, pay_card_machine: true, pay_whatsapp: true,
  type_delivery: true, type_pickup: true, type_table: true,
  table_count: 12,
  auto_print: false,
  updated_at: now,
});

for (const [id, name, fee] of [
  ["z_centro", "Centro", 5], ["z_comerciario", "Comerciário", 6], ["z_pinheirinho", "Pinheirinho", 7],
  ["z_prospera", "Próspera", 8], ["z_santa_barbara", "Santa Bárbara", 8],
] as const) insert("delivery_zones", { id, neighborhood: name, fee_cents: brl(fee), active: true });

// ---------- grupos de opções ----------
type Item = [id: string, name: string, price: number];
const groups: Record<string, { name: string; required: boolean; min: number; max: number; items: Item[] }> = {
  g_ponto: { name: "Ponto da carne", required: true, min: 1, max: 1, items: [["oi_mal", "Mal passado", 0], ["oi_ponto", "Ao ponto", 0], ["oi_bem", "Bem passado", 0]] },
  g_adicionais: {
    name: "Adicionais", required: false, min: 0, max: 5,
    items: [["oi_bacon", "Bacon", 4], ["oi_cheddar", "Cheddar extra", 3], ["oi_ovo", "Ovo", 2.5], ["oi_cebola_car", "Cebola caramelizada", 3], ["oi_blend", "Blend extra 160 g", 9], ["oi_picles", "Picles", 1.5]],
  },
  g_remover: {
    name: "Remover ingredientes", required: false, min: 0, max: 5,
    items: [["oi_sem_cebola", "Sem cebola", 0], ["oi_sem_picles", "Sem picles", 0], ["oi_sem_tomate", "Sem tomate", 0], ["oi_sem_alface", "Sem alface", 0], ["oi_sem_molho", "Sem molho", 0]],
  },
  g_molho: { name: "Molho extra", required: false, min: 0, max: 2, items: [["oi_mol_casa", "Maionese da casa", 2], ["oi_mol_bbq", "Barbecue", 2], ["oi_mol_def", "Maionese defumada", 2.5]] },
  g_tamanho: { name: "Tamanho", required: true, min: 1, max: 1, items: [["oi_tam_p", "Pequena (P)", 0], ["oi_tam_m", "Média (M)", 4], ["oi_tam_g", "Grande (G)", 10]] },
  g_sabor_refri: { name: "Sabor", required: true, min: 1, max: 1, items: [["oi_coca", "Coca-Cola", 0], ["oi_coca_zero", "Coca Zero", 0], ["oi_guarana", "Guaraná", 0], ["oi_sprite", "Sprite", 0]] },
  g_sabor_refri_casal: { name: "Sabores dos refris (até 2)", required: true, min: 1, max: 2, items: [["oi_c_coca", "Coca-Cola", 0], ["oi_c_coca_zero", "Coca Zero", 0], ["oi_c_guarana", "Guaraná", 0], ["oi_c_sprite", "Sprite", 0]] },
  g_sabor_suco: { name: "Sabor", required: true, min: 1, max: 1, items: [["oi_laranja", "Laranja", 0], ["oi_limao", "Limão", 0], ["oi_maracuja", "Maracujá", 0]] },
  g_tipo_agua: { name: "Tipo", required: true, min: 1, max: 1, items: [["oi_sem_gas", "Sem gás", 0], ["oi_com_gas", "Com gás", 0]] },
  g_sabor_shake: { name: "Sabor", required: true, min: 1, max: 1, items: [["oi_chocolate", "Chocolate", 0], ["oi_morango", "Morango", 0], ["oi_ovomaltine", "Ovomaltine", 0]] },
};
const itemIndex = new Map<string, { group: string; name: string; cents: number }>();
for (const [gid, g] of Object.entries(groups)) {
  insert("option_groups", { id: gid, name: g.name, required: g.required, min: g.min, max: g.max });
  g.items.forEach(([iid, name, price], i) => {
    insert("option_items", { id: iid, group_id: gid, name, price_cents: brl(price), available: true, sort: i });
    itemIndex.set(iid, { group: g.name, name, cents: brl(price) });
  });
}

// ---------- categorias e produtos ----------
const cats = [
  ["c_burgers", "Burgers", "seed/burgers.svg"],
  ["c_combos", "Combos", "seed/combos.svg"],
  ["c_porcoes", "Porções", "seed/porcoes.svg"],
  ["c_bebidas", "Bebidas", "seed/bebidas.svg"],
  ["c_sobremesas", "Sobremesas", "seed/sobremesas.svg"],
] as const;
cats.forEach(([id, name], i) => insert("categories", { id, name, sort: i, active: true }));
const img = Object.fromEntries(cats.map(([id, , key]) => [id, key]));

const BURGER_BLEND = ["g_ponto", "g_adicionais", "g_remover", "g_molho"];
const BURGER = ["g_adicionais", "g_remover", "g_molho"];
type P = { id: string; cat: string; name: string; desc: string; price: number; promo?: number; featured?: boolean; available?: boolean; groups?: string[] };
const products: P[] = [
  { id: "p_smash", cat: "c_burgers", name: "Smash Clássico", desc: "Pão brioche, 2 smash de 80 g, queijo americano, picles e molho da casa.", price: 29.9, featured: true, groups: BURGER },
  { id: "p_cheddar_bacon", cat: "c_burgers", name: "Cheddar Bacon", desc: "Blend de 160 g, cheddar cremoso, bacon crocante e cebola caramelizada.", price: 36.9, featured: true, groups: BURGER_BLEND },
  { id: "p_duplo", cat: "c_burgers", name: "Duplo Monstro", desc: "2 blends de 160 g, 2x cheddar, bacon e maionese defumada.", price: 44.9, featured: true, groups: BURGER_BLEND },
  { id: "p_salad", cat: "c_burgers", name: "Salad Burger", desc: "Blend de 160 g, queijo prato, alface, tomate e cebola roxa.", price: 32.9, groups: BURGER_BLEND },
  { id: "p_chicken", cat: "c_burgers", name: "Chicken Crispy", desc: "Sobrecoxa empanada, maionese de alho e salada de repolho.", price: 31.9, groups: BURGER },
  { id: "p_veggie", cat: "c_burgers", name: "Veggie", desc: "Burger de grão-de-bico, queijo, rúcula e tomate seco.", price: 33.9, groups: BURGER },
  { id: "p_kids", cat: "c_burgers", name: "Kids", desc: "1 smash, queijo e ketchup.", price: 19.9, groups: ["g_remover"] },
  { id: "p_combo_smash", cat: "c_combos", name: "Combo Smash", desc: "Smash Clássico + batata P + refri lata.", price: 42.9, groups: ["g_sabor_refri", "g_adicionais", "g_remover"] },
  { id: "p_combo_casal", cat: "c_combos", name: "Combo Casal", desc: "2 Cheddar Bacon + batata G + 2 refri lata.", price: 89.9, featured: true, groups: ["g_ponto", "g_sabor_refri_casal", "g_remover"] },
  { id: "p_batata", cat: "c_porcoes", name: "Batata Frita", desc: "Batata palito crocante. P, M ou G.", price: 14.9, groups: ["g_tamanho"] },
  { id: "p_batata_cb", cat: "c_porcoes", name: "Batata com Cheddar e Bacon", desc: "Batata frita coberta com cheddar cremoso e bacon crocante.", price: 29.9 },
  { id: "p_onion", cat: "c_porcoes", name: "Onion Rings", desc: "Anéis de cebola empanados.", price: 22.9, promo: 19.9 },
  { id: "p_nuggets", cat: "c_porcoes", name: "Nuggets (10 un.)", desc: "10 nuggets de frango com molho à escolha.", price: 21.9, groups: ["g_molho"] },
  { id: "p_refri_lata", cat: "c_bebidas", name: "Refrigerante lata 350 ml", desc: "Coca-Cola, Coca Zero, Guaraná ou Sprite.", price: 6.9, groups: ["g_sabor_refri"] },
  { id: "p_refri_2l", cat: "c_bebidas", name: "Refrigerante 2 L", desc: "Coca-Cola, Coca Zero, Guaraná ou Sprite.", price: 14.9, groups: ["g_sabor_refri"] },
  { id: "p_suco", cat: "c_bebidas", name: "Suco natural 400 ml", desc: "Laranja, limão ou maracujá.", price: 10.9, groups: ["g_sabor_suco"] },
  { id: "p_agua", cat: "c_bebidas", name: "Água", desc: "Sem gás ou com gás.", price: 4.5, groups: ["g_tipo_agua"] },
  { id: "p_shake", cat: "c_bebidas", name: "Milkshake 400 ml", desc: "Chocolate, morango ou Ovomaltine.", price: 18.9, groups: ["g_sabor_shake"] },
  { id: "p_brownie", cat: "c_sobremesas", name: "Brownie com sorvete", desc: "Brownie quentinho com bola de sorvete de creme.", price: 16.9 },
  // Esgotado de propósito, para demonstrar o selo "Esgotado"
  { id: "p_petit", cat: "c_sobremesas", name: "Petit gâteau", desc: "Bolinho de chocolate com recheio cremoso e sorvete.", price: 19.9, available: false },
];
// Foto real do produto (db/seed/photos/<id>.webp). A chave leva um hash do conteúdo:
// as imagens são servidas com cache imutável, então trocar a foto precisa gerar uma chave nova.
function photoKey(id: string): string | null {
  const file = new URL(`./photos/${id}.webp`, import.meta.url);
  if (!existsSync(file)) return null;
  const hash = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8);
  return `seed/photos/${id}.${hash}.webp`;
}
const prodIndex = new Map(products.map((p) => [p.id, p]));
products.forEach((p, i) => {
  insert("products", {
    id: p.id, category_id: p.cat, name: p.name, description: p.desc,
    price_cents: brl(p.price), promo_price_cents: p.promo ? brl(p.promo) : null,
    image_key: photoKey(p.id) ?? img[p.cat], featured: p.featured ?? false, available: p.available ?? true,
    sort: i, created_at: now, updated_at: now,
  });
  (p.groups ?? []).forEach((g, j) => insert("product_option_groups", { product_id: p.id, group_id: g, sort: j }));
});

// ---------- cupons ----------
insert("coupons", { id: "cp_bemvindo", code: "BEMVINDO10", type: "percent", value: 10, min_order_cents: brl(40), valid_from: null, valid_until: now + 365 * 86400000, max_uses: 500, uses: 0, active: true, created_at: now });
insert("coupons", { id: "cp_frete", code: "DESCONTO5", type: "fixed", value: brl(5), min_order_cents: brl(50), valid_from: null, valid_until: null, max_uses: null, uses: 0, active: true, created_at: now });

// ---------- equipe (troque as senhas após o primeiro login — veja o README) ----------
// Em produção, passe senhas novas por SEED_ADMIN_PASSWORD / SEED_STAFF_PASSWORD (o README só documenta as de desenvolvimento)
const adminPassword = process.env.SEED_ADMIN_PASSWORD || "BurgerAdmin#2026";
const staffPassword = process.env.SEED_STAFF_PASSWORD || "BurgerEquipe#2026";
insert("users", { id: "u_admin", email: "admin@burgerhouse.local", name: "Administrador", password_hash: await hashPassword(adminPassword), role: "admin", active: true, created_at: now });
insert("users", { id: "u_staff", email: "atendente@burgerhouse.local", name: "Atendente", password_hash: await hashPassword(staffPassword), role: "staff", active: true, created_at: now });

// ---------- pedidos de exemplo ----------
const MIN = 60_000;
const DAY = 86_400_000;
/** Data/hora em São Paulo (UTC-3, sem horário de verão desde 2019) → epoch ms. */
const spTodayParts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })
  .format(new Date(now)).split("-").map(Number);
const spAt = (daysAgo: number, hour: number, minute: number) =>
  Date.UTC(spTodayParts[0], spTodayParts[1] - 1, spTodayParts[2] - daysAgo, hour + 3, minute);

type Line = { p: string; qty: number; opts?: string[]; note?: string };
type Seed = {
  status: string; origin: "app" | "whatsapp"; type: "delivery" | "pickup" | "table"; table?: number;
  name: string; phone: string; zone?: string; addr?: string; pay: string; payStatus: string; change?: number;
  lines: Line[]; at: number; cancelReason?: string; coupon?: { code: string; id: string; pct?: number; fixed?: number };
};
const zones: Record<string, [string, number]> = { z_centro: ["Centro", 500], z_comerciario: ["Comerciário", 600], z_pinheirinho: ["Pinheirinho", 700], z_prospera: ["Próspera", 800], z_santa_barbara: ["Santa Bárbara", 800] };

const seeds: Seed[] = [
  // Hoje — em andamento (aparecem no kanban)
  { status: "awaiting_payment", origin: "app", type: "delivery", name: "Fernanda Lima", phone: "48991110001", zone: "z_centro", addr: "Rua Henrique Lage, 210", pay: "pix_online", payStatus: "pending", lines: [{ p: "p_duplo", qty: 1, opts: ["oi_ponto", "oi_bacon"] }, { p: "p_refri_lata", qty: 1, opts: ["oi_coca"] }], at: now - 3 * MIN },
  { status: "pending_confirmation", origin: "whatsapp", type: "delivery", name: "João Pereira", phone: "48999990002", zone: "z_comerciario", addr: "Rua Cel. Pedro Benedet, 45", pay: "cash", payStatus: "on_delivery", change: 100, lines: [{ p: "p_smash", qty: 2, opts: ["oi_bacon"], note: "sem cebola, por favor" }, { p: "p_batata", qty: 1, opts: ["oi_tam_m"] }], at: now - 5 * MIN },
  { status: "new", origin: "app", type: "delivery", name: "Carla Souza", phone: "48988880003", zone: "z_pinheirinho", addr: "Rua Joinville, 88", pay: "cash", payStatus: "on_delivery", change: 50, lines: [{ p: "p_cheddar_bacon", qty: 1, opts: ["oi_ponto", "oi_cheddar"] }, { p: "p_suco", qty: 1, opts: ["oi_maracuja"] }], at: now - 2 * MIN },
  { status: "new", origin: "app", type: "table", table: 5, name: "Mesa 5 – Rafael", phone: "48977770004", pay: "card_machine", payStatus: "on_delivery", lines: [{ p: "p_combo_casal", qty: 1, opts: ["oi_bem", "oi_c_coca", "oi_c_guarana"] }, { p: "p_onion", qty: 1 }], at: now - 8 * MIN },
  { status: "preparing", origin: "app", type: "delivery", name: "Marcos Alves", phone: "48966660005", zone: "z_prospera", addr: "Rua São José, 1020", pay: "pix_online", payStatus: "paid", lines: [{ p: "p_salad", qty: 2, opts: ["oi_ponto", "oi_sem_cebola"] }, { p: "p_refri_2l", qty: 1, opts: ["oi_guarana"] }], at: now - 20 * MIN },
  { status: "preparing", origin: "app", type: "pickup", name: "Patrícia Rocha", phone: "48955550006", pay: "cash", payStatus: "on_delivery", lines: [{ p: "p_chicken", qty: 1, opts: ["oi_mol_bbq"] }, { p: "p_batata_cb", qty: 1 }], at: now - 50 * MIN },
  { status: "ready", origin: "app", type: "pickup", name: "Lucas Martins", phone: "48944440007", pay: "card_online", payStatus: "paid", lines: [{ p: "p_veggie", qty: 1 }, { p: "p_shake", qty: 1, opts: ["oi_ovomaltine"] }], at: now - 30 * MIN },
  { status: "out_for_delivery", origin: "whatsapp", type: "delivery", name: "Beatriz Costa", phone: "48933330008", zone: "z_santa_barbara", addr: "Av. Centenário, 3300", pay: "card_machine", payStatus: "on_delivery", lines: [{ p: "p_combo_smash", qty: 2, opts: ["oi_coca_zero"] }, { p: "p_brownie", qty: 1 }], at: now - 40 * MIN },
  // Dias anteriores — concluídos e um cancelado (alimentam o dashboard)
  { status: "completed", origin: "app", type: "delivery", name: "Fernanda Lima", phone: "48991110001", zone: "z_centro", addr: "Rua Henrique Lage, 210", pay: "pix_online", payStatus: "paid", lines: [{ p: "p_smash", qty: 1 }, { p: "p_batata", qty: 1, opts: ["oi_tam_p"] }], at: spAt(1, 19, 12), coupon: { code: "BEMVINDO10", id: "cp_bemvindo", pct: 10 } },
  { status: "completed", origin: "app", type: "pickup", name: "Gustavo Nunes", phone: "48922220009", pay: "card_online", payStatus: "paid", lines: [{ p: "p_duplo", qty: 2, opts: ["oi_ponto"] }, { p: "p_refri_lata", qty: 2, opts: ["oi_sprite"] }], at: spAt(1, 21, 40) },
  { status: "completed", origin: "whatsapp", type: "delivery", name: "João Pereira", phone: "48999990002", zone: "z_comerciario", addr: "Rua Cel. Pedro Benedet, 45", pay: "cash", payStatus: "paid", lines: [{ p: "p_combo_casal", qty: 1, opts: ["oi_ponto", "oi_c_coca"] }], at: spAt(2, 20, 5) },
  { status: "cancelled", origin: "app", type: "delivery", name: "Renata Dias", phone: "48911110010", zone: "z_prospera", addr: "Rua das Flores, 9", pay: "pix_online", payStatus: "expired", lines: [{ p: "p_cheddar_bacon", qty: 1, opts: ["oi_mal"] }], at: spAt(2, 22, 30), cancelReason: "Pix expirado sem pagamento" },
  { status: "completed", origin: "app", type: "table", table: 3, name: "Mesa 3 – Ana", phone: "48900000011", pay: "card_machine", payStatus: "paid", lines: [{ p: "p_kids", qty: 2 }, { p: "p_nuggets", qty: 1, opts: ["oi_mol_casa"] }, { p: "p_suco", qty: 2, opts: ["oi_laranja"] }], at: spAt(3, 19, 45) },
  { status: "completed", origin: "app", type: "delivery", name: "Carla Souza", phone: "48988880003", zone: "z_pinheirinho", addr: "Rua Joinville, 88", pay: "card_online", payStatus: "paid", lines: [{ p: "p_cheddar_bacon", qty: 2, opts: ["oi_ponto", "oi_bacon", "oi_ovo"] }, { p: "p_onion", qty: 1 }, { p: "p_refri_2l", qty: 1, opts: ["oi_coca"] }], at: spAt(5, 20, 50) },
  { status: "completed", origin: "whatsapp", type: "pickup", name: "Marcos Alves", phone: "48966660005", pay: "cash", payStatus: "paid", lines: [{ p: "p_smash", qty: 3 }, { p: "p_batata", qty: 1, opts: ["oi_tam_g"] }], at: spAt(6, 18, 35) },
];

for (const s of seeds) {
  const id = crypto.randomUUID();
  const code = publicCode();
  let subtotal = 0;
  const items = s.lines.map((l) => {
    const p = prodIndex.get(l.p)!;
    const base = brl(p.promo ?? p.price);
    const opts = (l.opts ?? []).map((o) => itemIndex.get(o)!);
    const unit = base + opts.reduce((a, o) => a + o.cents, 0);
    const grouped: { group: string; choice: boolean; items: { name: string; priceCents: number }[] }[] = [];
    for (const o of opts) {
      let g = grouped.find((x) => x.group === o.group);
      const def = Object.values(groups).find((x) => x.name === o.group)!;
      if (!g) grouped.push((g = { group: o.group, choice: def.max === 1 && def.required, items: [] }));
      g.items.push({ name: o.name, priceCents: o.cents });
    }
    subtotal += unit * l.qty;
    return { p, unit, qty: l.qty, note: l.note ?? null, options: grouped };
  });
  const fee = s.type === "delivery" && s.zone ? zones[s.zone][1] : 0;
  const discount = s.coupon ? (s.coupon.pct ? Math.round((subtotal * s.coupon.pct) / 100) : s.coupon.fixed ?? 0) : 0;
  const total = subtotal + fee - discount;
  const t = s.at;
  const reached = (st: string) => {
    const order = ["new", "preparing", "ready", "out_for_delivery", "completed"];
    return s.status !== "cancelled" && order.indexOf(s.status) >= order.indexOf(st);
  };
  insert("orders", {
    id, public_code: code, short_code: code.slice(0, 4).toUpperCase(), status: s.status, origin: s.origin, type: s.type,
    table_number: s.table ?? null, customer_name: s.name, customer_whatsapp: "55" + s.phone,
    address: s.type === "delivery" ? JSON.stringify({ cep: "88800-000", street: s.addr!.split(",")[0], number: s.addr!.split(",")[1]?.trim() ?? "", complement: "", neighborhood: zones[s.zone!][0], reference: "" }) : null,
    delivery_zone_id: s.type === "delivery" ? s.zone : null,
    subtotal_cents: subtotal, delivery_fee_cents: fee, discount_cents: discount, total_cents: total,
    coupon_code: s.coupon?.code ?? null, payment_method: s.pay, payment_status: s.payStatus,
    change_for_cents: s.change ? brl(s.change) : null,
    payment_provider: s.pay.endsWith("_online") ? "mercadopago" : null,
    payment_id: s.pay.endsWith("_online") ? `seed-${code}` : null,
    payment_expires_at: s.status === "awaiting_payment" ? t + 15 * MIN : null,
    payment_data: null,
    cancel_reason: s.cancelReason ?? null,
    created_at: t,
    paid_at: s.payStatus === "paid" ? t + MIN : null,
    accepted_at: reached("preparing") ? t + 2 * MIN : null,
    ready_at: reached("ready") ? t + 22 * MIN : null,
    dispatched_at: reached("out_for_delivery") && s.type === "delivery" ? t + 25 * MIN : null,
    completed_at: s.status === "completed" ? t + 50 * MIN : null,
    cancelled_at: s.status === "cancelled" ? t + 15 * MIN : null,
    updated_at: Math.min(now, t + 50 * MIN),
  });
  for (const it of items) {
    insert("order_items", {
      id: crypto.randomUUID(), order_id: id, product_id: it.p.id, name_snapshot: it.p.name,
      unit_price_cents: it.unit, quantity: it.qty, note: it.note, options_snapshot: JSON.stringify(it.options), total_cents: it.unit * it.qty,
    });
  }
  insert("order_events", { id: crypto.randomUUID(), order_id: id, status: s.status, user_id: null, note: "seed", created_at: t });
  if (s.coupon) {
    insert("coupon_redemptions", { order_id: id, coupon_id: s.coupon.id, created_at: t });
    lines.push(`UPDATE coupons SET uses = uses + 1 WHERE id = '${s.coupon.id}';`);
  }
}

writeFileSync(new URL("./seed.sql", import.meta.url), lines.join("\n") + "\n");
console.log(`seed.sql gerado: ${products.length} produtos, ${seeds.length} pedidos, ${codeCounter} códigos.`);
