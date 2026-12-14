/**
 * Gera os ícones PNG do PWA a partir de public/icon.svg (rode após trocar o logo):
 *   node scripts/render-icons.ts
 */
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const svg = readFileSync(path.join(root, "public/icon.svg"), "utf8");
const bg = "#1E1E1E";

const targets = [
  { file: "icon-192.png", size: 192, pad: 0, solid: false },
  { file: "icon-512.png", size: 512, pad: 0, solid: false },
  { file: "apple-touch-icon.png", size: 180, pad: 0, solid: true },
  // maskable: o conteúdo precisa caber na "zona segura" (80% central)
  { file: "icon-maskable-512.png", size: 512, pad: 0.12, solid: true },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  const inner = Math.round(t.size * (1 - t.pad * 2));
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<html><body style="margin:0;width:${t.size}px;height:${t.size}px;display:flex;align-items:center;justify-content:center;background:${t.pad || t.solid ? bg : "transparent"}">
      <div style="width:${inner}px;height:${inner}px">${svg.replace("<svg", `<svg width="${inner}" height="${inner}"`)}</div></body></html>`,
  );
  await page.screenshot({ path: path.join(root, "public", t.file), omitBackground: !(t.pad || t.solid) });
  console.log("ok", t.file);
}
await browser.close();
