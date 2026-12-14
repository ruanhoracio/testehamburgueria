import { useOutletContext } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { toastError } from "@/lib/admin";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FieldError, Input, Label } from "@/components/ui/input";
import type { AdminOutletContext } from "./layout";

const schema = z
  .object({ current: z.string().min(1, "Informe a senha atual"), next: z.string().min(8, "Mínimo de 8 caracteres"), confirm: z.string() })
  .refine((v) => v.next === v.confirm, { message: "As senhas não conferem", path: ["confirm"] });

export function AdminAccount() {
  const { me } = useOutletContext<AdminOutletContext>();
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  return (
    <main className="mx-auto max-w-lg space-y-4 p-3 md:p-6">
      <h1 className="text-2xl font-bold">Minha conta</h1>
      <Card className="p-5">
        <p className="font-semibold">{me.name}</p>
        <p className="text-sm text-muted-foreground">{me.email} · {me.role === "admin" ? "Administrador" : "Atendente/Cozinha"}</p>
      </Card>
      <Card className="p-5">
        <h2 className="mb-3 text-lg font-bold">Trocar senha</h2>
        <form
          noValidate
          className="space-y-3"
          onSubmit={handleSubmit(async (v) => {
            try {
              await api("/auth/password", { method: "POST", json: { current: v.current, next: v.next } });
              toast.success("Senha alterada. Outras sessões foram encerradas.");
              reset();
            } catch (e) {
              toastError(e);
            }
          })}
        >
          {(["current", "next", "confirm"] as const).map((f) => (
            <div key={f} className="space-y-1">
              <Label htmlFor={`pw-${f}`}>{{ current: "Senha atual", next: "Nova senha", confirm: "Confirme a nova senha" }[f]}</Label>
              <Input id={`pw-${f}`} type="password" autoComplete={f === "current" ? "current-password" : "new-password"} {...register(f)} aria-invalid={!!errors[f]} />
              <FieldError>{errors[f]?.message}</FieldError>
            </div>
          ))}
          <Button type="submit" disabled={isSubmitting}>Salvar nova senha</Button>
        </form>
      </Card>
    </main>
  );
}
