import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Banknote, Bike, CreditCard, Loader2, QrCode, ShoppingBag, Store as StoreIcon, Utensils, Smartphone, AlertTriangle } from "lucide-react";
import { formatBRL, parseBRL } from "@shared/money";
import { maskCep, maskPhone, onlyDigits } from "@shared/format";
import type { OrderType, PaymentMethod } from "@shared/constants";
import type { CreateOrderInput } from "@shared/schemas";
import { useMenu, useStore } from "@/lib/queries";
import { bag, resolveBag, useBag } from "@/lib/bag";
import { api, ApiError } from "@/lib/api";
import { normalize } from "@/lib/text";
import { getSavedCustomer, saveCustomer } from "@/lib/customer";
import { addRecentOrder } from "@/lib/recent-orders";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { WhatsAppIcon } from "@/components/store/whatsapp-fab";
import { cn } from "@/lib/utils";
import { Row, useCouponPreview } from "./sacola";

const formSchema = z
  .object({
    type: z.enum(["delivery", "pickup", "table"]),
    tableNumber: z.string(),
    name: z.string().trim().min(2, "Informe seu nome").max(80),
    whatsapp: z.string().refine((v) => [10, 11].includes(onlyDigits(v).length), "Informe um WhatsApp válido com DDD"),
    cep: z.string(),
    street: z.string(),
    number: z.string(),
    complement: z.string(),
    neighborhood: z.string(),
    reference: z.string(),
    zoneId: z.string(),
    paymentMethod: z.string().min(1, "Escolha a forma de pagamento"),
    changeFor: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "delivery") {
      if (onlyDigits(v.cep).length !== 8) ctx.addIssue({ code: "custom", path: ["cep"], message: "Informe um CEP válido" });
      if (v.street.trim().length < 2) ctx.addIssue({ code: "custom", path: ["street"], message: "Informe a rua" });
      if (!v.number.trim()) ctx.addIssue({ code: "custom", path: ["number"], message: "Informe o número (ou s/n)" });
      if (!v.zoneId) ctx.addIssue({ code: "custom", path: ["zoneId"], message: "Escolha o bairro" });
    }
    if (v.type === "table" && !v.tableNumber) ctx.addIssue({ code: "custom", path: ["tableNumber"], message: "Escolha a mesa" });
    if (v.paymentMethod === "cash" && v.changeFor.trim() && parseBRL(v.changeFor) == null) {
      ctx.addIssue({ code: "custom", path: ["changeFor"], message: "Valor inválido" });
    }
  });
type FormValues = z.infer<typeof formSchema>;

const TYPE_INFO: Record<OrderType, { label: string; icon: typeof Bike }> = {
  delivery: { label: "Entrega", icon: Bike },
  pickup: { label: "Retirada", icon: StoreIcon },
  table: { label: "Na mesa", icon: Utensils },
};

export function CheckoutPage() {
  const menu = useMenu();
  const store = useStore();
  const state = useBag();
  const { lines, subtotalCents, count, hasIssues } = resolveBag(state.items, menu.data);
  const coupon = useCouponPreview(state.coupon, subtotalCents);

  if (menu.isLoading || store.isLoading) {
    return <><PageHeader title="Finalizar pedido" back="/sacola" /><div className="space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-40 w-full rounded-card" />)}</div></>;
  }
  if (menu.isError || store.isError || !store.data) {
    return <><PageHeader title="Finalizar pedido" back="/sacola" /><ErrorState onRetry={() => { menu.refetch(); store.refetch(); }} /></>;
  }
  if (count === 0) {
    return (
      <>
        <PageHeader title="Finalizar pedido" back="/sacola" />
        <EmptyState icon={<ShoppingBag />} title="Sua sacola está vazia" action={<Button asChild><Link to="/cardapio">Ver cardápio</Link></Button>} />
      </>
    );
  }
  return (
    <CheckoutForm
      store={store.data}
      lines={lines}
      subtotalCents={subtotalCents}
      hasIssues={hasIssues}
      table={state.table}
      couponCode={coupon.data ? coupon.data.code : null}
      discountCents={coupon.data?.discountCents ?? 0}
    />
  );
}

