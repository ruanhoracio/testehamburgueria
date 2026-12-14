import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog as D } from "radix-ui";
import {
  BarChart3, Bell, BellOff, ChefHat, ClipboardList, LogOut, Menu, QrCode, Settings, Tag, UserCog, Users, UtensilsCrossed, Volume2, VolumeX, X, Contact,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { soundPref, toastError, unlockAudio, useAdminSettings, useMe, type Me } from "@/lib/admin";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PrintHost } from "@/components/admin/print-ticket";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/api";

const NAV: { to: string; label: string; icon: typeof ClipboardList; admin?: boolean }[] = [
  { to: "/admin/pedidos", label: "Pedidos", icon: ClipboardList },
  { to: "/admin/cozinha", label: "Cozinha", icon: ChefHat },
  { to: "/admin/cardapio", label: "Cardápio", icon: UtensilsCrossed },
  { to: "/admin/dashboard", label: "Dashboard", icon: BarChart3, admin: true },
  { to: "/admin/clientes", label: "Clientes", icon: Contact, admin: true },
  { to: "/admin/cupons", label: "Cupons", icon: Tag, admin: true },
  { to: "/admin/qrcodes", label: "QR codes", icon: QrCode, admin: true },
  { to: "/admin/configuracoes", label: "Configurações", icon: Settings, admin: true },
  { to: "/admin/equipe", label: "Equipe", icon: Users, admin: true },
  { to: "/admin/conta", label: "Minha conta", icon: UserCog },
];

export type AdminOutletContext = { me: Me; sound: boolean };

export function AdminLayout() {
  const me = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const [sound, setSound] = useState(soundPref.get());
  const [menuOpen, setMenuOpen] = useState(false);
  const settings = useAdminSettings();

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401) {
      navigate(`/admin/login?next=${encodeURIComponent(location.pathname)}`, { replace: true });
    }
  }, [me.error, navigate, location.pathname]);

  // Libera o áudio no primeiro clique (política de autoplay dos navegadores)
  useEffect(() => {
    const h = () => unlockAudio();
    window.addEventListener("pointerdown", h);
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("pointerdown", h); window.removeEventListener("keydown", h); };
  }, []);

  useEffect(() => setMenuOpen(false), [location.pathname]);

  if (me.isLoading || !me.data) {
    return <div className="flex min-h-dvh"><Skeleton className="hidden h-dvh w-60 rounded-none md:block" /><div className="flex-1 space-y-3 p-6"><Skeleton className="h-10 w-64" /><Skeleton className="h-96 w-full" /></div></div>;
  }

  const user = me.data;
  const nav = NAV.filter((n) => !n.admin || user.role === "admin");
  const kiosk = location.pathname.startsWith("/admin/cozinha");

  const navList = (
    <nav aria-label="Menu do painel" className="flex flex-col gap-1">
      {nav.map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          className={({ isActive }) =>
            cn("flex min-h-11 items-center gap-3 rounded-button px-3 text-sm font-medium", isActive ? "bg-primary font-semibold text-primary-foreground shadow-glow" : "text-muted-foreground hover:bg-muted hover:text-foreground")
          }
        >
          <n.icon className="size-5" aria-hidden /> {n.label}
        </NavLink>
      ))}
    </nav>
  );

  const toggleSound = () => {
    unlockAudio();
    soundPref.set(!sound);
    setSound(!sound);
    toast.message(!sound ? "Alerta sonoro ligado" : "Alerta sonoro desligado");
  };

  return (
    <div className="min-h-dvh bg-background md:flex">
      {!kiosk && (
        <aside data-theme="dark" className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col bg-surface p-3 text-foreground md:flex">
          <div className="px-3 pb-5 pt-3">
            <img src="/brand/logo-dark.svg" alt={settings.data?.name ?? "Brasa Burger"} className="h-14 w-auto" />
            <p className="mt-3 truncate text-xs text-muted-foreground">{user.name} · {user.role === "admin" ? "Admin" : "Atendente"}</p>
          </div>
          <div className="flex-1 overflow-y-auto">{navList}</div>
          <LogoutButton />
        </aside>
      )}

      <div className="min-w-0 flex-1">
        {!kiosk && (
          <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b bg-surface/95 px-3 backdrop-blur md:px-6">
            <D.Root open={menuOpen} onOpenChange={setMenuOpen}>
              <D.Trigger asChild>
                <Button variant="ghost" size="icon" className="md:hidden" aria-label="Abrir menu"><Menu /></Button>
              </D.Trigger>
              <D.Portal>
                <D.Overlay className="fixed inset-0 z-50 bg-overlay md:hidden" />
                <D.Content data-theme="dark" className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-surface p-3 text-foreground shadow-raised md:hidden">
                  <div className="flex items-center justify-between px-2 pb-3">
                    <D.Title><img src="/brand/logo-dark.svg" alt={settings.data?.name ?? "Brasa Burger"} className="h-12 w-auto" /></D.Title>
                    <D.Description className="sr-only">Menu de navegação</D.Description>
                    <D.Close asChild><Button variant="ghost" size="icon" aria-label="Fechar menu"><X /></Button></D.Close>
                  </div>
                  <div className="flex-1 overflow-y-auto">{navList}</div>
                  <LogoutButton />
                </D.Content>
              </D.Portal>
            </D.Root>
            <div className="flex-1" />
            {settings.data && <StoreStatusToggle settings={settings.data} canEdit={user.role === "admin"} />}
            <NotificationButton />
            <Button variant="ghost" size="icon" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? "Desligar alerta sonoro" : "Ligar alerta sonoro"}>
              {sound ? <Volume2 /> : <VolumeX />}
            </Button>
          </header>
        )}
        <Outlet context={{ me: user, sound } satisfies AdminOutletContext} />
      </div>
      <PrintHost storeName={settings.data?.name ?? ""} />
    </div>
  );
}

