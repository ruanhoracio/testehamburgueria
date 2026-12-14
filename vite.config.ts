import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { VitePWA } from "vite-plugin-pwa";
import path from "node:path";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    cloudflare(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: "auto",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        id: "/cardapio",
        name: "Brasa Burger",
        short_name: "Brasa Burger",
        description: "Peça seu burger da Brasa Burger: cardápio, sacola e acompanhamento do pedido em tempo real.",
        lang: "pt-BR",
        dir: "ltr",
        categories: ["food", "shopping"],
        // O app instalado abre direto no cardápio (a abertura animada fica para quem chega pelo link)
        start_url: "/cardapio",
        scope: "/",
        display: "standalone",
        display_override: ["standalone", "minimal-ui"],
        orientation: "portrait",
        theme_color: "#121212",
        background_color: "#121212",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
        ],
        // Atalhos ao segurar o ícone (Android)
        shortcuts: [
          { name: "Cardápio", short_name: "Cardápio", url: "/cardapio", icons: [{ src: "/shortcut-cardapio.png", sizes: "96x96", type: "image/png" }] },
          { name: "Minha sacola", short_name: "Sacola", url: "/sacola", icons: [{ src: "/shortcut-cardapio.png", sizes: "96x96", type: "image/png" }] },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        // Clipes da abertura (~9 MB) não entram no pré-cache: vão para o cache sob demanda abaixo
        globIgnores: ["intro/**", "splash/**", "shortcut-*.png", "**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese,latin-ext}-*.woff2"],
        navigateFallback: "/index.html",
        // API, imagens e o painel nunca são servidos do cache de navegação
        navigateFallbackDenylist: [/^\/api\//, /^\/img\//, /^\/admin/],
        runtimeCaching: [
          {
            // Fotos têm chave imutável: cache-first
            urlPattern: ({ url }) => url.pathname.startsWith("/img/"),
            handler: "CacheFirst",
            options: { cacheName: "bh-images", expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 60 } },
          },
          {
            // Abertura animada: baixa uma vez, depois abre instantânea
            urlPattern: ({ url }) => url.pathname.startsWith("/intro/"),
            handler: "CacheFirst",
            options: { cacheName: "bh-intro", expiration: { maxEntries: 12, maxAgeSeconds: 60 * 60 * 24 * 30 } },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src/web"),
      "@shared": path.resolve(import.meta.dirname, "src/shared"),
    },
  },
});