function CheckoutForm({
  store: s,
  lines,
  subtotalCents,
  hasIssues,
  table,
  couponCode,
  discountCents,
}: {
  store: NonNullable<ReturnType<typeof useStore>["data"]>;
  lines: ReturnType<typeof resolveBag>["lines"];
  subtotalCents: number;
  hasIssues: boolean;
  table: number | null;
  couponCode: string | null;
  discountCents: number;
}) {
  const navigate = useNavigate();
  const saved = useMemo(() => getSavedCustomer(), []);
  const types = (Object.keys(TYPE_INFO) as OrderType[]).filter((t) => s.orderTypes[t]);
  const defaultType: OrderType = table != null && s.orderTypes.table ? "table" : types.includes("delivery") ? "delivery" : types[0];

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      type: defaultType,
      tableNumber: table != null ? String(table) : "",
      name: saved?.name ?? "",
      whatsapp: saved?.whatsapp ? maskPhone(saved.whatsapp) : "",
      cep: saved?.address?.cep ? maskCep(saved.address.cep) : "",
      street: saved?.address?.street ?? "",
      number: saved?.address?.number ?? "",
      complement: saved?.address?.complement ?? "",
      neighborhood: saved?.address?.neighborhood ?? "",
      reference: saved?.address?.reference ?? "",
      zoneId: saved?.address?.zoneId && s.deliveryZones.some((z) => z.id === saved.address!.zoneId) ? saved.address.zoneId : "",
      paymentMethod: "",
      changeFor: "",
    },
  });
  const { register, handleSubmit, setValue, control, formState: { errors } } = form;
  const type = useWatch({ control, name: "type" });
  const zoneId = useWatch({ control, name: "zoneId" });
  const paymentMethod = useWatch({ control, name: "paymentMethod" }) as PaymentMethod | "";
  const cep = useWatch({ control, name: "cep" });

  const [submitting, setSubmitting] = useState<null | "app" | "whatsapp">(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [cepState, setCepState] = useState<"idle" | "loading" | "notfound" | "outside" | "error">("idle");

  const zone = s.deliveryZones.find((z) => z.id === zoneId);
  const fee = type === "delivery" ? zone?.feeCents ?? 0 : 0;
  const total = subtotalCents + fee - discountCents;
  const belowMin = subtotalCents < s.minOrderCents;

  // ViaCEP: preenche rua e tenta casar o bairro com as áreas de entrega
  useEffect(() => {
    const d = onlyDigits(cep);
    if (type !== "delivery" || d.length !== 8 || d === saved?.address?.cep) return;
    const ctrl = new AbortController();
    setCepState("loading");
    fetch(`https://viacep.com.br/ws/${d}/json/`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<{ erro?: boolean; logradouro?: string; bairro?: string }>)
      .then((data) => {
        if (data.erro) return setCepState("notfound");
        if (data.logradouro) setValue("street", data.logradouro, { shouldValidate: true });
        setValue("neighborhood", data.bairro ?? "");
        const match = s.deliveryZones.find((z) => normalize(z.neighborhood) === normalize(data.bairro ?? ""));
        if (match) {
          setValue("zoneId", match.id, { shouldValidate: true });
          setCepState("idle");
        } else {
          setValue("zoneId", "");
          setCepState("outside");
        }
      })
      .catch((e) => { if (e.name !== "AbortError") setCepState("error"); });
    return () => ctrl.abort();
  }, [cep, type, s.deliveryZones, setValue, saved]);

  const offlineLabel = type === "delivery" ? "na entrega" : type === "pickup" ? "na retirada" : "no local";
  const methods: { id: PaymentMethod; label: string; hint?: string; icon: typeof QrCode; online: boolean }[] = [
    ...(s.payments.pixOnline ? [{ id: "pix_online" as const, label: "Pix", hint: "Aprovação na hora, pelo app", icon: QrCode, online: true }] : []),
    ...(s.payments.cardOnline ? [{ id: "card_online" as const, label: "Cartão de crédito ou débito", hint: "Pague agora, com segurança", icon: CreditCard, online: true }] : []),
    ...(s.payments.cash ? [{ id: "cash" as const, label: `Dinheiro ${offlineLabel}`, icon: Banknote, online: false }] : []),
    ...(s.payments.cardMachine ? [{ id: "card_machine" as const, label: `Cartão ${offlineLabel} (maquininha)`, icon: CreditCard, online: false }] : []),
    ...(s.payments.pixOffline ? [{ id: "pix_offline" as const, label: `Pix ${offlineLabel}`, icon: Smartphone, online: false }] : []),
  ];

  async function submit(values: FormValues, origin: "app" | "whatsapp") {
    setServerError(null);
    if (origin === "whatsapp" && methods.find((m) => m.id === values.paymentMethod)?.online) {
      setServerError(`Para pedir pelo WhatsApp, escolha uma forma de pagamento ${offlineLabel}.`);
      return;
    }
    // Abre a aba do WhatsApp ainda no clique (evita bloqueio de pop-up); a URL é definida depois.
    const waWindow = origin === "whatsapp" ? window.open("", "_blank") : null;
    setSubmitting(origin);
    const payload: CreateOrderInput = {
      origin,
      type: values.type,
      tableNumber: values.type === "table" ? Number(values.tableNumber) : null,
      customer: { name: values.name.trim(), whatsapp: onlyDigits(values.whatsapp) },
      address:
        values.type === "delivery"
          ? { cep: values.cep, street: values.street, number: values.number, complement: values.complement, neighborhood: values.neighborhood, reference: values.reference, zoneId: values.zoneId }
          : null,
      paymentMethod: values.paymentMethod as PaymentMethod,
      changeForCents: values.paymentMethod === "cash" && values.changeFor.trim() ? parseBRL(values.changeFor) : null,
      couponCode,
      items: lines.map((l) => ({ productId: l.item.productId, quantity: l.item.quantity, note: l.item.note, selections: l.item.selections })),
    };
    try {
      const res = await api<{ publicCode: string; shortCode: string; whatsappUrl: string | null }>("/public/orders", { method: "POST", json: payload });
      saveCustomer({
        name: values.name.trim(),
        whatsapp: onlyDigits(values.whatsapp),
        address: values.type === "delivery"
          ? { cep: onlyDigits(values.cep), street: values.street, number: values.number, complement: values.complement, neighborhood: values.neighborhood, reference: values.reference, zoneId: values.zoneId }
          : getSavedCustomer()?.address,
      });
      addRecentOrder({ code: res.publicCode, shortCode: res.shortCode, createdAt: Date.now() });
      bag.clear();
      if (res.whatsappUrl) {
        if (waWindow) waWindow.location.href = res.whatsappUrl;
        else window.location.href = res.whatsappUrl;
      }
      navigate(`/pedido/${res.publicCode}`, { replace: true });
    } catch (e) {
      waWindow?.close();
      const msg = e instanceof ApiError ? e.message : "Não foi possível enviar o pedido. Verifique sua conexão.";
      setServerError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(null);
    }
  }

  const blocked = !s.status.open || hasIssues || belowMin;
  const onInvalid = () => {
    toast.error("Revise os campos destacados.");
    document.querySelector("[aria-invalid=true]")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <>
      <PageHeader title="Finalizar pedido" back="/sacola" />
      <form noValidate onSubmit={handleSubmit((v) => submit(v, "app"), onInvalid)} className="space-y-4 p-4 pb-48">
        {/* Tipo de pedido */}
        <Card className="p-4">
          <fieldset>
            <legend className="mb-3 text-lg font-bold">Como você quer receber?</legend>
            <div className="grid grid-cols-3 gap-2">
              {types.map((t) => {
                const Icon = TYPE_INFO[t].icon;
                return (
                  <label key={t} className={cn(
                    "flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-input border-2 p-2 text-center text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
                    type === t ? "border-primary bg-primary-soft text-primary-soft-foreground" : "border-border",
                  )}>
                    <input type="radio" value={t} {...register("type")} className="sr-only" />
                    <Icon className="size-6" aria-hidden />
                    {TYPE_INFO[t].label}
                  </label>
                );
              })}
            </div>
          </fieldset>
          {type === "pickup" && s.address && <p className="mt-3 text-sm text-muted-foreground">Retire em: {s.address}</p>}
          {type === "table" && (
            <div className="mt-3 space-y-1">
              <Label htmlFor="tableNumber">Mesa</Label>
              <Select id="tableNumber" {...register("tableNumber")} aria-invalid={!!errors.tableNumber}>
                <option value="">Escolha a mesa</option>
                {Array.from({ length: s.tableCount }, (_, i) => i + 1).map((n) => <option key={n} value={n}>Mesa {n}</option>)}
              </Select>
              <FieldError>{errors.tableNumber?.message}</FieldError>
            </div>
          )}
        </Card>

        {/* Dados */}
        <Card className="space-y-3 p-4">
          <h2 className="text-lg font-bold">Seus dados</h2>
          <div className="space-y-1">
            <Label htmlFor="name">Nome</Label>
            <Input id="name" autoComplete="name" {...register("name")} aria-invalid={!!errors.name} />
            <FieldError>{errors.name?.message}</FieldError>
          </div>
          <div className="space-y-1">
            <Label htmlFor="whatsapp">WhatsApp</Label>
            <Input
              id="whatsapp"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="(48) 99999-9999"
              {...register("whatsapp", { onChange: (e) => setValue("whatsapp", maskPhone(e.target.value)) })}
              aria-invalid={!!errors.whatsapp}
            />
            <FieldError>{errors.whatsapp?.message}</FieldError>
          </div>
          <p className="text-xs text-muted-foreground">Sem cadastro: seus dados ficam salvos só neste aparelho para a próxima compra.</p>
        </Card>

        {/* Endereço */}
        {type === "delivery" && (
          <Card className="space-y-3 p-4">
            <h2 className="text-lg font-bold">Endereço de entrega</h2>
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor="cep">CEP</Label>
                <Input
                  id="cep"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  placeholder="00000-000"
                  {...register("cep", { onChange: (e) => setValue("cep", maskCep(e.target.value)) })}
                  aria-invalid={!!errors.cep}
                />
              </div>
              {cepState === "loading" && <Loader2 className="mb-3 size-5 animate-spin text-muted-foreground" aria-label="Buscando CEP" />}
            </div>
            <FieldError>{errors.cep?.message}</FieldError>
            {cepState === "notfound" && <p className="text-sm text-warning">CEP não encontrado. Preencha o endereço manualmente.</p>}
            {cepState === "error" && <p className="text-sm text-warning">Não foi possível consultar o CEP. Preencha manualmente.</p>}
            <div className="space-y-1">
              <Label htmlFor="street">Rua</Label>
              <Input id="street" autoComplete="address-line1" {...register("street")} aria-invalid={!!errors.street} />
              <FieldError>{errors.street?.message}</FieldError>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="number">Número</Label>
                <Input id="number" inputMode="numeric" {...register("number")} aria-invalid={!!errors.number} />
                <FieldError>{errors.number?.message}</FieldError>
              </div>
              <div className="space-y-1">
                <Label htmlFor="complement">Complemento</Label>
                <Input id="complement" placeholder="Apto, bloco…" {...register("complement")} />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="zoneId">Bairro</Label>
              <Select id="zoneId" {...register("zoneId")} aria-invalid={!!errors.zoneId}>
                <option value="">Escolha o bairro</option>
                {s.deliveryZones.map((z) => <option key={z.id} value={z.id}>{z.neighborhood} — {formatBRL(z.feeCents)}</option>)}
              </Select>
              <FieldError>{errors.zoneId?.message}</FieldError>
              {cepState === "outside" && !zoneId && (
                <p role="alert" className="flex gap-2 rounded-input bg-warning-soft p-3 text-sm text-warning">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden />
                  Ainda não atendemos o bairro deste CEP. Se o seu bairro estiver na lista, escolha-o; senão, você pode retirar no balcão.
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="reference">Ponto de referência</Label>
              <Input id="reference" placeholder="Ex.: ao lado da padaria" {...register("reference")} />
            </div>
          </Card>
        )}

        {/* Pagamento */}
        <Card className="p-4">
          <fieldset>
            <legend className="mb-3 text-lg font-bold">Pagamento</legend>
            {methods.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma forma de pagamento disponível no momento.</p>
            ) : (
              <div className="space-y-4">
                {[true, false].map((online) => {
                  const group = methods.filter((m) => m.online === online);
                  if (!group.length) return null;
                  return (
                    <div key={String(online)} className="space-y-2">
                      <p className="text-sm font-semibold text-muted-foreground">{online ? "Pagar agora pelo app" : `Pagar ${offlineLabel}`}</p>
                      {group.map((m) => {
                        const Icon = m.icon;
                        return (
                          <label key={m.id} className={cn(
                            "flex min-h-14 cursor-pointer items-center gap-3 rounded-input border-2 px-4 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
                            paymentMethod === m.id ? "border-primary bg-primary-soft" : "border-border",
                          )}>
                            <input type="radio" value={m.id} {...register("paymentMethod")} className="sr-only" />
                            <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                            <span className="flex-1">
                              <span className="block font-medium">{m.label}</span>
                              {m.hint && <span className="block text-sm text-muted-foreground">{m.hint}</span>}
                            </span>
                            <span aria-hidden className={cn("size-5 rounded-pill border-2", paymentMethod === m.id ? "border-[6px] border-primary" : "border-input")} />
                          </label>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
            <FieldError>{errors.paymentMethod?.message}</FieldError>
            {paymentMethod === "cash" && (
              <div className="mt-3 space-y-1">
                <Label htmlFor="changeFor">Troco para quanto? (opcional)</Label>
                <Input id="changeFor" inputMode="decimal" placeholder="Ex.: 100,00" {...register("changeFor")} aria-invalid={!!errors.changeFor} />
                <FieldError>{errors.changeFor?.message}</FieldError>
              </div>
            )}
          </fieldset>
        </Card>

        {/* Resumo */}
        <Card className="space-y-2 p-4">
          <h2 className="text-lg font-bold">Resumo</h2>
          <ul className="space-y-1 text-sm">
            {lines.map((l) => (
              <li key={l.item.key} className="flex justify-between gap-3">
                <span>{l.item.quantity}x {l.name}</span>
                <span>{formatBRL(l.totalCents)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1 border-t pt-2">
            <Row label="Subtotal" value={formatBRL(subtotalCents)} />
            {type === "delivery" && <Row label={`Entrega${zone ? ` (${zone.neighborhood})` : ""}`} value={zone ? formatBRL(fee) : "Escolha o bairro"} muted={!zone} />}
            {discountCents > 0 && <Row label={`Desconto (${couponCode})`} value={`− ${formatBRL(discountCents)}`} accent />}
            <div className="border-t pt-2"><Row label="Total" value={formatBRL(total)} strong /></div>
          </div>
        </Card>

        {serverError && (
          <p role="alert" className="flex gap-2 rounded-card bg-danger-soft p-4 text-sm font-medium text-danger">
            <AlertTriangle className="size-5 shrink-0" aria-hidden /> {serverError}
          </p>
        )}
        {!s.status.open && (
          <p role="status" className="rounded-card bg-warning-soft p-4 text-sm text-warning">
            A loja está fechada agora. {s.status.nextOpening ?? ""} Seu pedido fica salvo na sacola.
          </p>
        )}
        {belowMin && <p role="status" className="rounded-card bg-warning-soft p-4 text-sm text-warning">O pedido mínimo é {formatBRL(s.minOrderCents)}.</p>}

        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-surface pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto max-w-2xl space-y-2 p-3">
            <Button type="submit" size="lg" className="w-full" disabled={blocked || !!submitting}>
              {submitting === "app" ? <Loader2 className="animate-spin" /> : null}
              {!s.status.open ? "Loja fechada" : `Finalizar pedido • ${formatBRL(total)}`}
            </Button>
            {s.payments.whatsapp && (
              <Button
                type="button"
                variant="whatsapp"
                className="w-full"
                disabled={blocked || !!submitting}
                onClick={handleSubmit((v) => submit(v, "whatsapp"), onInvalid)}
              >
                {submitting === "whatsapp" ? <Loader2 className="animate-spin" /> : <WhatsAppIcon className="size-5" />}
                Enviar pedido pelo WhatsApp
              </Button>
            )}
          </div>
        </div>
      </form>
    </>
  );
}