function LogoutButton() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return (
    <Button
      variant="ghost"
      className="justify-start"
      onClick={async () => {
        await api("/auth/logout", { method: "POST" }).catch(() => {});
        qc.clear();
        navigate("/admin/login", { replace: true });
      }}
    >
      <LogOut /> Sair
    </Button>
  );
}

function NotificationButton() {
  const [perm, setPerm] = useState(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  if (perm === "unsupported" || perm === "granted") return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={perm === "denied" ? "Notificações bloqueadas no navegador" : "Ativar notificações de novos pedidos"}
      title={perm === "denied" ? "Notificações bloqueadas: libere nas configurações do navegador" : "Ativar notificações"}
      onClick={async () => setPerm(await Notification.requestPermission())}
    >
      {perm === "denied" ? <BellOff /> : <Bell />}
    </Button>
  );
}

function StoreStatusToggle({ settings, canEdit }: { settings: NonNullable<ReturnType<typeof useAdminSettings>["data"]>; canEdit: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const open = settings.status.open;
  const label = open ? "Aberta" : "Fechada";
  const manual = settings.manualStatus !== "auto";

  async function set(status: "auto" | "open" | "closed") {
    setBusy(true);
    try {
      await api("/admin/settings/manual", { method: "POST", json: { status } });
      await qc.invalidateQueries({ queryKey: ["admin-settings"] });
      qc.invalidateQueries({ queryKey: ["store"] });
      toast.success(status === "open" ? "Loja aberta" : status === "closed" ? "Loja fechada" : "Seguindo os horários configurados");
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span className={cn("hidden items-center gap-1.5 rounded-pill px-3 py-1 text-sm font-semibold sm:inline-flex", open ? "bg-success-soft text-success" : "bg-danger-soft text-danger")}>
        <span className={cn("size-2 rounded-pill", open ? "bg-success" : "bg-danger")} /> Loja {label}{manual ? " (manual)" : ""}
      </span>
      {canEdit && (
        <>
          {manual && <Button size="sm" variant="ghost" disabled={busy} onClick={() => set("auto")}>Usar horários</Button>}
          <Button size="sm" variant={open ? "outline" : "success"} disabled={busy} onClick={() => set(open ? "closed" : "open")}>
            {open ? "Fechar loja agora" : "Abrir loja"}
          </Button>
        </>
      )}
    </div>
  );
}
