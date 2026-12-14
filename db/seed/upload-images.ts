/**
 * Envia as imagens do seed (ilustrações das categorias e fotos dos produtos) para o Workers KV (binding IMAGES).
 * Uso: node db/seed/upload-images.ts --local | --remote
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const target = process.argv.includes("--remote") ? "--remote" : "--local";
const dir = fileURLToPath(new URL("./images/", import.meta.url));

for (const file of readdirSync(dir).filter((f) => f.endsWith(".svg"))) {
  execFileSync("npx", ["wrangler", "kv", "key", "put", `seed/${file}`, "--binding", "IMAGES", "--path", dir + file, target], {
    stdio: "inherit",
  });
}
// Fotos reais dos produtos (db/seed/photos/<id-do-produto>.webp)
const photos = fileURLToPath(new URL("./photos/", import.meta.url));
if (existsSync(photos)) {
  for (const file of readdirSync(photos).filter((f) => f.endsWith(".webp"))) {
    // Mesma chave (com hash do conteúdo) que o build-seed.ts grava no produto
    const hash = createHash("sha256").update(readFileSync(photos + file)).digest("hex").slice(0, 8);
    const key = `seed/photos/${file.replace(/\.webp$/, "")}.${hash}.webp`;
    execFileSync("npx", ["wrangler", "kv", "key", "put", key, "--binding", "IMAGES", "--path", photos + file, target], {
      stdio: "inherit",
    });
  }
}
console.log("Imagens do seed enviadas para o KV.");
