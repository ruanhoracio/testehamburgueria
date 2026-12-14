import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatBRL, parseBRL } from "@shared/money";
import { formatDate } from "@shared/format";
import { api } from "@/lib/api";
import { toastError } from "@/lib/admin";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";

type Coupon = {
  id: string; code: string; type: "percent" | "fixed"; value: number; minOrderCents: number;
  validFrom: number | null; validUntil: number | null; maxUses: number | null; uses: number; active: boolean;
};

// Datas no fuso de São Paulo (sem horário de verão desde 2019)
const toDay = (ms: number | null) => (ms ? new Date(ms - 3 * 3600_000).toISOString().slice(0, 10) : "");
const fromDay = (d: string, end = false) => (d ? Date.parse(`${d}T${end ? "23:59:59" : "00:00:00"}-03:00`) : null);

function couponState(c: Coupon, now = Date.now()) {
  if (!c.active) return { label: "Inativo", variant: "neutral" as const };
  if (c.validUntil && now > c.validUntil) return { label: "Expirado", variant: "danger" as const };
  if (c.maxUses && c.uses >= c.maxUses) return { label: "Esgotado", variant: "danger" as const };
  if (c.validFrom && now < c.validFrom) return { label: "Agendado", variant: "info" as const };
  return { label: "Ativo", variant: "success" as const };
}

