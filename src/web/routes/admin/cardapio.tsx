import { useMemo, useState } from "react";
import { useOutletContext } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, Copy, GripVertical, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatBRL, parseBRL } from "@shared/money";
import { groupHint } from "@shared/pricing";
import { api } from "@/lib/api";
import { toastError } from "@/lib/admin";
import { normalize } from "@/lib/text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Select, Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { ProductImage } from "@/components/store/product-image";
import { ImageField } from "@/components/admin/image-field";
import type { AdminOutletContext } from "./layout";

type Category = { id: string; name: string; sort: number; active: boolean; productCount: number };
type Product = {
  id: string; categoryId: string; name: string; description: string; priceCents: number; promoPriceCents: number | null;
  imageKey: string | null; imageUrl: string | null; featured: boolean; available: boolean; sort: number; groupIds: string[];
};
type GroupItem = { id: string; groupId: string; name: string; priceCents: number; available: boolean; sort: number };
type Group = { id: string; name: string; required: boolean; min: number; max: number; items: GroupItem[]; productCount: number };
type Catalog = { categories: Category[]; products: Product[]; groups: Group[] };

const KEY = ["admin-catalog"];
const useCatalog = () => useQuery({ queryKey: KEY, queryFn: () => api<Catalog>("/admin/catalog") });

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: KEY });
    qc.invalidateQueries({ queryKey: ["menu"] });
  };
}

export function AdminMenu() {
  const { me } = useOutletContext<AdminOutletContext>();
  const isAdmin = me.role === "admin";
  const [tab, setTab] = useState<"products" | "categories" | "groups">("products");
  const catalog = useCatalog();

  return (
    <main className="space-y-4 p-3 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Cardápio</h1>
        <div className="ml-auto">
          <Tabs label="Seções do cardápio" value={tab} onChange={setTab} items={[["products", "Produtos"], ["categories", "Categorias"], ["groups", "Grupos de opções"]]} />
        </div>
      </div>
      {!isAdmin && <p className="rounded-card bg-info-soft p-3 text-sm text-info">Como atendente, você pode marcar produtos e opções como esgotados. Preços e cadastro são alterados pelo administrador.</p>}
      {catalog.isLoading ? (
        <div className="space-y-2">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-20 w-full rounded-card" />)}</div>
      ) : catalog.isError || !catalog.data ? (
        <ErrorState onRetry={() => catalog.refetch()} />
      ) : tab === "products" ? (
        <ProductsTab data={catalog.data} isAdmin={isAdmin} />
      ) : tab === "categories" ? (
        <CategoriesTab data={catalog.data} isAdmin={isAdmin} />
      ) : (
        <GroupsTab data={catalog.data} isAdmin={isAdmin} />
      )}
    </main>
  );
}

// ================================================================= Produtos

