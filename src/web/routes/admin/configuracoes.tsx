import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useFieldArray, useForm, Controller, type Control, type UseFormRegister } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { parseBRL } from "@shared/money";
import { onlyDigits, formatPhone } from "@shared/format";
import { WEEKDAYS } from "@shared/hours";
import { api } from "@/lib/api";
import { toastError, useAdminSettings, type AdminSettings } from "@/lib/admin";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { ImageField } from "@/components/admin/image-field";

const money = (c: number) => (c / 100).toFixed(2).replace(".", ",");
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

const schema = z.object({
  name: z.string().trim().min(2, "Informe o nome"),
  description: z.string().max(160),
  address: z.string().max(160),
  logo: z.object({ key: z.string(), url: z.string() }).nullable(),
  whatsapp: z.string().refine((v) => [10, 11, 12, 13].includes(onlyDigits(v).length), "WhatsApp inválido"),
  hours: z.array(z.object({ day: z.string(), shifts: z.array(z.object({ open: z.string().regex(HHMM, "HH:MM"), close: z.string().regex(HHMM, "HH:MM") })) })),
  prepMinutes: z.coerce.number().int().min(1).max(300),
  deliveryMinutes: z.coerce.number().int().min(1).max(300),
  minOrder: z.string().refine((v) => !v.trim() || parseBRL(v) != null, "Valor inválido"),
  lateAfterMinutes: z.coerce.number().int().min(5).max(300),
  payPixOnline: z.boolean(), payCardOnline: z.boolean(), payCash: z.boolean(), payCardMachine: z.boolean(), payPixOffline: z.boolean(), payWhatsapp: z.boolean(),
  typeDelivery: z.boolean(), typePickup: z.boolean(), typeTable: z.boolean(),
  tableCount: z.coerce.number().int().min(0).max(500),
  autoPrint: z.boolean(),
  zones: z.array(z.object({ id: z.string().nullable(), neighborhood: z.string().trim().min(2, "Informe o bairro"), fee: z.string().refine((v) => parseBRL(v || "0") != null, "Valor inválido"), active: z.boolean() })),
});
type Form = z.input<typeof schema>;

function toForm(s: AdminSettings): Form {
  return {
    name: s.name, description: s.description, address: s.address,
    logo: s.logoKey ? { key: s.logoKey, url: s.logoUrl! } : null,
    whatsapp: s.whatsapp,
    hours: [1, 2, 3, 4, 5, 6, 0].map((d) => ({ day: String(d), shifts: s.hours[String(d)] ?? [] })),
    prepMinutes: s.prepMinutes, deliveryMinutes: s.deliveryMinutes, minOrder: money(s.minOrderCents), lateAfterMinutes: s.lateAfterMinutes,
    payPixOnline: s.payPixOnline, payCardOnline: s.payCardOnline, payCash: s.payCash, payCardMachine: s.payCardMachine, payPixOffline: s.payPixOffline, payWhatsapp: s.payWhatsapp,
    typeDelivery: s.typeDelivery, typePickup: s.typePickup, typeTable: s.typeTable, tableCount: s.tableCount, autoPrint: s.autoPrint,
    zones: s.zones.map((z) => ({ id: z.id, neighborhood: z.neighborhood, fee: money(z.feeCents), active: z.active })),
  };
}

export function AdminSettingsPage() {
  const settings = useAdminSettings();
  if (settings.isLoading) return <main className="space-y-3 p-6">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-60 w-full rounded-card" />)}</main>;
  if (settings.isError || !settings.data) return <ErrorState onRetry={() => settings.refetch()} />;
  return <SettingsForm s={settings.data} />;
}

