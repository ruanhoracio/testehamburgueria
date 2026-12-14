import { test, expect, type APIRequestContext } from "@playwright/test";

/**
 * Fluxo principal:
 * cliente monta o pedido → checkout → pedido aparece no admin → admin muda o status → cliente vê a atualização.
 *
 * Pré-requisito: banco local com o seed (`npm run db:reset:local`).
 * O teste força a loja "aberta" pelo painel e volta para "seguir horários" no final.
 */

const ADMIN = { email: "admin@burgerhouse.local", password: "BurgerAdmin#2026" };

async function adminApi(request: APIRequestContext, baseURL: string) {
  const headers = { origin: baseURL };
  const login = await request.post("/api/auth/login", { data: ADMIN, headers });
  expect(login.ok(), "login do admin").toBeTruthy();
  return {
    setStore: async (status: "open" | "closed" | "auto") => {
      const r = await request.post("/api/admin/settings/manual", { data: { status }, headers });
      expect(r.ok(), `loja ${status}`).toBeTruthy();
    },
  };
}

test("pedido completo: cardápio → checkout → admin → acompanhamento em tempo real", async ({ browser, request, baseURL }) => {
  const api = await adminApi(request, baseURL!);
  await api.setStore("open");

  try {
    // ---------------------------------------------------------------- cliente
    const customerCtx = await browser.newContext({ ...test.info().project.use, baseURL });
    const customer = await customerCtx.newPage();
    await customer.goto("/cardapio");
    await expect(customer.getByRole("banner").getByText(/Aberto/)).toBeVisible();

    // Abre o produto e tenta adicionar sem escolher o ponto (grupo obrigatório)
    await customer.getByRole("button", { name: "Cheddar Bacon", exact: true }).first().click();
    const dialog = customer.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Cheddar Bacon", level: 2 }).last()).toBeVisible();
    await dialog.getByRole("button", { name: /^Adicionar/ }).click();
    await expect(dialog.getByText(/Escolha 1 opção|obrigat/i).first()).toBeVisible();

    // Escolhe o ponto, um adicional e 2 unidades
    await dialog.getByText("Ao ponto", { exact: true }).click();
    await dialog.getByRole("button", { name: /Aumentar/i }).click();
    await dialog.getByRole("button", { name: /^Adicionar • R\$/ }).click();
    await expect(dialog).toBeHidden();

    // Sacola
    await customer.getByRole("link", { name: /Ver sacola/ }).click();
    await expect(customer).toHaveURL(/\/sacola$/);
    await expect(customer.getByRole("heading", { name: "Cheddar Bacon", level: 2 })).toBeVisible();
    await expect(customer.getByRole("button", { name: "Continuar • R$ 73,80" })).toBeVisible();
    await expect(customer.getByRole("main").getByText(/Ao ponto/)).toBeVisible();
    await customer.getByRole("button", { name: /^Continuar/ }).click();

    // Checkout: retirada + dinheiro
    await expect(customer).toHaveURL(/\/checkout$/);
    await customer.getByText("Retirada", { exact: true }).click();
    await customer.getByLabel("Nome").fill("Cliente Teste E2E");
    await customer.getByLabel("WhatsApp").fill("48991234567");
    await customer.getByText("Dinheiro na retirada").click();
    await customer.getByRole("button", { name: /^Finalizar pedido •/ }).click();

    // Página de acompanhamento
    await expect(customer).toHaveURL(/\/pedido\/[a-z0-9]{12}$/);
    const code = customer.url().split("/").pop()!;
    const short = code.slice(0, 4).toUpperCase();
    await expect(customer.getByText("Recebido").first()).toBeVisible();

    // ---------------------------------------------------------------- admin
    const adminCtx = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } });
    const admin = await adminCtx.newPage();
    await admin.goto("/admin/pedidos");
    await expect(admin).toHaveURL(/\/admin\/login/);
    await admin.getByLabel("E-mail").fill(ADMIN.email);
    await admin.getByLabel("Senha").fill(ADMIN.password);
    await admin.getByRole("button", { name: "Entrar" }).click();
    await expect(admin).toHaveURL(/\/admin\/pedidos/);

    const card = admin.getByRole("article", { name: `Pedido ${short}` });
    await expect(card).toBeVisible();
    await expect(card.getByText("NOVO")).toBeVisible();
    await expect(card.getByText("Retirada")).toBeVisible();
    await card.getByRole("button", { name: "Aceitar e preparar" }).click();

    // Card vai para a coluna "Em preparo"
    await expect(admin.getByRole("region", { name: /Em preparo/ }).getByRole("article", { name: `Pedido ${short}` })).toBeVisible();

    // ---------------------------------------------------------------- cliente vê a atualização (WebSocket/polling, sem recarregar)
    await expect(customer.getByText("Em preparo").first()).toBeVisible({ timeout: 15_000 });

    // Admin marca como pronto → cliente vê "Pronto"
    await admin.getByRole("article", { name: `Pedido ${short}` }).getByRole("button", { name: "Marcar como pronto" }).click();
    await expect(customer.getByText(/Pronto/).first()).toBeVisible({ timeout: 15_000 });

    await customerCtx.close();
    await adminCtx.close();
  } finally {
    await api.setStore("auto");
  }
});

test("rotas do painel exigem login", async ({ page }) => {
  const res = await page.request.get("/api/admin/orders", { headers: { origin: "http://localhost:5173" } });
  expect(res.status()).toBe(401);
  await page.goto("/admin/cardapio");
  await expect(page).toHaveURL(/\/admin\/login\?next=%2Fadmin%2Fcardapio/);
});

test("link principal abre a abertura, que leva ao cardápio; QR da mesa pula a abertura", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /Burgers/i })).toBeVisible();
  await page.getByRole("link", { name: "Pular abertura" }).click();
  await expect(page).toHaveURL(/\/cardapio$/);
  await expect(page.getByRole("heading", { name: "Burgers", level: 2 })).toBeVisible();

  // O link principal abre sempre a abertura
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Pular abertura" })).toBeVisible();

  // QR da mesa antigo (/?mesa=7) continua funcionando
  await page.goto("/?mesa=7");
  await expect(page).toHaveURL(/\/cardapio\?mesa=7$/);
  await expect(page.getByRole("banner").getByText("Mesa 7")).toBeVisible();
});
