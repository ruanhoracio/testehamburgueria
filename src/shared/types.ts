import type { StoreStatus, WeeklyHours } from "./hours";

/** Configurações públicas da loja (o que o app do cliente pode ver). */
export type PublicStore = {
  name: string;
  description: string;
  address: string;
  logoUrl: string | null;
  whatsapp: string;
  hours: WeeklyHours;
  status: StoreStatus;
  prepMinutes: number;
  deliveryMinutes: number;
  minOrderCents: number;
  payments: { pixOnline: boolean; cardOnline: boolean; cash: boolean; cardMachine: boolean; pixOffline: boolean; whatsapp: boolean };
  orderTypes: { delivery: boolean; pickup: boolean; table: boolean };
  tableCount: number;
  deliveryZones: { id: string; neighborhood: string; feeCents: number }[];
};

export type MenuOptionItem = { id: string; name: string; priceCents: number; available: boolean };
export type MenuOptionGroup = {
  id: string;
  name: string;
  required: boolean;
  min: number;
  max: number;
  items: MenuOptionItem[];
};
export type MenuProduct = {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  priceCents: number;
  promoPriceCents: number | null;
  imageUrl: string | null;
  featured: boolean;
  available: boolean;
  groups: MenuOptionGroup[];
};
export type MenuCategory = { id: string; name: string; products: MenuProduct[] };
export type PublicMenu = { categories: MenuCategory[] };

export type OrderItemView = {
  name: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  note: string | null;
  options: import("./pricing").OptionSnapshot[];
};

/** Visão pública do pedido (página de acompanhamento): só o que o próprio cliente precisa ver. */
export type PublicOrder = {
  publicCode: string;
  shortCode: string;
  status: import("./constants").OrderStatus;
  origin: import("./constants").OrderOrigin;
  type: import("./constants").OrderType;
  tableNumber: number | null;
  customerName: string;
  address: import("./format").Address | null;
  deliveryZone: string | null;
  items: OrderItemView[];
  subtotalCents: number;
  deliveryFeeCents: number;
  discountCents: number;
  totalCents: number;
  couponCode: string | null;
  paymentMethod: import("./constants").PaymentMethod;
  paymentStatus: import("./constants").PaymentStatus;
  changeForCents: number | null;
  cancelReason: string | null;
  createdAt: number;
  paidAt: number | null;
  acceptedAt: number | null;
  readyAt: number | null;
  dispatchedAt: number | null;
  completedAt: number | null;
  cancelledAt: number | null;
  payment: {
    provider: string | null;
    expiresAt: number | null;
    pixCode: string | null;
    pixQrBase64: string | null;
  } | null;
  store: { name: string; whatsapp: string; prepMinutes: number; deliveryMinutes: number };
};

/** Pedido completo para o painel. */
export type AdminOrder = Omit<PublicOrder, "store" | "payment"> & {
  id: string;
  customerWhatsapp: string;
  paymentProvider: string | null;
  paymentId: string | null;
  paymentExpiresAt: number | null;
  updatedAt: number;
};

export type PaymentConfig = { provider: "mercadopago" | "mock" | "none"; publicKey: string | null };