function SettingsForm({ s }: { s: AdminSettings }) {
  const qc = useQueryClient();
  const form = useForm<Form>({ resolver: zodResolver(schema), defaultValues: toForm(s) });
  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = form;
  const zones = useFieldArray({ control, name: "zones" });

  // Avisa antes de sair com alterações não salvas
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (isDirty) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [isDirty]);

  async function onSubmit(raw: Form) {
    const v = schema.parse(raw);
    const wa = onlyDigits(v.whatsapp);
    try {
      await api("/admin/settings", {
        method: "PUT",
        json: {
          name: v.name, description: v.description, address: v.address, logoKey: v.logo?.key ?? null,
          whatsapp: wa.length <= 11 ? `55${wa}` : wa,
          hours: Object.fromEntries(v.hours.map((h) => [h.day, h.shifts])),
          prepMinutes: v.prepMinutes, deliveryMinutes: v.deliveryMinutes, minOrderCents: parseBRL(v.minOrder || "0") ?? 0, lateAfterMinutes: v.lateAfterMinutes,
          payPixOnline: v.payPixOnline, payCardOnline: v.payCardOnline, payCash: v.payCash, payCardMachine: v.payCardMachine, payPixOffline: v.payPixOffline, payWhatsapp: v.payWhatsapp,
          typeDelivery: v.typeDelivery, typePickup: v.typePickup, typeTable: v.typeTable, tableCount: v.tableCount, autoPrint: v.autoPrint,
        },
      });
      await api("/admin/settings/zones", { method: "PUT", json: { zones: v.zones.map((z) => ({ id: z.id, neighborhood: z.neighborhood, feeCents: parseBRL(z.fee || "0") ?? 0, active: z.active })) } });
      toast.success("Configurações salvas");
      const fresh = await qc.fetchQuery({ queryKey: ["admin-settings"], queryFn: () => api<AdminSettings>("/admin/settings") });
      reset(toForm(fresh));
      qc.invalidateQueries({ queryKey: ["store"] });
    } catch (e) {
      toastError(e);
    }
  }

  const toggle = (name: keyof Form, label: string, hint?: string) => (
    <Controller control={control} name={name} render={({ field }) => (
      <label className="flex items-center justify-between gap-3 py-1">
        <span><span className="block font-medium">{label}</span>{hint && <span className="block text-sm text-muted-foreground">{hint}</span>}</span>
        <Switch checked={!!field.value} onCheckedChange={field.onChange} label={label} />
      </label>
    )} />
  );

  return (
    <main className="p-3 md:p-6">
      <form noValidate onSubmit={handleSubmit(onSubmit, () => toast.error("Revise os campos destacados."))} className="mx-auto max-w-3xl space-y-4 pb-24">
        <h1 className="text-2xl font-bold">Configurações da loja</h1>

        <Card className="space-y-3 p-5">
          <h2 className="text-lg font-bold">Loja</h2>
          <Controller control={control} name="logo" render={({ field }) => <ImageField label="Logo" url={field.value?.url ?? null} onChange={field.onChange} maxSide={512} />} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="s-name">Nome</Label><Input id="s-name" {...register("name")} aria-invalid={!!errors.name} /><FieldError>{errors.name?.message}</FieldError></div>
            <div className="space-y-1">
              <Label htmlFor="s-wa">WhatsApp para pedidos</Label>
              <Input id="s-wa" inputMode="numeric" placeholder="5548999999999" {...register("whatsapp")} aria-invalid={!!errors.whatsapp} />
              <p className="text-xs text-muted-foreground">Com DDI e DDD. Atual: {formatPhone(s.whatsapp)}</p>
              <FieldError>{errors.whatsapp?.message}</FieldError>
            </div>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="s-desc">Descrição curta</Label><Input id="s-desc" maxLength={160} {...register("description")} /></div>
            <div className="space-y-1 sm:col-span-2"><Label htmlFor="s-addr">Endereço (exibido para retirada)</Label><Textarea id="s-addr" rows={2} maxLength={160} {...register("address")} /></div>
          </div>
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="text-lg font-bold">Horário de funcionamento</h2>
          <p className="text-sm text-muted-foreground">Fuso de São Paulo. Um turno que fecha depois da meia-noite (ex.: 18:00–02:00) é aceito. Dia sem turno = fechado.</p>
          <div className="divide-y">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => <DayRow key={i} index={i} control={control} register={register} />)}
          </div>
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="text-lg font-bold">Operação</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="s-prep">Tempo de preparo (min)</Label><Input id="s-prep" type="number" {...register("prepMinutes")} /></div>
            <div className="space-y-1"><Label htmlFor="s-deliv">Tempo de entrega total (min)</Label><Input id="s-deliv" type="number" {...register("deliveryMinutes")} /></div>
            <div className="space-y-1"><Label htmlFor="s-min">Pedido mínimo (R$)</Label><Input id="s-min" inputMode="decimal" {...register("minOrder")} aria-invalid={!!errors.minOrder} /><FieldError>{errors.minOrder?.message}</FieldError></div>
            <div className="space-y-1"><Label htmlFor="s-late">Alerta de atraso após (min)</Label><Input id="s-late" type="number" {...register("lateAfterMinutes")} /></div>
          </div>
          <div className="divide-y">
            {toggle("typeDelivery", "Entrega")}
            {toggle("typePickup", "Retirada no balcão")}
            {toggle("typeTable", "Consumo no local (mesa)")}
          </div>
          <div className="space-y-1 sm:w-1/2"><Label htmlFor="s-tables">Quantidade de mesas</Label><Input id="s-tables" type="number" {...register("tableCount")} /></div>
          <div className="divide-y border-t pt-2">{toggle("autoPrint", "Imprimir comanda ao aceitar", "Abre a impressão automaticamente quando um pedido vai para \"Em preparo\".")}</div>
        </Card>

        <Card className="space-y-2 p-5">
          <h2 className="text-lg font-bold">Formas de pagamento</h2>
          <div className="divide-y">
            {toggle("payPixOnline", "Pix online", "QR code no app, confirmação automática.")}
            {toggle("payCardOnline", "Cartão online", "Crédito/débito pelo formulário seguro do Mercado Pago.")}
            {toggle("payCash", "Dinheiro na entrega/retirada")}
            {toggle("payCardMachine", "Maquininha na entrega/retirada")}
            {toggle("payPixOffline", "Pix na entrega/retirada")}
            {toggle("payWhatsapp", "Pedido pelo WhatsApp", "Mostra o botão \"Enviar pedido pelo WhatsApp\" no checkout.")}
          </div>
          <p className="text-xs text-muted-foreground">As credenciais do Mercado Pago ficam só nas variáveis de ambiente do servidor (veja o README).</p>
          {errors.root && <FieldError>{errors.root.message}</FieldError>}
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="text-lg font-bold">Taxas de entrega por bairro</h2>
          {zones.fields.length === 0 && <p className="text-sm text-muted-foreground">Nenhum bairro cadastrado: a entrega não poderá ser escolhida.</p>}
          <div className="space-y-2">
            {zones.fields.map((f, i) => (
              <div key={f.id} className="flex items-start gap-2">
                <div className="flex-1"><Input aria-label={`Bairro ${i + 1}`} placeholder="Bairro" {...register(`zones.${i}.neighborhood`)} aria-invalid={!!errors.zones?.[i]?.neighborhood} /></div>
                <div className="w-28"><Input aria-label={`Taxa do bairro ${i + 1}`} inputMode="decimal" placeholder="R$" {...register(`zones.${i}.fee`)} aria-invalid={!!errors.zones?.[i]?.fee} /></div>
                <Controller control={control} name={`zones.${i}.active`} render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} label={`Bairro ${i + 1} ativo`} />} />
                <Button type="button" variant="ghost" size="icon" aria-label="Remover bairro" onClick={() => zones.remove(i)}><Trash2 /></Button>
              </div>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => zones.append({ id: null, neighborhood: "", fee: "", active: true })}><Plus /> Adicionar bairro</Button>
        </Card>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-surface/95 backdrop-blur md:left-60">
          <div className="mx-auto flex max-w-3xl items-center justify-end gap-3 p-3">
            {isDirty && <span className="text-sm text-muted-foreground">Alterações não salvas</span>}
            <Button type="button" variant="ghost" disabled={!isDirty} onClick={() => reset(toForm(s))}>Descartar</Button>
            <Button type="submit" disabled={isSubmitting || !isDirty}>Salvar configurações</Button>
          </div>
        </div>
      </form>
    </main>
  );
}

