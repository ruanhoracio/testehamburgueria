import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError, Input, Label } from "@/components/ui/input";

const schema = z.object({ email: z.email("Informe um e-mail válido"), password: z.string().min(1, "Informe a senha") });

export function AdminLogin() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const next = params.get("next");

  async function onSubmit(v: z.infer<typeof schema>) {
    setError(null);
    try {
      const me = await api("/auth/login", { method: "POST", json: v });
      qc.setQueryData(["me"], me);
      navigate(next && next.startsWith("/admin") ? next : "/admin/pedidos", { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível entrar. Verifique sua conexão.");
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background bg-[radial-gradient(70%_50%_at_50%_0%,rgb(221_4_46/0.14),transparent)] p-4">
      <Card className="w-full max-w-sm p-6">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <img src="/brand/logo.svg" alt="Brasa Burger" className="mb-2 h-20 w-auto" />
          <h1 className="font-display text-2xl">Painel da loja</h1>
          <p className="text-sm text-muted-foreground">Entre com seu e-mail e senha.</p>
        </div>
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" autoComplete="username" {...register("email")} aria-invalid={!!errors.email} />
            <FieldError>{errors.email?.message}</FieldError>
          </div>
          <div className="space-y-1">
            <Label htmlFor="password">Senha</Label>
            <Input id="password" type="password" autoComplete="current-password" {...register("password")} aria-invalid={!!errors.password} />
            <FieldError>{errors.password?.message}</FieldError>
          </div>
          {error && <p role="alert" className="rounded-input bg-danger-soft p-3 text-sm font-medium text-danger">{error}</p>}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" />} Entrar
          </Button>
        </form>
      </Card>
    </main>
  );
}