export function AdminCoupons() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Coupon | "new" | null>(null);
  const coupons = useQuery({ queryKey: ["admin-coupons"], queryFn: () => api<Coupon[]>("/admin/coupons") });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/coupons/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast.success("Cupom excluído"); qc.invalidateQueries({ queryKey: ["admin-coupons"] }); },
    onError: toastError,
  });

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-3 md:p-6">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold">Cupons</h1>
        <Button className="ml-auto" onClick={() => setEditing("new")}><Plus /> Novo cupom</Button>
      </div>
      {coupons.isLoading ? (
        <Skeleton className="h-60 w-full rounded-card" />
      ) : coupons.isError ? (
        <ErrorState onRetry={() => coupons.refetch()} />
      ) : !coupons.data?.length ? (
        <EmptyState icon={<Tag />} title="Nenhum cupom" description="Crie cupons de desconto percentual ou em reais." action={<Button onClick={() => setEditing("new")}><Plus /> Criar cupom</Button>} />
      ) : (
        <ul className="space-y-2">
          {coupons.data.map((c) => {
            const st = couponState(c);
            return (
              <li key={c.id}>
                <Card className="flex flex-wrap items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 font-mono text-lg font-bold">{c.code} <Badge variant={st.variant}>{st.label}</Badge></p>
                    <p className="text-sm text-muted-foreground">
                      {c.type === "percent" ? `${c.value}% de desconto` : `${formatBRL(c.value)} de desconto`}
                      {c.minOrderCents ? ` · mínimo ${formatBRL(c.minOrderCents)}` : ""}
                      {c.validUntil ? ` · até ${formatDate(c.validUntil)}` : ""}
                    </p>
                    <p className="text-sm text-muted-foreground">Usado {c.uses}{c.maxUses ? ` de ${c.maxUses}` : ""} vez(es)</p>
                  </div>
                  <Button variant="ghost" size="icon" aria-label={`Editar ${c.code}`} onClick={() => setEditing(c)}><Pencil /></Button>
                  <Button variant="ghost" size="icon" aria-label={`Excluir ${c.code}`} onClick={() => confirm(`Excluir o cupom ${c.code}?`) && remove.mutate(c.id)}><Trash2 /></Button>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <CouponForm coupon={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </main>
  );
}

const schema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, "Use de 3 a 30 letras, números, _ ou -"),
    type: z.enum(["percent", "fixed"]),
    value: z.string().min(1, "Informe o valor"),
    minOrder: z.string(),
    validFrom: z.string(),
    validUntil: z.string(),
    maxUses: z.string(),
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "percent") {
      const n = Number(v.value);
      if (!Number.isInteger(n) || n < 1 || n > 100) ctx.addIssue({ code: "custom", path: ["value"], message: "De 1 a 100%" });
    } else if (!parseBRL(v.value)) ctx.addIssue({ code: "custom", path: ["value"], message: "Valor inválido" });
    if (v.minOrder.trim() && parseBRL(v.minOrder) == null) ctx.addIssue({ code: "custom", path: ["minOrder"], message: "Valor inválido" });
    if (v.validFrom && v.validUntil && v.validFrom > v.validUntil) ctx.addIssue({ code: "custom", path: ["validUntil"], message: "Precisa ser depois do início" });
    if (v.maxUses.trim() && !(Number(v.maxUses) >= 1)) ctx.addIssue({ code: "custom", path: ["maxUses"], message: "Mínimo 1" });
  });

function CouponForm({ coupon, onClose }: { coupon: Coupon | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { register, handleSubmit, control, watch, formState: { errors, isSubmitting } } = useForm<z.input<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: coupon?.code ?? "",
      type: coupon?.type ?? "percent",
      value: coupon ? (coupon.type === "percent" ? String(coupon.value) : (coupon.value / 100).toFixed(2).replace(".", ",")) : "",
      minOrder: coupon?.minOrderCents ? (coupon.minOrderCents / 100).toFixed(2).replace(".", ",") : "",
      validFrom: toDay(coupon?.validFrom ?? null),
      validUntil: toDay(coupon?.validUntil ?? null),
      maxUses: coupon?.maxUses ? String(coupon.maxUses) : "",
      active: coupon?.active ?? true,
    },
  });
  const type = watch("type");

  async function onSubmit(raw: z.input<typeof schema>) {
    const v = schema.parse(raw);
    const body = {
      code: v.code,
      type: v.type,
      value: v.type === "percent" ? Number(v.value) : parseBRL(v.value)!,
      minOrderCents: v.minOrder.trim() ? parseBRL(v.minOrder)! : 0,
      validFrom: fromDay(v.validFrom),
      validUntil: fromDay(v.validUntil, true),
      maxUses: v.maxUses.trim() ? Number(v.maxUses) : null,
      active: v.active,
    };
    try {
      if (coupon) await api(`/admin/coupons/${coupon.id}`, { method: "PUT", json: body });
      else await api("/admin/coupons", { method: "POST", json: body });
      toast.success("Cupom salvo");
      qc.invalidateQueries({ queryKey: ["admin-coupons"] });
      onClose();
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={coupon ? "Editar cupom" : "Novo cupom"}
      description="O desconto vale sobre o subtotal dos itens (não inclui a taxa de entrega)."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" form="coupon-form" disabled={isSubmitting}>Salvar</Button></>}
    >
      <form id="coupon-form" noValidate onSubmit={handleSubmit(onSubmit)} className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="c-code">Código</Label>
          <Input id="c-code" className="font-mono uppercase" autoCapitalize="characters" {...register("code")} aria-invalid={!!errors.code} />
          <FieldError>{errors.code?.message}</FieldError>
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-type">Tipo</Label>
          <Select id="c-type" {...register("type")}>
            <option value="percent">Percentual (%)</option>
            <option value="fixed">Valor fixo (R$)</option>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-value">{type === "percent" ? "Desconto (%)" : "Desconto (R$)"}</Label>
          <Input id="c-value" inputMode={type === "percent" ? "numeric" : "decimal"} {...register("value")} aria-invalid={!!errors.value} />
          <FieldError>{errors.value?.message}</FieldError>
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-min">Pedido mínimo (R$, opcional)</Label>
          <Input id="c-min" inputMode="decimal" {...register("minOrder")} aria-invalid={!!errors.minOrder} />
          <FieldError>{errors.minOrder?.message}</FieldError>
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-max">Limite de usos (opcional)</Label>
          <Input id="c-max" type="number" min={1} {...register("maxUses")} aria-invalid={!!errors.maxUses} />
          <FieldError>{errors.maxUses?.message}</FieldError>
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-from">Válido a partir de</Label>
          <Input id="c-from" type="date" {...register("validFrom")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="c-until">Válido até</Label>
          <Input id="c-until" type="date" {...register("validUntil")} aria-invalid={!!errors.validUntil} />
          <FieldError>{errors.validUntil?.message}</FieldError>
        </div>
        <Controller control={control} name="active" render={({ field }) => (
          <label className="flex items-center gap-2 font-medium sm:col-span-2"><Switch checked={field.value} onCheckedChange={field.onChange} label="Ativo" /> Ativo</label>
        )} />
      </form>
    </Modal>
  );
}
