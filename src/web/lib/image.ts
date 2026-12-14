/**
 * Redimensiona e comprime a foto no navegador antes do upload (economiza o KV e acelera o cardápio).
 * Saída em WebP (ou JPEG se o navegador não gerar WebP).
 */
export async function compressImage(file: File, maxSide = 1200, quality = 0.82): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem.");
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("Não foi possível ler esta imagem."); });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  let blob = await toBlob("image/webp", quality);
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg", quality);
  if (!blob) throw new Error("Não foi possível comprimir a imagem.");
  // Ainda grande? reduz a qualidade
  if (blob.size > 1_400_000) blob = (await toBlob(blob.type, 0.6)) ?? blob;
  return blob;
}

export async function uploadImage(file: File, maxSide?: number): Promise<{ key: string; url: string }> {
  const blob = await compressImage(file, maxSide);
  const res = await fetch("/api/admin/uploads", { method: "POST", body: blob, headers: { "content-type": blob.type } });
  const data = (await res.json().catch(() => ({}))) as { key?: string; url?: string; error?: string };
  if (!res.ok || !data.key) throw new Error(data.error ?? "Falha no upload.");
  return { key: data.key, url: data.url! };
}
