import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import { Toaster } from "sonner";
import { router } from "./router";
import "./globals.css";
import "./lib/install"; // captura cedo o convite de instalação do Android

// Tema por área: painel admin claro (leitura rápida no balcão); cliente e tela da cozinha escuros.
const applyTheme = (path: string) => {
  document.documentElement.dataset.theme = path.startsWith("/admin") && !path.startsWith("/admin/cozinha") ? "light" : "dark";
};
applyTheme(router.state.location.pathname);
router.subscribe((state) => applyTheme(state.location.pathname));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster position="top-center" toastOptions={{ classNames: { toast: "!rounded-card !border-border !bg-surface !text-foreground !shadow-raised !font-sans", success: "[&_[data-icon]]:!text-success", error: "[&_[data-icon]]:!text-danger", warning: "[&_[data-icon]]:!text-warning", info: "[&_[data-icon]]:!text-info", description: "!text-muted-foreground" } }} />
    </QueryClientProvider>
  </StrictMode>,
);