function ProductsTab({ data, isAdmin }: { data: Catalog; isAdmin: boolean }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const invalidate = useInvalidate();
  const qc = useQueryClient();

  const toggle = useMutation({
    mutationFn: ({ id, available }: { id: string; available: boolean }) => api(`/admin/catalog/products/${id}/availability`, { method: "PATCH", json: { available } }),
    onMutate: async ({ id, available }) => {
      // Atualização otimista: o toggle responde na hora
      await qc.cancelQueries({ queryKey: KEY });
      const prev = qc.getQueryData<Catalog>(KEY);
      qc.setQueryData<Catalog>(KEY, (d) => d && { ...d, products: d.products.map((p) => (p.id === id ? { ...p, available } : p)) });
      return { prev };
    },
    onError: (e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(KEY, ctx.prev); toastError(e); },
    onSettled: invalidate,
  });
  const duplicate = useMutation({
    mutationFn: (id: string) => api(`/admin/catalog/products/${id}/duplicate`, { method: "POST" }),
    onSuccess: () => { toast.success("Produto duplicado (criado como esgotado para você revisar)"); invalidate(); },
    onError: toastError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/catalog/products/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast.success("Produto excluído"); setDeleting(null); invalidate(); },
    onError: toastError,
  });

  const catName = new Map(data.categories.map((c) => [c.id, c.name]));
  const list = data.products.filter((p) => (!cat || p.categoryId === cat) && (!q || normalize(p.name).includes(normalize(q))));
  const sorted = [...list].sort((a, b) => {
    const ca = data.categories.findIndex((c) => c.id === a.categoryId);
    const cb = data.categories.findIndex((c) => c.id === b.categoryId);
    return ca - cb || a.sort - b.sort;
  });

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto" className="pl-10" aria-label="Buscar produto" />
        </div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-auto min-w-48" aria-label="Filtrar por categoria">
          <option value="">Todas as categorias</option>
          {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        {isAdmin && <Button onClick={() => setEditing("new")} disabled={!data.categories.length}><Plus /> Novo produto</Button>}
      </div>

      {sorted.length === 0 ? (
        <EmptyState title={data.products.length ? "Nenhum produto encontrado" : "Nenhum produto cadastrado"} description={data.categories.length ? undefined : "Crie uma categoria primeiro."} />
      ) : (
        <ul className="space-y-2">
          {sorted.map((p) => (
            <li key={p.id}>
              <Card className="flex items-center gap-3 p-3">
                <ProductImage src={p.imageUrl} muted={!p.available} className="size-14 shrink-0 rounded-input" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-semibold">
                    {p.name} {p.featured && <Star className="size-4 shrink-0 fill-current text-warning" aria-label="Destaque" />}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {catName.get(p.categoryId)} ·{" "}
                    {p.promoPriceCents ? <><s>{formatBRL(p.priceCents)}</s> <span className="font-semibold text-success">{formatBRL(p.promoPriceCents)}</span></> : formatBRL(p.priceCents)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <span className={`hidden text-sm sm:inline ${p.available ? "text-success" : "text-muted-foreground"}`}>{p.available ? "Disponível" : "Esgotado"}</span>
                  <Switch checked={p.available} onCheckedChange={(v) => toggle.mutate({ id: p.id, available: v })} label={`${p.name} disponível`} />
                </div>
                {isAdmin && (
                  <div className="flex">
                    <Button variant="ghost" size="icon" aria-label={`Editar ${p.name}`} onClick={() => setEditing(p)}><Pencil /></Button>
                    <Button variant="ghost" size="icon" aria-label={`Duplicar ${p.name}`} onClick={() => duplicate.mutate(p.id)} disabled={duplicate.isPending}><Copy /></Button>
                    <Button variant="ghost" size="icon" aria-label={`Excluir ${p.name}`} onClick={() => setDeleting(p)}><Trash2 /></Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {editing && <ProductForm product={editing === "new" ? null : editing} data={data} defaultCategory={cat} onClose={() => setEditing(null)} />}
      <Modal
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Excluir produto?"
        description={deleting ? `"${deleting.name}" sairá do cardápio. Pedidos antigos não são afetados.` : undefined}
        footer={<><Button variant="ghost" onClick={() => setDeleting(null)}>Cancelar</Button><Button variant="danger" disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>Excluir</Button></>}
      >
        <p className="text-sm text-muted-foreground">Dica: para tirar do ar temporariamente, use o botão de disponível/esgotado.</p>
      </Modal>
    </>
  );
}

const moneyStr = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2).replace(".", ","));

const productSchema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome"),
    description: z.string().max(400),
    categoryId: z.string().min(1, "Escolha a categoria"),
    price: z.string().refine((v) => (parseBRL(v) ?? 0) > 0, "Informe o preço"),
    promo: z.string().refine((v) => !v.trim() || (parseBRL(v) ?? 0) > 0, "Valor inválido"),
    featured: z.boolean(),
    available: z.boolean(),
    sort: z.string(),
    groupIds: z.array(z.string()),
    image: z.object({ key: z.string(), url: z.string() }).nullable(),
  })
  .refine((v) => !v.promo.trim() || (parseBRL(v.promo) ?? 0) < (parseBRL(v.price) ?? 0), { message: "Precisa ser menor que o preço normal", path: ["promo"] });

function ProductForm({ product, data, defaultCategory, onClose }: { product: Product | null; data: Catalog; defaultCategory: string; onClose: () => void }) {
  const invalidate = useInvalidate();
  const { register, handleSubmit, control, watch, setValue, formState: { errors, isSubmitting } } = useForm<z.infer<typeof productSchema>>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: product?.name ?? "",
      description: product?.description ?? "",
      categoryId: product?.categoryId ?? defaultCategory ?? data.categories[0]?.id ?? "",
      price: moneyStr(product?.priceCents),
      promo: moneyStr(product?.promoPriceCents),
      featured: product?.featured ?? false,
      available: product?.available ?? true,
      sort: String(product?.sort ?? data.products.length),
      groupIds: product?.groupIds ?? [],
      image: product?.imageKey ? { key: product.imageKey, url: product.imageUrl! } : null,
    },
  });
  const groupIds = watch("groupIds");
  const image = watch("image");

  const move = (i: number, d: -1 | 1) => {
    const arr = [...groupIds];
    const j = i + d;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    setValue("groupIds", arr);
  };

  async function onSubmit(v: z.infer<typeof productSchema>) {
    const body = {
      name: v.name,
      description: v.description,
      categoryId: v.categoryId,
      priceCents: parseBRL(v.price)!,
      promoPriceCents: v.promo.trim() ? parseBRL(v.promo) : null,
      featured: v.featured,
      available: v.available,
      sort: Number(v.sort) || 0,
      groupIds: v.groupIds,
      imageKey: v.image?.key ?? null,
    };
    try {
      if (product) await api(`/admin/catalog/products/${product.id}`, { method: "PUT", json: body });
      else await api("/admin/catalog/products", { method: "POST", json: body });
      toast.success(product ? "Produto atualizado" : "Produto criado");
      invalidate();
      onClose();
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={product ? "Editar produto" : "Novo produto"}
      className="max-w-2xl"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button form="product-form" type="submit" disabled={isSubmitting}>Salvar</Button></>}
    >
      <form id="product-form" noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Controller control={control} name="image" render={({ field }) => <ImageField url={field.value?.url ?? null} onChange={field.onChange} />} />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="p-name">Nome</Label>
            <Input id="p-name" {...register("name")} aria-invalid={!!errors.name} />
            <FieldError>{errors.name?.message}</FieldError>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="p-desc">Descrição</Label>
            <Textarea id="p-desc" rows={3} maxLength={400} {...register("description")} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="p-cat">Categoria</Label>
            <Select id="p-cat" {...register("categoryId")} aria-invalid={!!errors.categoryId}>
              {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? "" : " (inativa)"}</option>)}
            </Select>
            <FieldError>{errors.categoryId?.message}</FieldError>
          </div>
          <div className="space-y-1">
            <Label htmlFor="p-sort">Ordem</Label>
            <Input id="p-sort" type="number" min={0} {...register("sort")} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="p-price">Preço (R$)</Label>
            <Input id="p-price" inputMode="decimal" placeholder="29,90" {...register("price")} aria-invalid={!!errors.price} />
            <FieldError>{errors.price?.message}</FieldError>
          </div>
          <div className="space-y-1">
            <Label htmlFor="p-promo">Preço promocional (opcional)</Label>
            <Input id="p-promo" inputMode="decimal" placeholder="—" {...register("promo")} aria-invalid={!!errors.promo} />
            <FieldError>{errors.promo?.message}</FieldError>
          </div>
        </div>
        <div className="flex flex-wrap gap-6">
          <Controller control={control} name="featured" render={({ field }) => (
            <label className="flex items-center gap-2"><Switch checked={field.value} onCheckedChange={field.onChange} label="Destaque" /> Destaque no topo do cardápio</label>
          )} />
          <Controller control={control} name="available" render={({ field }) => (
            <label className="flex items-center gap-2"><Switch checked={field.value} onCheckedChange={field.onChange} label="Disponível" /> Disponível</label>
          )} />
        </div>

        <fieldset className="space-y-2">
          <legend className="font-semibold">Grupos de opções</legend>
          {data.groups.length === 0 && <p className="text-sm text-muted-foreground">Nenhum grupo criado ainda (aba "Grupos de opções").</p>}
          {groupIds.length > 0 && (
            <ol className="space-y-1">
              {groupIds.map((gid, i) => {
                const g = data.groups.find((x) => x.id === gid);
                if (!g) return null;
                return (
                  <li key={gid} className="flex items-center gap-2 rounded-input border px-3 py-1">
                    <span className="flex-1 text-sm"><strong>{i + 1}.</strong> {g.name} <span className="text-muted-foreground">· {groupHint(g)}</span></span>
                    <Button type="button" variant="ghost" size="icon" aria-label="Subir" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp /></Button>
                    <Button type="button" variant="ghost" size="icon" aria-label="Descer" onClick={() => move(i, 1)} disabled={i === groupIds.length - 1}><ArrowDown /></Button>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${g.name}`} onClick={() => setValue("groupIds", groupIds.filter((x) => x !== gid))}><Trash2 /></Button>
                  </li>
                );
              })}
            </ol>
          )}
          {data.groups.some((g) => !groupIds.includes(g.id)) && (
            <Select aria-label="Adicionar grupo" value="" onChange={(e) => e.target.value && setValue("groupIds", [...groupIds, e.target.value])}>
              <option value="">+ Adicionar grupo de opções…</option>
              {data.groups.filter((g) => !groupIds.includes(g.id)).map((g) => <option key={g.id} value={g.id}>{g.name} ({groupHint(g)})</option>)}
            </Select>
          )}
        </fieldset>
        {image === undefined && null}
      </form>
    </Modal>
  );
}

// ================================================================= Categorias

function SortableCategory({ c, isAdmin, onRename, onToggle, onDelete }: { c: Category; isAdmin: boolean; onRename: () => void; onToggle: (v: boolean) => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: c.id, disabled: !isAdmin });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={isDragging ? "relative z-10 opacity-80" : ""}>
      <Card className="flex items-center gap-2 p-2">
        {isAdmin && (
          <button type="button" {...attributes} {...listeners} aria-label={`Arrastar ${c.name}`} className="flex size-11 cursor-grab touch-none items-center justify-center rounded-input text-muted-foreground hover:bg-muted active:cursor-grabbing">
            <GripVertical className="size-5" />
          </button>
        )}
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate font-semibold">{c.name}</p>
          <p className="text-sm text-muted-foreground">{c.productCount} produto(s){c.active ? "" : " · oculta no cardápio"}</p>
        </div>
        {isAdmin && (
          <>
            <Switch checked={c.active} onCheckedChange={onToggle} label={`Categoria ${c.name} ativa`} />
            <Button variant="ghost" size="icon" aria-label={`Renomear ${c.name}`} onClick={onRename}><Pencil /></Button>
            <Button variant="ghost" size="icon" aria-label={`Excluir ${c.name}`} onClick={onDelete}><Trash2 /></Button>
          </>
        )}
      </Card>
    </li>
  );
}

function CategoriesTab({ data, isAdmin }: { data: Catalog; isAdmin: boolean }) {
  const invalidate = useInvalidate();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [name, setName] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = useMemo(() => data.categories.map((c) => c.id), [data.categories]);

  async function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const next = arrayMove(ids, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
    qc.setQueryData<Catalog>(KEY, (d) => d && { ...d, categories: next.map((id) => d.categories.find((c) => c.id === id)!) });
    try {
      await api("/admin/catalog/categories/reorder", { method: "POST", json: { ids: next } });
      toast.success("Ordem salva");
    } catch (err) {
      toastError(err);
    } finally {
      invalidate();
    }
  }

  const patch = async (id: string, body: object) => {
    try { await api(`/admin/catalog/categories/${id}`, { method: "PATCH", json: body }); invalidate(); } catch (e) { toastError(e); }
  };

  async function save() {
    if (name.trim().length < 2) return toast.error("Informe o nome da categoria.");
    try {
      if (editing === "new") await api("/admin/catalog/categories", { method: "POST", json: { name: name.trim() } });
      else if (editing) await api(`/admin/catalog/categories/${editing.id}`, { method: "PATCH", json: { name: name.trim() } });
      setEditing(null);
      invalidate();
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">{isAdmin ? "Arraste pela alça para reordenar (no teclado: espaço + setas)." : "Ordem das categorias no cardápio."}</p>
        {isAdmin && <Button className="ml-auto" onClick={() => { setName(""); setEditing("new"); }}><Plus /> Nova categoria</Button>}
      </div>
      {data.categories.length === 0 ? (
        <EmptyState title="Nenhuma categoria" description="Crie categorias como Burgers, Bebidas, Sobremesas." />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul className="max-w-2xl space-y-2">
              {data.categories.map((c) => (
                <SortableCategory
                  key={c.id}
                  c={c}
                  isAdmin={isAdmin}
                  onRename={() => { setName(c.name); setEditing(c); }}
                  onToggle={(v) => patch(c.id, { active: v })}
                  onDelete={async () => {
                    if (!confirm(`Excluir a categoria "${c.name}"?`)) return;
                    try { await api(`/admin/catalog/categories/${c.id}`, { method: "DELETE" }); invalidate(); } catch (e) { toastError(e); }
                  }}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
      <Modal
        open={!!editing}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editing === "new" ? "Nova categoria" : "Renomear categoria"}
        footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button><Button onClick={save}>Salvar</Button></>}
      >
        <Label htmlFor="cat-name">Nome</Label>
        <Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus onKeyDown={(e) => e.key === "Enter" && save()} />
      </Modal>
    </>
  );
}

// ================================================================= Grupos de opções

const groupSchema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome"),
    required: z.boolean(),
    min: z.string(),
    max: z.string(),
    items: z.array(z.object({ id: z.string().nullable(), name: z.string().trim().min(1, "Informe o nome"), price: z.string(), available: z.boolean() })).min(1, "Adicione pelo menos um item"),
  })
  .superRefine((v, ctx) => {
    const min = Number(v.min), max = Number(v.max);
    if (!Number.isInteger(max) || max < 1) ctx.addIssue({ code: "custom", path: ["max"], message: "Máximo deve ser 1 ou mais" });
    if (!Number.isInteger(min) || min < 0) ctx.addIssue({ code: "custom", path: ["min"], message: "Mínimo inválido" });
    if (min > max) ctx.addIssue({ code: "custom", path: ["min"], message: "Mínimo maior que o máximo" });
    if (max > v.items.length) ctx.addIssue({ code: "custom", path: ["max"], message: "Máximo maior que o número de itens" });
    v.items.forEach((it, i) => { if (it.price.trim() && parseBRL(it.price) == null) ctx.addIssue({ code: "custom", path: ["items", i, "price"], message: "Preço inválido" }); });
  });

function GroupsTab({ data, isAdmin }: { data: Catalog; isAdmin: boolean }) {
  const [editing, setEditing] = useState<Group | "new" | null>(null);
  const invalidate = useInvalidate();
  const toggleItem = async (id: string, available: boolean) => {
    try { await api(`/admin/catalog/option-items/${id}/availability`, { method: "PATCH", json: { available } }); invalidate(); } catch (e) { toastError(e); }
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted-foreground">Grupos são reutilizáveis: vincule o mesmo grupo a vários produtos.</p>
        {isAdmin && <Button className="ml-auto" onClick={() => setEditing("new")}><Plus /> Novo grupo</Button>}
      </div>
      {data.groups.length === 0 ? (
        <EmptyState title="Nenhum grupo de opções" description="Ex.: Ponto da carne, Adicionais, Remover ingredientes." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {data.groups.map((g) => (
            <Card key={g.id} className="p-4">
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <p className="font-semibold">{g.name}</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge variant={g.required ? "solid" : "neutral"}>{g.required ? "Obrigatório" : "Opcional"}</Badge>
                    <Badge>{groupHint(g)}</Badge>
                    <Badge variant="info">{g.productCount} produto(s)</Badge>
                  </div>
                </div>
                {isAdmin && (
                  <>
                    <Button variant="ghost" size="icon" aria-label={`Editar ${g.name}`} onClick={() => setEditing(g)}><Pencil /></Button>
                    <Button variant="ghost" size="icon" aria-label={`Excluir ${g.name}`} onClick={async () => {
                      if (!confirm(`Excluir o grupo "${g.name}"? Ele será removido de ${g.productCount} produto(s).`)) return;
                      try { await api(`/admin/catalog/groups/${g.id}`, { method: "DELETE" }); invalidate(); } catch (e) { toastError(e); }
                    }}><Trash2 /></Button>
                  </>
                )}
              </div>
              <ul className="mt-3 divide-y">
                {g.items.map((it) => (
                  <li key={it.id} className="flex items-center gap-2 py-1">
                    <span className={`flex-1 text-sm ${it.available ? "" : "text-muted-foreground line-through"}`}>{it.name}</span>
                    {it.priceCents > 0 && <span className="text-sm text-muted-foreground">+ {formatBRL(it.priceCents)}</span>}
                    <Switch checked={it.available} onCheckedChange={(v) => toggleItem(it.id, v)} label={`${it.name} disponível`} />
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
      {editing && <GroupForm group={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function GroupForm({ group, onClose }: { group: Group | null; onClose: () => void }) {
  const invalidate = useInvalidate();
  const { register, handleSubmit, control, watch, formState: { errors, isSubmitting } } = useForm<z.infer<typeof groupSchema>>({
    resolver: zodResolver(groupSchema),
    defaultValues: {
      name: group?.name ?? "",
      required: group?.required ?? false,
      min: String(group?.min ?? 0),
      max: String(group?.max ?? 1),
      items: group?.items.map((i) => ({ id: i.id, name: i.name, price: moneyStr(i.priceCents), available: i.available })) ?? [{ id: null, name: "", price: "", available: true }],
    },
  });
  const items = useFieldArray({ control, name: "items" });
  const required = watch("required");

  async function onSubmit(v: z.infer<typeof groupSchema>) {
    const body = {
      name: v.name,
      required: v.required,
      min: v.required ? Math.max(1, Number(v.min)) : Number(v.min),
      max: Number(v.max),
      items: v.items.map((i) => ({ id: i.id, name: i.name, priceCents: i.price.trim() ? parseBRL(i.price)! : 0, available: i.available })),
    };
    try {
      if (group) await api(`/admin/catalog/groups/${group.id}`, { method: "PUT", json: body });
      else await api("/admin/catalog/groups", { method: "POST", json: body });
      toast.success("Grupo salvo");
      invalidate();
      onClose();
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={group ? "Editar grupo de opções" : "Novo grupo de opções"}
      className="max-w-2xl"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" form="group-form" disabled={isSubmitting}>Salvar</Button></>}
    >
      <form id="group-form" noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="g-name">Nome do grupo</Label>
          <Input id="g-name" placeholder="Ex.: Adicionais" {...register("name")} aria-invalid={!!errors.name} />
          <FieldError>{errors.name?.message}</FieldError>
        </div>
        <div className="grid grid-cols-3 items-end gap-3">
          <Controller control={control} name="required" render={({ field }) => (
            <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={field.value} onCheckedChange={field.onChange} label="Obrigatório" /> Obrigatório</label>
          )} />
          <div className="space-y-1">
            <Label htmlFor="g-min">Mínimo</Label>
            <Input id="g-min" type="number" min={required ? 1 : 0} {...register("min")} aria-invalid={!!errors.min} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="g-max">Máximo</Label>
            <Input id="g-max" type="number" min={1} {...register("max")} aria-invalid={!!errors.max} />
          </div>
        </div>
        <FieldError>{errors.min?.message ?? errors.max?.message}</FieldError>
        <fieldset className="space-y-2">
          <legend className="font-semibold">Itens</legend>
          {items.fields.map((f, i) => (
            <div key={f.id} className="flex items-start gap-2">
              <div className="flex-1">
                <Input aria-label={`Nome do item ${i + 1}`} placeholder="Nome" {...register(`items.${i}.name`)} aria-invalid={!!errors.items?.[i]?.name} />
              </div>
              <div className="w-28">
                <Input aria-label={`Preço adicional do item ${i + 1}`} placeholder="+ R$ 0,00" inputMode="decimal" {...register(`items.${i}.price`)} aria-invalid={!!errors.items?.[i]?.price} />
              </div>
              <Controller control={control} name={`items.${i}.available`} render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} label={`Item ${i + 1} disponível`} />} />
              <Button type="button" variant="ghost" size="icon" aria-label="Subir item" disabled={i === 0} onClick={() => items.move(i, i - 1)}><ArrowUp /></Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Remover item" onClick={() => items.remove(i)} disabled={items.fields.length === 1}><Trash2 /></Button>
            </div>
          ))}
          <FieldError>{errors.items?.message ?? errors.items?.root?.message}</FieldError>
          <Button type="button" variant="outline" size="sm" onClick={() => items.append({ id: null, name: "", price: "", available: true })}><Plus /> Adicionar item</Button>
        </fieldset>
      </form>
    </Modal>
  );
}
