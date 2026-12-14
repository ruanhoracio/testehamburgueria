/**
 * Motor da animação de abertura ("o burger montado camada por camada").
 *
 * - O filme (3 clipes pré-renderizados) é decodificado quadro a quadro num Web Worker
 *   (public/intro/film-worker.js) e desenhado num <canvas> conforme a posição do scroll.
 * - Tudo é função do progresso `s` (0 → 1) ou do relógio da intro: rolar para cima desfaz tudo.
 * - Sem WebCodecs (navegadores antigos), mostra a imagem estática no lugar do filme.
 */

export const STAGE_BG = "#110E09"; // cor do "palco" dos clipes: as bordas do vídeo somem na página
const FPS = 25;
const A_END = 4.24; // último quadro do clipe A
const B_HOLD = 4.2;
const C_END = 3.3; // depois de 3,3 s o clipe C "despeja" o molho de volta: nunca mostrado

type ClipKey = "a" | "b" | "c";
type Clip = { url: string; blobs: (Blob | undefined)[]; done: boolean; failed: boolean };

// ---------------------------------------------------------------- matemática
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const seg = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const eio = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const eout = (t: number) => 1 - Math.pow(1 - t, 3);

export type Layout = { W: number; H: number; u: number; desktop: boolean };
export type Rect = { x: number; y: number; w: number; h: number };

/** Retângulo 16:9 do filme para o progresso s. */
export function filmRect(s: number, L: Layout): Rect {
  const k2 = eio(seg(s, 0.02, 0.14));
  if (L.desktop) {
    const w = lerp(1394, 1477, k2) * L.u;
    const y = L.H / 2 + lerp(-431, -374, k2) * L.u;
    const x = L.W / 2 + lerp(4, -16, k2) * L.u - lerp(0.492, 0.48, k2) * w;
    return { x, y, w, h: (w * 9) / 16 };
  }
  const w = 2.2 * L.W;
  const h = (w * 9) / 16;
  const cx = lerp(0.5 * L.W, 0.385 * L.W, k2);
  const cy = lerp(0.5 * L.H, 0.53 * L.H, k2);
  return { x: cx - 0.485 * w, y: cy - h / 2, w, h };
}

/** Qual clipe/tempo mostrar para o progresso s. */
function filmTime(s: number, introT: number): { key: ClipKey; t: number } {
  if (s <= 0) return { key: "a", t: Math.min(introT, A_END) };
  if (s <= 0.3) return { key: "b", t: (2.0 * s) / 0.3 };
  if (s <= 0.4) return { key: "b", t: 2.0 + 2.2 * eout(seg(s, 0.3, 0.4)) };
  if (s <= 0.55) return { key: "b", t: B_HOLD };
  if (s <= 0.75) return { key: "c", t: (C_END * (s - 0.55)) / 0.2 };
  return { key: "c", t: C_END };
}

