import { createBrowserRouter, Navigate } from "react-router";
import { StoreLayout } from "./routes/loja/layout";
import { HomePage } from "./routes/loja/home";
import { BagPage } from "./routes/loja/sacola";
import { NotFound } from "./routes/not-found";

// Telas administrativas mais pesadas são carregadas sob demanda (não pesam no app do cliente)
const lazy = (load: () => Promise<Record<string, React.ComponentType>>, name: string) => async () => {
  const m = await load();
  return { Component: m[name] };
};

const Blank = () => <div className="min-h-dvh bg-background" />;

export const router = createBrowserRouter([
  // Abertura com a animação da marca (o cardápio fica em /cardapio)
  { path: "/", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/loja/intro"), "IntroPage") },
  {
    element: <StoreLayout />,
    children: [
      { path: "/cardapio", element: <HomePage /> },
      { path: "/sacola", element: <BagPage /> },
      { path: "/checkout", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/loja/checkout"), "CheckoutPage") },
      { path: "/pedido/:codigo", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/loja/pedido"), "OrderTrackingPage") },
    ],
  },
  { path: "/admin/login", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/login"), "AdminLogin") },
  { path: "/admin/convite/:token", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/convite"), "AdminInvite") },
  {
    path: "/admin",
    hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/layout"), "AdminLayout"),
    children: [
      { index: true, element: <Navigate to="/admin/pedidos" replace /> },
      { path: "pedidos", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/pedidos"), "AdminOrders") },
      { path: "cozinha", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/cozinha"), "KitchenDisplay") },
      { path: "cardapio", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/cardapio"), "AdminMenu") },
      { path: "configuracoes", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/configuracoes"), "AdminSettingsPage") },
      { path: "qrcodes", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/qrcodes"), "AdminQrCodes") },
      { path: "cupons", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/cupons"), "AdminCoupons") },
      { path: "equipe", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/equipe"), "AdminTeam") },
      { path: "conta", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/conta"), "AdminAccount") },
      { path: "dashboard", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/dashboard"), "AdminDashboard") },
      { path: "clientes", hydrateFallbackElement: <Blank />, lazy: lazy(() => import("./routes/admin/clientes"), "AdminCustomers") },
      { path: "*", element: <NotFound /> },
    ],
  },
  { path: "*", element: <NotFound /> },
]);
