import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, UserPlus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError, Input, Label } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/states";

const schema = z
  .object({
    name: z.string().trim().min(2, "Informe seu nome"),
    email: z.email("Informe um e-mail válido"),
    password: z.string().min(8, "Mínimo de 8 caracteres"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "As senhas não conferem", path: ["confirm"] });

export function AdminInvite() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const invite = useQuery({ queryKey: ["invite", token], queryFn: () => api<{ role: string }>(`/auth/invite/${token}`), retry: false });
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });

  if (invite.isLoading) return <main className="mx-auto max-w-sm p-6"><Skeleton className="h-80 w-full rounded-card" /></main>;
  if (invite.isError) return <main className="mx-auto max-w-sm"><EmptyState title="Convite inválido ou expirado" description="Peça um novo link ao administrador da loja." /></main>;

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-sm p-6">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <span className="flex size-12 items-center justify-center rounded-pill bg-primary-soft text-primary"><UserPlus className="size-6" /></span>
          <h1 className="text-2xl font-bold">Criar acesso</h1>
          <p className="text-sm text-muted-foreground">Você foi convidado como <strong>{invite.data?.role === "admin" ? "Administrador" : "Atendente/Cozinha"}</strong>.</p>
        </div>
        <form
          noValidate
          className="space-y-3"
          onSubmit={handleSubmit(async (v) => {
            setError(null);
            try {
              await api(`/auth/invite/${token}`, { method: "POST", json: { name: v.name, email: v.email, password: v.password } });
              await qc.invalidateQueries({ queryKey: ["me"] });
              navigate("/admin/pedidos", { replace: true });
            } catch (e) {
              setError(e instanceof ApiError ? e.message : "Erro ao criar acesso.");
            }
          })}
        >
          {(["name", "email", "password", "confirm"] as const).map((f) => (
            <div key={f} className="space-y-1">
              <Label htmlFor={f}>{{ name: "Nome", email: "E-mail", password: "Senha", confirm: "Confirme a senha" }[f]}</Label>
              <Input id={f} type={f === "email" ? "email" : f === "name" ? "text" : "password"} autoComplete={f === "email" ? "username" : f === "name" ? "name" : "new-password"} {...register(f)} aria-invalid={!!errors[f]} />
              <FieldError>{errors[f]?.message}</FieldError>
            </div>
          ))}
          {error && <p role="alert" className="rounded-input bg-danger-soft p-3 text-sm text-danger">{error}</p>}
          <Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting && <Loader2 className="animate-spin" />} Criar acesso</Button>
        </form>
      </Card>
    </main>
  );
}
