# Identidade visual — Brasa Burger

Todo o visual sai de **tokens** (variáveis CSS). Os componentes nunca usam cores, fontes, raios ou sombras fixos:
usam só classes geradas a partir dos tokens (`bg-primary`, `text-muted-foreground`, `rounded-card`, `shadow-card`, `font-heading`…).
Trocar a identidade = editar **um arquivo**: `src/web/globals.css`.

> Este projeto usa Tailwind CSS v4, em que a configuração do tema fica no próprio CSS (bloco `@theme`),
> e não num `tailwind.config.js`. O bloco `@theme inline` já liga cada token a uma utilidade do Tailwind.

## Paleta da marca

| Nome | Hex | Uso |
|---|---|---|
| Vermelho Brasa | `#DD042E` | Botões principais, barra da sacola, categoria ativa, item ativo do menu do painel |
| Vinho | `#84051E` | Fundos de destaque, degradês, placeholder das fotos |
| Carvão | `#1E1E1E` | Cartões do app do cliente, menu lateral do painel |
| Gelo | `#F2F2F2` | Texto sobre o escuro, fundo do painel |
| Vermelho claro | `#FF4A63` | **Texto** vermelho sobre fundo escuro (o `#DD042E` só tem 3,3:1 ali e reprova no AA) |

## Dois temas

- **Escuro (padrão, `:root` / `[data-theme="dark"]`)** — app do cliente, abertura animada e tela da cozinha (KDS).
- **Claro (`[data-theme="light"]`)** — painel admin: fundo gelo, cartões brancos, texto carvão. Pensado para leitura rápida no balcão.
  O menu lateral usa `data-theme="dark"` para ficar carvão dentro do painel claro.

O tema da página é escolhido pela rota em `src/web/main.tsx` (`/admin/*` → claro, exceto `/admin/cozinha`).
Qualquer elemento pode forçar um tema com o atributo `data-theme`.

## Tokens de cor

| Token | Onde aparece |
|---|---|
| `--color-primary` / `-hover` / `-foreground` | Botões principais, barra da sacola, categoria ativa |
| `--color-primary-soft` / `-soft-foreground` | Fundos suaves de destaque (selos) |
| `--color-accent` | Texto em vermelho (preços em promoção, ícones, títulos com destaque) |
| `--color-brand-wine` / `-coal` / `-ice` | Cores puras da marca para degradês e detalhes |
| `--color-background` / `--color-foreground` | Fundo da página e texto principal |
| `--color-surface` / `-foreground` | Cartões, cabeçalho, bottom sheets, colunas do kanban |
| `--color-muted` / `-foreground` | Blocos neutros, skeletons e texto secundário |
| `--color-border`, `--color-input`, `--color-ring` | Bordas, campos e foco visível |
| `--color-success`, `-warning`, `-danger`, `-info` (+ `-foreground`, `-soft`) | Status de pedido e pagamento, alertas, erros (versões claras no tema escuro) |
| `--color-whatsapp` / `-foreground` | Botões de WhatsApp |
| `--color-overlay` | Fundo escurecido atrás de modais |
| `--shadow-glow` | Brilho vermelho dos botões principais |

**Contraste (AA) conferido:** branco sobre `#DD042E` = 5,1:1; `#FF4A63` sobre `#1E1E1E` ≈ 5:1; `#B4B4B4` sobre `#1E1E1E` ≈ 8:1;
texto `#5A5A5A` sobre branco ≈ 6,9:1.

## Tipografia

| Papel | Fonte | Como usar |
|---|---|---|
| Títulos de impacto | **Archivo** Black, largura 125% (expandida), caixa alta | classe `font-display` |
| Títulos comuns | Archivo ExtraBold, largura 112% | `h1`–`h4` já saem assim (`font-heading`) |
| Texto | **Montserrat** | padrão do `body` (`font-sans`) |

As duas são auto-hospedadas (`@fontsource-variable/archivo` com o eixo de largura e `@fontsource-variable/montserrat`), então funcionam offline no PWA.

## Logo e ícones

- `public/brand/logo.svg` — logo original (texto carvão), para fundos claros (login do painel).
- `public/brand/logo-dark.svg` — mesma arte com o texto em gelo, para fundos escuros (cardápio, abertura, menu do painel).
- `public/brand/flame.svg` — só a chama, usada como marca d'água e no lugar de fotos ausentes.
- `public/icon.svg` — ícone do app (chama vermelha sobre carvão). Depois de trocar, rode `node scripts/render-icons.ts` para gerar os PNGs do PWA.
- Se o admin enviar um logo em Configurações, ele substitui o logo do cabeçalho do cardápio.

## Fotos dos produtos

Fotos quadradas (1:1, WebP, 1000 px), estilo da marca: lanche sobre tábua de madeira, fundo escuro com bokeh vermelho e faíscas de brasa.
As do seed ficam em `db/seed/photos/<id-do-produto>.webp` e são enviadas ao KV pelo `npm run db:seed:local`.
Novas fotos são enviadas pelo painel (Cardápio → produto → foto) e comprimidas no navegador.

## Abertura animada (`/`)

Arquivos em `public/intro/` (clipes MP4, imagem inicial, vitrine e o decodificador `film-worker.js`).
A lógica fica em `src/web/lib/intro-film.ts` e a página em `src/web/routes/loja/intro.tsx` — textos, cores e posições estão ali.
O fundo `#110E09` é a cor do "palco" dos clipes: não troque, senão as bordas do vídeo aparecem.

## Componentes

Os componentes base ficam em `src/web/components/ui/` (no estilo shadcn/ui). Variantes de botão e selo estão em
`button.tsx` e `badge.tsx` (via `cva`): dá para adicionar variantes ali sem tocar nas telas.
