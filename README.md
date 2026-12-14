# Brasa Burger — cardápio digital, pedidos e painel admin

Sistema de pedidos online para hamburgueria, rodando **inteiro no plano gratuito da Cloudflare**:

- **App do cliente** (PWA mobile-first): abertura animada da marca, cardápio com busca e categorias, montagem do pedido com opções, sacola, checkout com Pix/cartão online ou pagamento na entrega, envio pelo WhatsApp e acompanhamento do pedido em tempo real.
- **Portal admin**: kanban de pedidos em tempo real com alerta sonoro e notificação, tela da cozinha (KDS), impressão de comanda 80 mm, cardápio, configurações da loja, cupons, QR codes, dashboard, clientes e equipe.

Identidade visual da Brasa Burger (vermelho brasa, carvão, Archivo expandido + Montserrat, fotos reais dos lanches). Cores, fontes, logo e fotos estão documentados no [THEME.md](THEME.md).

---

## Sumário

1. [Arquitetura](#arquitetura)
2. [Rodando localmente](#rodando-localmente)
3. [Usuários do seed](#usuários-do-seed-troque-as-senhas)
4. [Mapa de telas](#mapa-de-telas)
5. [Banco, migrations e seed](#banco-migrations-e-seed)
6. [Variáveis de ambiente](#variáveis-de-ambiente)
7. [Mercado Pago (sandbox e produção)](#mercado-pago-sandbox-e-produção)
8. [Webhook](#webhook)
9. [Deploy na Cloudflare (gratuito)](#deploy-na-cloudflare-plano-gratuito)
10. [Testes](#testes)
11. [Limites do plano gratuito](#limites-do-plano-gratuito)
12. [Decisões tomadas](#decisões-tomadas)

---

## Arquitetura

| Peça | Tecnologia |
|---|---|
| Front (cliente e admin) | SPA: Vite + React 19 + React Router + TanStack Query, Tailwind CSS v4, componentes no estilo shadcn/ui (Radix). PWA via `vite-plugin-pwa` |
| API | Hono, no mesmo Worker (`src/worker.ts`) |
| Banco | Cloudflare D1 (SQLite) + Drizzle ORM. Migrations SQL em `db/migrations` |
| Fotos | Workers KV (binding `IMAGES`), servidas em `/img/...` com cache longo |
| Tempo real | Durable Object `RealtimeHub` (WebSocket Hibernation) + polling de reserva |
| Rotinas | Cron Trigger a cada minuto: expira Pix/cartão não pagos e limpa dados temporários |
| Pagamentos | Mercado Pago (Checkout Transparente, API de Orders) atrás da interface `PaymentProvider` |

```
src/web/            SPA
  routes/loja/        cardápio, sacola, checkout, acompanhamento
  routes/admin/       painel (carregado sob demanda: não pesa no app do cliente)
  components/ui/      componentes base (botão, input, sheet, switch…)
src/api/            API Hono, autenticação, regras de pedido, pagamentos, Durable Object
src/shared/         código usado no front e no Worker (dinheiro, horários, preço, validações)
src/worker.ts       entrada do Worker (fetch + cron)
db/                 schema.ts (Drizzle), migrations, seed
e2e/                teste Playwright do fluxo principal
scripts/            utilitários (gerar ícones do PWA)
```

**Fluxo de um pedido**

```
Cliente → POST /api/public/orders ─┬─ pagamento na entrega/retirada ──────────────→ status "Novo"
                                   ├─ WhatsApp ────────────────────────────────→ "Aguardando confirmação"
                                   └─ Pix/cartão online → "Aguardando pagamento" ─(webhook)→ "Novo"
Admin:  Novo → Em preparo → Pronto → Saiu para entrega (só entrega) → Concluído      (ou Cancelado com motivo)
Cada mudança → Durable Object → WebSocket do painel e da página do cliente.
```

---

## Rodando localmente

Requisitos: **Node 22+** (testado no 24). Não precisa de Docker nem de conta na Cloudflare: o Wrangler simula D1, KV, Durable Objects e Cron na sua máquina.

```bash
npm install
npm run db:migrate:local     # cria as tabelas no D1 local
npm run db:seed:local        # loja, cardápio, equipe e 15 pedidos de exemplo
npm run dev                  # http://localhost:5173
```

- Link da loja (abertura animada → cardápio): http://localhost:5173
- Painel: http://localhost:5173/admin
- Mesa (QR de mesa): http://localhost:5173/cardapio?mesa=5

Sem credenciais do Mercado Pago, o sistema usa o **pagamento simulado**: o Pix mostra um QR de mentira com os botões "Simular pagamento aprovado/expirado", e o cartão aceita qualquer dado (um nome com "reject" simula recusa). Isso só funciona em `localhost`. Em produção, sem credenciais, as opções online simplesmente somem do checkout.

> **Horário da loja:** o seed abre de terça a domingo, das 18:00 às 23:30. Fora desse horário o cardápio aparece, mas não é possível finalizar. Para testar a qualquer hora, entre no painel e clique em **"Abrir loja"** no topo. Depois, use **"Usar horários"** para voltar ao automático.

Comandos úteis:

| Comando | O que faz |
|---|---|
| `npm run dev` | servidor de desenvolvimento (front + API + D1/KV/DO locais) |
| `npm run db:reset:local` | apaga o banco local e recria com migrations + seed |
| `npm run typecheck` | checagem de tipos |
| `npm run build` | build de produção (`dist/`) |
| `npm run test:e2e` | teste Playwright do fluxo principal |
| `npm run deploy` | build + publicação na Cloudflare |

---

## Usuários do seed (troque as senhas!)

| Perfil | E-mail | Senha | Pode |
|---|---|---|---|
| Admin | `admin@burgerhouse.local` | `BurgerAdmin#2026` | tudo |
| Atendente/Cozinha | `atendente@burgerhouse.local` | `BurgerEquipe#2026` | mover pedidos, marcar produtos/opções como esgotados |

Essas credenciais são só para desenvolvimento. Em produção, depois do seed, entre como admin e:

1. em **Minha conta**, troque a sua senha;
2. em **Equipe**, gere convites para as pessoas reais;
3. desative o usuário `atendente@burgerhouse.local`.

---

## Mapa de telas

**Cliente**

| Rota | Tela |
|---|---|
| `/` | Abertura animada: o burger é montado camada por camada conforme a rolagem e pousa na vitrine, com "Ver cardápio". É o link principal da loja e abre sempre; só o QR da mesa vai direto para o cardápio |
| `/cardapio` | Cardápio em tela cheia (grade de 1 coluna no celular, 2–3 no computador), com textura, faíscas e animações da marca: status aberto/fechado, destaques, categorias fixas com scroll-spy, busca, produtos esgotados e em promoção, botão do WhatsApp e barra "Ver sacola" |
| `/cardapio?produto=<id>` | Ficha do produto: grupos de opções com mínimo e máximo, observação, quantidade, "Adicionar • R$" |
| `/cardapio?mesa=N` | Igual ao cardápio, já com a mesa N preenchida (o link antigo `/?mesa=N` também funciona) |
| `/sacola` | Itens editáveis, cupom, resumo. Fica salva no aparelho |
| `/checkout` | Entrega/Retirada/Mesa, dados (lembrados no aparelho), CEP via ViaCEP com taxa por bairro, pagamento, "Finalizar" ou "Enviar pelo WhatsApp" |
| `/pedido/<código>` | Acompanhamento em tempo real, Pix com QR e contagem regressiva, cartão, linha do tempo, WhatsApp da loja |

**Admin** (`/admin`)

| Rota | Tela | Perfil |
|---|---|---|
| `/admin/login` | Login | — |
| `/admin/convite/<token>` | Aceitar convite e criar acesso | — |
| `/admin/pedidos` | Kanban em tempo real + abas "Aguardando pagamento" e "Cancelados", detalhe, aceitar/recusar, cancelar com motivo, imprimir | todos |
| `/admin/cozinha` | KDS em tela cheia: só "Em preparo", fonte grande, botão "Pronto" | todos |
| `/admin/cardapio` | Produtos, categorias (arrastar para ordenar) e grupos de opções | admin edita; atendente só marca esgotado |
| `/admin/dashboard` | Faturamento, pedidos, ticket médio, origem/pagamento/tipo, top 10, pedidos por hora | admin |
| `/admin/clientes` | Lista com busca e botão de WhatsApp | admin |
| `/admin/cupons` | Cupons % ou R$, mínimo, validade e limite de usos | admin |
| `/admin/qrcodes` | QR do cardápio, das mesas e do WhatsApp em PNG e PDF | admin |
| `/admin/configuracoes` | Loja, logo, horários com vários turnos, tempos, pedido mínimo, pagamentos, tipos de pedido, mesas, impressão automática, bairros e taxas | admin |
| `/admin/equipe` | Convites, perfil, ativar/desativar, redefinir senha | admin |
| `/admin/conta` | Trocar a própria senha | todos |

**Dicas do painel**

- **Som:** o navegador só toca áudio depois de um clique na página. Ao abrir o painel no início do turno, clique em qualquer lugar. O alarme toca em loop enquanto houver pedido novo não aceito. Use o ícone de alto-falante para ligar ou desligar.
- **Notificações:** clique no sino para permitir notificações do navegador.
- **Impressão 80 mm:** use "Imprimir" no detalhe do pedido. Na janela de impressão, escolha a impressora térmica, papel 80 mm e margens "Nenhuma". Com "Imprimir comanda ao aceitar" ligado (em Configurações), a comanda abre sozinha ao aceitar. No Chrome, o modo quiosque (`--kiosk-printing`) imprime sem mostrar a janela.

---

## Banco, migrations e seed

- O schema fica em `db/schema.ts` (Drizzle). Dinheiro é sempre **inteiro em centavos** e datas são epoch em ms (UTC).
- Para criar uma migration nova depois de alterar o schema:
  ```bash
  npm run db:generate          # gera o SQL em db/migrations
  npm run db:migrate:local     # aplica localmente
  npm run db:migrate:remote    # aplica em produção
  ```
- Seed (`db/seed/build-seed.ts`): **apaga tudo** e recria loja, 5 bairros, 5 categorias, 20 produtos, 10 grupos de opções, 2 cupons (`BEMVINDO10`: 10% acima de R$ 40; `DESCONTO5`: R$ 5 acima de R$ 50), 2 usuários e 15 pedidos dos últimos 7 dias. Os produtos usam as fotos de `db/seed/photos/<id>.webp` (enviadas ao KV pelo próprio seed).
  - Local: `npm run db:seed:local`
  - Produção: `npm run db:seed:remote` (**só na primeira vez**: ele apaga os dados existentes)

---

## Variáveis de ambiente

| Nome | Onde fica | Para quê |
|---|---|---|
| `APP_URL` | `vars` no `wrangler.jsonc` | URL pública do app (links do WhatsApp, e-mail técnico do Pix). Em `localhost`, libera o pagamento simulado |
| `PAYMENT_PROVIDER` | `vars` no `wrangler.jsonc` | `mercadopago` (padrão). `mock` força o simulado, só para demonstração |
| `MP_ACCESS_TOKEN` | **segredo** | Access token do Mercado Pago (somente servidor) |
| `MP_PUBLIC_KEY` | **segredo** | Public key (vai para o formulário seguro de cartão) |
| `MP_WEBHOOK_SECRET` | **segredo** | Assinatura secreta do webhook |

- Local: `cp .env.example .dev.vars` e preencha. O Wrangler lê `.dev.vars`, não `.env`. Deixe em branco para usar o simulado.
- Produção: `npx wrangler secret put MP_ACCESS_TOKEN` (repita para cada segredo).
- Credenciais **nunca** vão para o banco, para o painel nem para o código do front.

---

## Mercado Pago (sandbox e produção)

O sistema usa o **Checkout Transparente** pela API de Orders (`/v1/orders`):

- **Pix:** a cobrança é criada no servidor e o QR e o "copia e cola" aparecem na página do pedido, com contagem regressiva de 30 minutos. A confirmação chega pelo webhook e a página avança sozinha.
- **Cartão:** formulário oficial do Mercado Pago (Card Payment Brick). O número do cartão é digitado num iframe do próprio Mercado Pago e vira um *token*. **O número nunca passa pelo nosso servidor.**

### 1. Criar a aplicação

1. Entre em https://www.mercadopago.com.br/developers e clique em **Suas integrações → Criar aplicação**.
2. Tipo de solução: **Pagamentos online**, **Checkout Transparente**. Modelo de integração: **Orders**.
3. Na aplicação, abra **Credenciais de teste** e copie a *Public key* e o *Access token*.

### 2. Sandbox (testes)

```bash
cp .env.example .dev.vars
# preencha MP_ACCESS_TOKEN e MP_PUBLIC_KEY com as credenciais de TESTE
npm run dev
```

- **Cartões de teste** (validade 11/30, CVV 123, CPF 12345678909):
  - Mastercard 5480 8328 0103 3311
  - Visa 4235 6477 2802 5682
  - Nome do titular define o resultado: `APRO` aprovado, `OTHE` recusado, `CONT` pendente.
- **Pix de teste:** o pedido é criado normalmente. Como o webhook não alcança o `localhost`, use um túnel (abaixo) para receber a confirmação.
- A lista atualizada de cartões e nomes de teste fica na documentação do Mercado Pago (Checkout Transparente → Testes).

**Webhook em ambiente local:** exponha o servidor com um túnel gratuito, por exemplo:

```bash
npx cloudflared tunnel --url http://localhost:5173
```

Cadastre `https://<endereço-do-túnel>/api/webhooks/mercadopago` como URL de teste no painel do Mercado Pago (passo seguinte).

### 3. Produção

1. Na aplicação, ative as **Credenciais de produção** (o Mercado Pago pede dados do negócio e do site).
2. Cadastre os segredos de produção:
   ```bash
   npx wrangler secret put MP_ACCESS_TOKEN     # APP_USR-...
   npx wrangler secret put MP_PUBLIC_KEY       # APP_USR-...
   npx wrangler secret put MP_WEBHOOK_SECRET
   ```
3. Configure o webhook de produção (próxima seção) e faça um pedido real de valor baixo para validar.

---

## Webhook

**URL:** `https://<seu-domínio>/api/webhooks/mercadopago`

No painel do Mercado Pago: **Suas integrações → (aplicação) → Webhooks → Configurar notificações**

1. Informe a URL de teste e/ou a de produção.
2. Marque o evento **Order (Mercado Pago)**.
3. Salve e copie a **Assinatura secreta**: ela é o `MP_WEBHOOK_SECRET`.

Como o endpoint se protege:

- **Assinatura:** valida o cabeçalho `x-signature` (HMAC-SHA256 com a assinatura secreta, manifesto `id;request-id;ts`) com comparação em tempo constante. Sem segredo configurado, todo webhook é rejeitado.
- **Idempotência:** cada evento é gravado em `webhook_events`, e repetições são ignoradas.
- **Não confia no corpo:** o status é sempre **consultado na API** do Mercado Pago antes de marcar como pago.
- **Expiração:** um cron a cada minuto cancela pedidos online não pagos em 30 minutos, depois de conferir o status real no gateway, e libera o uso do cupom.

---

## Deploy na Cloudflare (plano gratuito)

Não precisa de cartão de crédito.

1. Crie uma conta gratuita em https://dash.cloudflare.com e faça login no terminal:
   ```bash
   npx wrangler login
   ```
2. Crie o banco e o namespace das fotos:
   ```bash
   npx wrangler d1 create brasa-burger
   npx wrangler kv namespace create IMAGES
   ```
   Copie os ids exibidos para `database_id` (bloco `d1_databases`) e `id` (bloco `kv_namespaces`) no `wrangler.jsonc`.
3. Aplique as migrations e o seed (o seed só na primeira vez). **Em produção, passe senhas novas** para o admin e o atendente
   (as deste README são públicas):
   ```bash
   npm run db:migrate:remote
   SEED_ADMIN_PASSWORD='senha-forte-1' SEED_STAFF_PASSWORD='senha-forte-2' npm run db:seed:remote
   ```
4. Em `wrangler.jsonc`, troque `APP_URL` para a URL final, por exemplo `https://cardapio.<sua-conta>.workers.dev` ou o seu domínio.
   Para rodar localmente, o `.dev.vars` sobrescreve com `APP_URL=http://localhost:5173` (veja o `.env.example`).
5. Cadastre os segredos do Mercado Pago (veja [Produção](#3-produção)).
6. Publique:
   ```bash
   npm run deploy
   ```
7. Entre em `/admin`, troque as senhas do seed e ajuste **Configurações** (nome, logo, WhatsApp, horários, bairros e taxas).
8. Cadastre o webhook com a URL final.

**Publicado hoje em:** https://cardapio.brasaburger.workers.dev (admin em `/admin`). As senhas de produção ficam só no computador de quem publicou, em `.seed-credentials.local` (fora do git).

**Domínio próprio:** no painel da Cloudflare, abra **Workers & Pages → cardapio → Settings → Domains & Routes → Add → Custom domain** e atualize o `APP_URL`.

**Atualizar depois:** `npm run deploy`. Se o schema mudou, rode `npm run db:migrate:remote` antes.

---

## Testes

```bash
npx playwright install chromium   # só na primeira vez
npm run db:reset:local            # o teste parte do seed
npm run test:e2e
```

`e2e/main-flow.spec.ts` cobre o fluxo principal num celular emulado (Pixel 7):

1. Abre o cardápio e escolhe o Cheddar Bacon. Confere que o grupo obrigatório (ponto da carne) bloqueia o "Adicionar".
2. Escolhe o ponto, coloca 2 unidades e confere sacola e total.
3. No checkout, escolhe retirada e dinheiro e finaliza.
4. Confere que o pedido aparece no painel (com outro navegador logado como admin) e aceita o pedido.
5. Confere que a página do cliente muda para "Em preparo" e depois "Pronto" **sem recarregar**.

Também confere que as rotas do painel exigem login, e que a abertura animada leva ao cardápio (e que o QR da mesa pula a abertura). O teste abre a loja manualmente pela API do painel e volta para "seguir horários" no fim.

---

## Limites do plano gratuito

| Serviço | Limite grátis | Uso típico |
|---|---|---|
| Workers | 100 mil requisições/dia, 10 ms de CPU por requisição | arquivos estáticos (o front inteiro) **não contam** |
| D1 | 5 GB, 5 milhões de leituras e 100 mil escritas/dia | um pedido grava cerca de 10 linhas |
| KV | 1 GB, 100 mil leituras e 1 mil escritas/dia | escrita só no upload de foto; leituras com cache |
| Durable Objects | incluídos no plano grátis (SQLite) | WebSocket com hibernação: conexões paradas não consomem |
| Cron Triggers | grátis | 1 execução por minuto |

Tamanhos atuais: Worker com cerca de 50 KB gzip (limite de 3 MB); app do cliente com cerca de 160 KB gzip de JS na primeira carga; o painel e a abertura são carregados à parte. Os clipes da abertura (cerca de 9 MB) são arquivos estáticos (não contam no limite do Worker) e ficam em cache no aparelho depois da primeira visita.

---

## Decisões tomadas

**Infraestrutura**

- **Cloudflare gratuito, sem Next.js nem Supabase.** O Next.js passa do limite de tamanho e de CPU do Worker gratuito. Por isso o front é uma SPA estática (grátis e ilimitada) e a API é Hono no mesmo Worker.
- **Fotos no KV, não no R2.** O R2 exige cartão cadastrado mesmo na cota grátis. Cada upload gera uma chave nova (imutável), o que permite cache de 1 ano. As fotos são redimensionadas (máx. 1200 px) e comprimidas em WebP no navegador antes do upload, com limite de 1,5 MB e checagem do tipo real do arquivo.
- **Sem RLS.** O D1 não tem Row Level Security. O navegador nunca acessa o banco: toda leitura e escrita passa pela API, que aplica as regras. O público lê só o cardápio e as configurações públicas, e cria pedidos só pela API.
- **Tempo real com Durable Object + WebSocket Hibernation**, com polling de reserva (8 s no painel e 10 s no cliente quando o WebSocket cai; 4 s enquanto aguarda pagamento).
- **Plugin Vite da Cloudflare fixado na v1.** A v2 trocou o `wrangler.jsonc` por um novo formato; a v1 mantém um único arquivo de configuração.
- **Painel, checkout e acompanhamento carregados sob demanda**, para o cardápio abrir rápido no 4G.

**Identidade visual e abertura**

- **Tema escuro no app do cliente, claro no painel.** O cardápio segue a identidade Brasa (carvão + vermelho, fotos em fundo escuro). O painel fica claro, com menu lateral escuro, porque precisa ser lido rápido no balcão. Os dois temas saem dos mesmos tokens (`data-theme`), sem duplicar componentes.
- **Vermelho para texto sobre o escuro é `#FF4A63`**, não o `#DD042E` da marca: o vermelho original só tem 3,3:1 sobre o carvão e reprovaria no contraste AA. O `#DD042E` continua nos botões (texto branco, 5,1:1).
- **Fonte de títulos:** Archivo Black expandida (125%), a mais próxima das letras largas e pesadas da identidade, gratuita e auto-hospedada. Texto em Montserrat, geométrica como a do material da marca.
- **Fotos geradas por IA (ChatGPT)** num estilo único (tábua de madeira, fundo escuro com bokeh vermelho e faíscas), sem marcas de terceiros nas bebidas. Substitua pelas fotos reais da loja quando tiver: é só enviar pelo painel.
- **Abertura em página própria (`/`)** em vez de sobre o cardápio, para não atrasar quem só quer pedir. O app instalado (PWA) e o QR da mesa abrem direto o cardápio.
- **Clipes da abertura hospedados no próprio site** (`public/intro/`), não num servidor externo: não quebram se o link original sair do ar e saem grátis pelos arquivos estáticos da Cloudflare. Os quadros são decodificados com WebCodecs num Web Worker (voltar um `<video>` quadro a quadro é lento demais para acompanhar a rolagem). Navegadores sem WebCodecs veem a imagem estática, e quem usa "reduzir movimento" não vê a animação automática.

**Segurança**

- **Autenticação própria:** PBKDF2-SHA256 via Web Crypto (50 mil iterações, gravadas em cada hash) e sessão em cookie `HttpOnly`/`SameSite=Lax` de 30 dias, guardada no D1 só como hash. Bcrypt e scrypt estourariam os 10 ms de CPU do plano grátis; a verificação mede cerca de 8 ms. Se o login falhar por CPU em produção, reduza `PBKDF2_ITERATIONS` em `src/api/password.ts`: hashes antigos continuam válidos.
- **CSRF:** requisições à API do painel precisam ter `Origin` igual ao do site.
- **`/admin` protegido também no servidor:** sem sessão, o Worker redireciona para o login antes de servir a página.
- **Equipe por convite:** link de uso único válido por 7 dias. Sempre fica pelo menos 1 admin ativo, e ninguém rebaixa ou desativa a si mesmo. Desativar alguém ou redefinir a senha derruba as sessões dessa pessoa.
- **Rate limit** em janela fixa numa tabela do D1: 8 pedidos a cada 10 minutos por IP e por WhatsApp, 10 tentativas de login a cada 15 minutos, e um limite para validação de cupom.
- **Pagamento simulado nunca roda em produção:** só é usado com `APP_URL` em localhost (ou `PAYMENT_PROVIDER=mock` explícito), e o endpoint "Simular pagamento" ainda exige que a requisição venha de um host local. Sem credenciais em produção, Pix e cartão online ficam indisponíveis e somem do checkout.
- **Código do pedido:** `public_code` aleatório de 12 caracteres na URL (não adivinhável). O "#A7K2" exibido são os 4 primeiros caracteres dele, só para conferência visual.

**Regras de negócio**

- **Tudo é recalculado no servidor:** preços, opções, taxa, desconto e total. O front só exibe. O servidor valida loja aberta, tipo de pedido ativo, mesa válida, produto e opção disponíveis, mínimo e máximo de cada grupo, bairro atendido, pedido mínimo, cupom válido e troco maior que o total.
- **Pedido mínimo e cupom** valem sobre o **subtotal dos itens** (sem a taxa de entrega). O desconto nunca passa do subtotal.
- **Pagamento online:** prazo de 30 minutos. O Pix exige no mínimo 30 minutos no Mercado Pago, e o mesmo prazo vale para o cartão (que normalmente aprova na hora). Pedidos online só entram em "Novo" depois de pagos e, até lá, ficam na aba "Aguardando pagamento" do painel. Ao expirar, são cancelados automaticamente e o uso do cupom é devolvido.
- **E-mail do pagador:** o Mercado Pago exige e-mail no Pix e no cartão, mas o checkout não pede e-mail (só nome e WhatsApp). O sistema envia um e-mail técnico `pedido.<código>@<domínio do app>`. No cartão, o próprio formulário do Mercado Pago pede o e-mail do titular.
- **"Pix na entrega/retirada"** foi incluído como forma de pagamento offline (comum em hamburguerias), e pode ser desligado em Configurações.
- **Pedido pelo WhatsApp** aceita só formas de pagamento na entrega ou retirada (não há como cobrar online uma conversa). Ele é salvo com origem "WhatsApp" e status "Aguardando confirmação", e o atendente confirma no painel.
- **Pedido "Concluído"** com pagamento na entrega fica com o pagamento marcado como "Pago" automaticamente.
- **Cancelar pedido já pago online** cancela a cobrança no gateway quando possível. O estorno de pagamento aprovado é feito pelo painel do Mercado Pago (decisão consciente: estorno automático por clique é arriscado).
- **"Saiu para entrega"** só existe para pedidos de entrega. Retirada e mesa vão de "Pronto" para "Concluído".
- **Horários** sempre em `America/Sao_Paulo`, com vários turnos por dia e turnos que passam da meia-noite (ex.: 18:00–02:00). O botão "Abrir/Fechar loja" sobrepõe os horários até alguém clicar em "Usar horários".
- **Bairro:** o CEP é buscado no ViaCEP e o bairro é casado com a lista de bairros atendidos (sem diferenciar acentos e maiúsculas). O cliente também pode escolher o bairro na lista. Bairro fora da lista mostra o aviso "não entregamos nesse endereço".
- **Atraso:** o card fica vermelho depois de X minutos (padrão 45, configurável), contados a partir do pagamento (online) ou da criação (offline). No KDS, a contagem parte do aceite.
- **Seed:** um produto aparece esgotado de propósito (Petit gâteau) e um tem preço promocional (Onion Rings). O Combo Casal tem o grupo "Sabores dos refris (até 2)". Pedido mínimo provisório: R$ 20,00.
