/**
 * Gera os ícones PNG do PWA e as telas de abertura do iPhone a partir de public/icon.svg
 * e public/brand/logo-dark.svg (rode após trocar o logo):
 *   node scripts/render-icons.ts
 */
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const icon = readFileSync(path.join(root, "public/icon.svg"), "utf8");
const logo = readFileSync(path.join(root, "public/brand/logo-dark.svg"), "utf8");
const flame = readFileSync(path.join(root, "public/brand/flame.svg"), "utf8");
const coal = "#121212";

// O próprio SVG já é quadrado e sem cantos: o Android/iOS recortam no formato do aparelho.
// No maskable a chama encolhe para caber na zona segura (círculo central de 80%).
const icons = [
  { file: "icon-192.png", size: 192, scale: 1 },
  { file: "icon-512.png", size: 512, scale: 1 },
  { file: "apple-touch-icon.png", size: 180, scale: 1 },
  { file: "icon-maskable-512.png", size: 512, scale: 0.82 },
  { file: "shortcut-cardapio.png", size: 96, scale: 1 },
];

// Telas de abertura do iOS (retrato, px reais): fundo carvão com o logo no centro
const splashes = [
  [440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3],
  [390, 844, 3], [375, 812, 3], [414, 896, 3], [414, 896, 2], [375, 667, 2],
] as const;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of icons) {
  await page.setViewportSize({ width: t.size, height: t.size });
  const inner = icon.replace("<svg", `<svg width="${t.size}" height="${t.size}"`).replace(
    'transform="translate(-86 91) scale(1.24)"',
    `transform="translate(256 256) scale(${t.scale}) translate(-256 -256) translate(-86 91) scale(1.24)"`,
  );
  await page.setContent(`<html><body style="margin:0">${inner}</body></html>`);
  await page.screenshot({ path: path.join(root, "public", t.file) });
  console.log("ok", t.file);
}
mkdirSync(path.join(root, "public/splash"), { recursive: true });
for (const [w, h, dpr] of splashes) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await p.setContent(`<html><body style="margin:0;width:${w}px;height:${h}px;background:${coal};display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative">
    <div style="position:absolute;inset:0;background:radial-gradient(60% 40% at 50% 46%, rgba(221,4,46,.28), transparent 70%)"></div>
    <div style="position:absolute;width:${w * 1.1}px;bottom:-${h * 0.08}px;left:50%;transform:translateX(-50%);opacity:.08">${flame.replace("<svg", '<svg width="100%"')}</div>
    <div style="position:relative;width:${Math.round(w * 0.56)}px">${logo.replace(/width="\d+" height="\d+"/, 'width="100%"')}</div>
  </body></html>`);
  const file = `splash/iphone-${w * dpr}x${h * dpr}.jpg`;
  await p.screenshot({ path: path.join(root, "public", file), type: "jpeg", quality: 82 });
  await p.close();
  console.log("ok", file);
}
await browser.close();