export class IntroFilm {
  private ctx: CanvasRenderingContext2D;
  private tmp = document.createElement("canvas");
  private tctx = this.tmp.getContext("2d")!;
  private worker: Worker | null = null;
  private clips: Record<ClipKey, Clip> = {
    a: { url: "/intro/clip-a.mp4", blobs: [], done: false, failed: false },
    b: { url: "/intro/clip-b.mp4", blobs: [], done: false, failed: false },
    c: { url: "/intro/clip-c.mp4", blobs: [], done: false, failed: false },
  };
  private cache = new Map<string, ImageBitmap>(); // LRU de 60 quadros
  private pending = new Set<string>();
  private last: Partial<Record<ClipKey, ImageBitmap>> = {};
  private still: HTMLImageElement | null = null;
  private lastDir = 1;
  private lastFrame = 0;
  readonly supported = typeof VideoDecoder !== "undefined" && typeof OffscreenCanvas !== "undefined";
  introStart = 0; // relógio da intro (0 = ainda não começou)
  onClipReady?: (key: ClipKey) => void;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
  }

  /** Carrega a imagem inicial e decodifica A; depois B e C em segundo plano. */
  async load(phone: boolean) {
    const img = new Image();
    img.decoding = "async";
    img.src = "/intro/start.webp";
    img.onload = () => (this.still = img);
    if (!this.supported) return;
    this.worker = new Worker("/intro/film-worker.js");
    const size = phone ? { width: 1280, height: 720, quality: 0.82 } : { width: 1600, height: 900, quality: 0.9 };
    const waiting = new Map<ClipKey, () => void>();
    this.worker.onmessage = (e: MessageEvent<{ key: ClipKey; i?: number; blob?: Blob; done?: boolean; error?: string }>) => {
      const { key, i, blob, done, error } = e.data;
      const clip = this.clips[key];
      if (blob && i != null) clip.blobs[i] = blob;
      if (done || error) {
        clip.done = !!done;
        clip.failed = !!error;
        if (error) console.warn("[intro] clipe", key, error);
        waiting.get(key)?.();
        this.onClipReady?.(key);
      }
    };
    const decode = (key: ClipKey) =>
      new Promise<void>((resolve) => {
        waiting.set(key, resolve);
        this.worker!.postMessage({ key, url: this.clips[key].url, fps: FPS, ...size });
      });
    // Clipe A primeiro (desiste após 15 s), depois B e C
    await Promise.race([decode("a"), new Promise((r) => setTimeout(r, 15_000))]);
    void decode("b").then(() => decode("c"));
  }

  hasFrames(key: ClipKey) {
    return this.clips[key].blobs.some(Boolean);
  }

  destroy() {
    this.worker?.terminate();
    for (const b of this.cache.values()) b.close();
    this.cache.clear();
  }

  // ---------------------------------------------------------------- cache de quadros
  private request(key: ClipKey, i: number): ImageBitmap | null {
    const id = `${key}:${i}`;
    const hit = this.cache.get(id);
    if (hit) {
      this.cache.delete(id);
      this.cache.set(id, hit); // marca como recente
      return hit;
    }
    const blob = this.clips[key].blobs[i];
    if (blob && !this.pending.has(id)) {
      this.pending.add(id);
      createImageBitmap(blob).then((bmp) => {
        this.pending.delete(id);
        this.cache.set(id, bmp);
        while (this.cache.size > 60) {
          const oldest = this.cache.keys().next().value!;
          this.cache.get(oldest)?.close();
          this.cache.delete(oldest);
        }
      });
    }
    return null;
  }

  /** Quadro i (ou o último já decodificado antes dele): nunca um quadro em branco. */
  private frame(key: ClipKey, i: number): ImageBitmap | null {
    const count = this.clips[key].blobs.length;
    i = Math.max(0, Math.min(i, Math.max(0, count - 1)));
    for (let j = i; j >= Math.max(0, i - 40); j--) {
      const bmp = this.request(key, j);
      if (bmp) {
        this.last[key] = bmp;
        return bmp;
      }
    }
    return this.last[key] && !this.isClosed(this.last[key]!) ? this.last[key]! : null;
  }

  private isClosed(b: ImageBitmap) {
    return b.width === 0;
  }

  private prefetch(key: ClipKey, i: number) {
    const ahead = this.lastDir >= 0 ? 8 : 3;
    const behind = this.lastDir >= 0 ? 3 : 8;
    for (let j = i - behind; j <= i + ahead; j++) if (j >= 0) this.request(key, j);
  }

  // ---------------------------------------------------------------- desenho
  resize(W: number, H: number) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.canvas, this.tmp]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
    this.canvas.style.width = `${W}px`;
    this.canvas.style.height = `${H}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Camadas a desenhar (quadro, quadro seguinte com alpha fracionário e "costura" entre clipes). */
  private layers(s: number, introT: number): { bmp: ImageBitmap | HTMLImageElement; alpha: number }[] {
    const { key, t } = filmTime(s, introT);
    if (!this.supported || !this.hasFrames(key)) {
      // Sem quadros ainda: a imagem inicial (ou o último quadro do clipe anterior)
      if (key !== "a" && this.hasFrames("a")) {
        const prev = key === "b" ? this.frame("a", Math.round(A_END * FPS)) : this.frame("b", Math.round(B_HOLD * FPS));
        if (prev) return [{ bmp: prev, alpha: 1 }];
      }
      return this.still ? [{ bmp: this.still, alpha: 1 }] : [];
    }
    const f = t * FPS;
    const i = Math.floor(f);
    this.lastDir = Math.sign(f - this.lastFrame) || this.lastDir;
    this.lastFrame = f;
    this.prefetch(key, i);
    const out: { bmp: ImageBitmap | HTMLImageElement; alpha: number }[] = [];
    const a = this.frame(key, i);
    if (a) out.push({ bmp: a, alpha: 1 });
    const frac = f - i;
    if (frac > 0.01) {
      const b = this.request(key, i + 1);
      if (b) out.push({ bmp: b, alpha: frac });
    }
    // Costura: os primeiros 0,5 s de B/C dissolvem a partir do quadro final do clipe anterior
    if ((key === "b" || key === "c") && t < 0.5) {
      const prev = key === "b" ? this.frame("a", Math.round(A_END * FPS)) : this.frame("b", Math.round(B_HOLD * FPS));
      if (prev) out.push({ bmp: prev, alpha: 1 - smooth(t / 0.5) });
    }
    return out;
  }

  draw(s: number, introT: number, L: Layout, plate: Rect | null) {
    const { ctx } = this;
    const { W, H } = L;
    const r = filmRect(s, L);
    const layers = this.layers(s, introT);
    const land = eio(seg(s, 0.75, 0.85));

    if (land > 0 && plate) {
      // ---- pouso na vitrine: recorta o burger com máscara elíptica suave e encolhe até o pedestal
      ctx.clearRect(0, 0, W, H);
      const k = (0.151 * plate.w) / (0.346 * r.w);
      const tx = plate.x + 0.4155 * plate.w;
      const ty = plate.y + 0.808 * plate.h - (0.833 - 0.53) * r.h * k;
      const cx = lerp(r.x + 0.493 * r.w, tx, land);
      const cy = lerp(r.y + 0.53 * r.h, ty, land);
      const sc = lerp(1, k, land);
      const w = r.w * sc;
      const h = r.h * sc;
      const t = this.tctx;
      t.save();
      t.setTransform(this.ctx.getTransform());
      t.clearRect(0, 0, W, H);
      for (const l of layers) {
        t.globalAlpha = l.alpha;
        t.drawImage(l.bmp, cx - 0.493 * w, cy - 0.53 * h, w, h);
      }
      t.globalAlpha = 1;
      const R = lerp(3, 1, clamp(land * 3));
      const rx = 0.2 * w * R;
      const ry = 0.36 * h * R;
      t.translate(cx, cy);
      t.scale(rx, ry);
      const g = t.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(0.8, "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      t.globalCompositeOperation = "destination-in";
      t.fillStyle = g;
      t.fillRect(-cx / rx, -cy / ry, W / rx, H / ry);
      t.restore();
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.tmp, 0, 0);
      ctx.restore();
      return;
    }

    ctx.fillStyle = STAGE_BG;
    ctx.fillRect(0, 0, W, H);
    for (const l of layers) {
      ctx.globalAlpha = l.alpha;
      ctx.drawImage(l.bmp, r.x, r.y, r.w, r.h);
      // "Estica" as 2 linhas do topo até o alto da página: o frasco e o molho entram pela borda
      if (r.y > 0) {
        const sh = (l.bmp.height * 2) / 900;
        ctx.drawImage(l.bmp, 0, 0, l.bmp.width, sh, r.x, 0, r.w, r.y + 1);
      }
    }
    ctx.globalAlpha = 1;
    // Esfumaça laterais e base contra a página
    const fe = Math.max(40, 0.04 * r.w);
    const grad = (x0: number, y0: number, x1: number, y1: number) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, STAGE_BG);
      g.addColorStop(1, "rgba(17,14,9,0)");
      return g;
    };
    const bottom = r.y + r.h;
    ctx.fillStyle = grad(r.x, 0, r.x + fe, 0);
    ctx.fillRect(r.x, 0, fe, bottom);
    ctx.fillStyle = grad(r.x + r.w, 0, r.x + r.w - fe, 0);
    ctx.fillRect(r.x + r.w - fe, 0, fe, bottom);
    ctx.fillStyle = grad(0, bottom, 0, bottom - fe);
    ctx.fillRect(r.x, bottom - fe, r.w, fe);
    ctx.fillStyle = STAGE_BG;
    if (r.x > 0) ctx.fillRect(0, 0, r.x + 1, H);
    if (r.x + r.w < W) ctx.fillRect(r.x + r.w - 1, 0, W - r.x - r.w + 1, H);
    if (bottom < H) ctx.fillRect(0, bottom - 1, W, H - bottom + 1);
  }
}