function DayRow({ index, control, register }: { index: number; control: Control<Form>; register: UseFormRegister<Form> }) {
  const shifts = useFieldArray({ control, name: `hours.${index}.shifts` });
  const dayNum = [1, 2, 3, 4, 5, 6, 0][index];
  return (
    <div className="flex flex-wrap items-center gap-2 py-2">
      <span className="w-24 font-medium">{WEEKDAYS[dayNum]}</span>
      {shifts.fields.length === 0 && <span className="text-sm text-muted-foreground">Fechado</span>}
      {shifts.fields.map((f, j) => (
        <span key={f.id} className="flex items-center gap-1">
          <Input type="time" aria-label={`${WEEKDAYS[dayNum]} turno ${j + 1} abre`} className="w-28" {...register(`hours.${index}.shifts.${j}.open`)} />
          <span aria-hidden>–</span>
          <Input type="time" aria-label={`${WEEKDAYS[dayNum]} turno ${j + 1} fecha`} className="w-28" {...register(`hours.${index}.shifts.${j}.close`)} />
          <Button type="button" variant="ghost" size="icon" aria-label="Remover turno" onClick={() => shifts.remove(j)}><Trash2 /></Button>
        </span>
      ))}
      {shifts.fields.length < 4 && (
        <Button type="button" variant="ghost" size="sm" onClick={() => shifts.append({ open: "18:00", close: "23:30" })}><Plus /> Turno</Button>
      )}
    </div>
  );
}
