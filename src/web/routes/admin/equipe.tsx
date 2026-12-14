import { useState } from "react";
import { useOutletContext } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Link2, Users } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime } from "@shared/format";
import { api } from "@/lib/api";
import { toastError } from "@/lib/admin";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input, Label } from "@/components/ui/input";
import { Select } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Modal } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import type { AdminOutletContext } from "./layout";

type Member = { id: string; email: string; name: string; role: "admin" | "staff"; active: boolean; createdAt: number };

export function AdminTeam() {
  const { me } = useOutletContext<AdminOutletContext>();
  const qc = useQueryClient();
  const team = useQuery({ queryKey: ["admin-team"], queryFn: () => api<Member[]>("/admin/team") });
  const [inviteRole, setInviteRole] = useState<"staff" | "admin">("staff");
  const [invite, setInvite] = useState<{ url: string; expiresAt: number } | null>(null);
  const [resetFor, setResetFor] = useState<Member | null>(null);
  const [newPass, setNewPass] = useState("");

  const patch = useMutation({
    mutationFn: ({ id, ...body }: { id: string; role?: string; active?: boolean; password?: string }) => api(`/admin/team/${id}`, { method: "PATCH", json: body }),
    onSuccess: () => { toast.success("Equipe atualizada"); qc.invalidateQueries({ queryKey: ["admin-team"] }); },
    onError: toastError,
  });
  const createInvite = useMutation({
    mutationFn: () => api<{ url: string; expiresAt: number }>("/admin/team/invites", { method: "POST", json: { role: inviteRole } }),
    onSuccess: setInvite,
    onError: toastError,
  });

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-3 md:p-6">
      <h1 className="text-2xl font-bold">Equipe</h1>

      <Card className="space-y-3 p-5">
        <h2 className="text-lg font-bold">Convidar pessoa</h2>
        <p className="text-sm text-muted-foreground">Gere um link de convite (válido por 7 dias, uso único) e envie por WhatsApp. A pessoa cria o próprio e-mail e senha.</p>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="inv-role">Perfil</Label>
            <Select id="inv-role" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as "staff" | "admin")} className="w-auto">
              <option value="staff">Atendente/Cozinha</option>
              <option value="admin">Administrador</option>
            </Select>
          </div>
          <Button onClick={() => createInvite.mutate()} disabled={createInvite.isPending}><Link2 /> Gerar link de convite</Button>
        </div>
        {invite && (
          <div className="space-y-2 rounded-input bg-success-soft p-3">
            <Label htmlFor="inv-url">Link gerado (expira em {formatDateTime(invite.expiresAt)})</Label>
            <div className="flex gap-2">
              <Input id="inv-url" readOnly value={invite.url} onFocus={(e) => e.target.select()} />
              <Button variant="outline" onClick={() => navigator.clipboard.writeText(invite.url).then(() => toast.success("Link copiado"))}><Copy /> Copiar</Button>
            </div>
          </div>
        )}
      </Card>

      <p className="text-sm text-muted-foreground"><strong>Administrador:</strong> acesso total. <strong>Atendente/Cozinha:</strong> movimenta pedidos e marca produtos esgotados; não altera preços nem configurações.</p>

      {team.isLoading ? (
        <Skeleton className="h-48 w-full rounded-card" />
      ) : team.isError ? (
        <ErrorState onRetry={() => team.refetch()} />
      ) : !team.data?.length ? (
        <EmptyState icon={<Users />} title="Nenhum usuário" />
      ) : (
        <ul className="space-y-2">
          {team.data.map((m) => {
            const self = m.id === me.id;
            return (
              <li key={m.id}>
                <Card className={`flex flex-wrap items-center gap-3 p-4 ${m.active ? "" : "opacity-70"}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{m.name} {self && <Badge variant="info">você</Badge>} {!m.active && <Badge variant="danger">desativado</Badge>}</p>
                    <p className="truncate text-sm text-muted-foreground">{m.email}</p>
                  </div>
                  <Select aria-label={`Perfil de ${m.name}`} value={m.role} disabled={self || patch.isPending} onChange={(e) => patch.mutate({ id: m.id, role: e.target.value })} className="w-auto">
                    <option value="admin">Administrador</option>
                    <option value="staff">Atendente/Cozinha</option>
                  </Select>
                  <Button variant="ghost" size="icon" aria-label={`Redefinir senha de ${m.name}`} title="Redefinir senha" onClick={() => { setNewPass(""); setResetFor(m); }}><KeyRound /></Button>
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={m.active} disabled={self} onCheckedChange={(v) => patch.mutate({ id: m.id, active: v })} label={`${m.name} ativo`} /> Ativo
                  </label>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <Modal
        open={!!resetFor}
        onOpenChange={(o) => !o && setResetFor(null)}
        title="Redefinir senha"
        description={resetFor ? `Defina uma nova senha para ${resetFor.name}. As sessões abertas dessa pessoa serão encerradas.` : undefined}
        footer={<>
          <Button variant="ghost" onClick={() => setResetFor(null)}>Cancelar</Button>
          <Button disabled={newPass.length < 8 || patch.isPending} onClick={() => resetFor && patch.mutate({ id: resetFor.id, password: newPass }, { onSuccess: () => setResetFor(null) })}>Salvar senha</Button>
        </>}
      >
        <Label htmlFor="np">Nova senha (mínimo 8 caracteres)</Label>
        <Input id="np" type="password" autoComplete="new-password" value={newPass} onChange={(e) => setNewPass(e.target.value)} />
      </Modal>
    </main>
  );
}
