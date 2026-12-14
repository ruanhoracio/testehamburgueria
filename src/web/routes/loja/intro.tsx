import { useEffect, useRef } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import Lenis from "lenis";
import { useStore } from "@/lib/queries";
import { waLink } from "@/lib/text";
import { WhatsAppIcon } from "@/components/store/whatsapp-fab";
import { IntroFilm, STAGE_BG, clamp, eio, eout, filmRect, lerp, seg, smooth, type Layout, type Rect } from "@/lib/intro-film";

/**
 * Abertura animada (/): o burger é montado camada por camada conforme o cliente rola a tela,
 * e no fim pousa na vitrine com o convite para o cardápio. O link principal da loja
 * abre sempre aqui; só o QR da mesa (link antigo /?mesa=N) vai direto ao cardápio.
 */
export function IntroPage() {
  const [params] = useSearchParams();
  const mesa = params.get("mesa");
  if (mesa) return <Navigate to={`/cardapio?mesa=${encodeURIComponent(mesa)}`} replace />;
  return <IntroStory />;
}

// Rótulos das camadas (seção 2): início da linha (x de design) e centro (y de design);
// no celular, o ponto do quadro do filme de onde a linha sai.
const LABELS = [
  { text: "Pão brioche", x: 874, y: 239, fx: 0.612, fy: 0.232 },
  { text: "Molho da casa", x: 866, y: 335, fx: 0.595, fy: 0.357 },
  { text: "Smash duplo", x: 898, y: 531, fx: 0.617, fy: 0.598 },
  { text: "Picles", x: 866, y: 623, fx: 0.598, fy: 0.71 },
];
// Etiquetas da vitrine (seção 3), em frações da imagem da vitrine
const TAGS = [
  { text: "Clássico", x: 0.0993, y: 0.479 },
  { text: "Bacon", x: 0.268, y: 0.421 },
  { text: "Brasa", x: 0.4174, y: 0.495 },
  { text: "Frango", x: 0.568, y: 0.321 },
  { text: "Picante", x: 0.72, y: 0.509 },
  { text: "Salada", x: 0.8917, y: 0.396 },
];
const PLATE_RATIO = 1086 / 1920;

function Arrow() {
  return (
    <svg viewBox="0 0 22 12" aria-hidden className="intro-arrow">
      <path d="M0 6h20M15 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function IntroStory() {
  const store = useStore();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current!;
    const $ = <T extends HTMLElement = HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
    const $$ = (sel: string) => Array.from(el.querySelectorAll<HTMLElement>(sel));
    const story = $("#story");
    const stage = $("#stage");
    const canvas = $<HTMLCanvasElement>("#cv");
    const plateImg = $<HTMLImageElement>("#plate");
    const s1 = $$(".s1");
    const s2t = $("#s2t");
    const labs = $$(".lab");
    const arrows = $$(".arw");
    const dashes = $("#dash");
    const dashBars = $$("#dash span");
    const s3t = $("#s3t");
    const tags = $$(".tag");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const film = new IntroFilm(canvas);
    let L: Layout = { W: 1, H: 1, u: 1, desktop: true };
    let plate: Rect = { x: 0, y: 0, w: 1, h: 1 };
    let span = 1; // comprimento da rolagem da história, em px

    const layout = () => {
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      const desktop = W > 820;
      const u = desktop ? Math.min(W / 1440, H / 810) : 1;
      L = { W, H, u, desktop };
      el.classList.toggle("desk", desktop);
      el.classList.toggle("mob", !desktop);
      el.style.setProperty("--u", `${u}px`);
      span = (desktop ? 6 : 5.2) * H;
      story.style.height = `${H + span}px`;
      film.resize(W, H);
      if (desktop) {
        const w = 1440 * u;
        plate = { x: W / 2 - w / 2, y: H / 2 - 405 * u, w, h: w * PLATE_RATIO };
      } else {
        const w = 1.04 * W;
        const h = w * PLATE_RATIO;
        const top = s3t.offsetTop + s3t.offsetHeight + 24;
        const bottom = H - 70;
        plate = { x: (W - w) / 2, y: top + Math.max(0, (bottom - top - h) / 2), w, h };
      }
      Object.assign(plateImg.style, { left: `${plate.x}px`, top: `${plate.y}px`, width: `${plate.w}px`, height: `${plate.h}px` });
      tags.forEach((t, i) => {
        t.style.left = `${plate.x + TAGS[i].x * plate.w}px`;
        t.style.top = `${plate.y + TAGS[i].y * plate.h}px`;
      });
    };

    const show = (node: HTMLElement, o: number, ty = 0) => {
      node.style.opacity = String(o);
      node.style.visibility = o <= 0.001 ? "hidden" : "visible";
      node.style.translate = `0 ${ty}px`;
    };

    const placeLabels = (s: number) => {
      const { W, H, u, desktop } = L;
      const r = filmRect(s, L);
      labs.forEach((lab, i) => {
        const d = LABELS[i];
        let x0: number, x1: number, y: number;
        if (desktop) {
          x0 = W / 2 + (d.x - 720) * u;
          x1 = W / 2 + 240 * u;
          y = H / 2 + (d.y - 405) * u;
        } else {
          x0 = r.x + d.fx * r.w + 7;
          x1 = 0.655 * W;
          y = r.y + d.fy * r.h;
        }
        const grow = eout(seg(s, 0.36 + 0.012 * i, 0.4 + 0.012 * i));
        const line = lab.firstElementChild as HTMLElement;
        lab.style.left = `${x0}px`;
        lab.style.top = `${y}px`;
        line.style.width = `${Math.max(0, x1 - x0)}px`;
        line.style.transform = `scaleX(${lerp(0.2, 1, grow)})`;
        const o = smooth(seg(s, 0.36 + 0.012 * i, 0.4 + 0.012 * i)) * (1 - smooth(seg(s, 0.555, 0.585)));
        show(lab, o);
      });
    };

    const lenis = new Lenis({ duration: 1.35, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)), smoothWheel: true, autoRaf: false });
    const goTo = (s: number) => lenis.scrollTo(s * span, { duration: 1.2 });
    const prev = $("#arw-prev");
    const next = $("#arw-next");
    const onPrev = () => goTo(0.3);
    const onNext = () => goTo(0.4);
    prev.addEventListener("click", onPrev);
    next.addEventListener("click", onNext);

    let raf = 0;
    const frame = (now: number) => {
      lenis.raf(now);
      const s = clamp(window.scrollY / span);
      const { H, u } = L;
      const introT = reduced ? 99 : film.introStart ? (now - film.introStart) / 1000 : 0;

      film.draw(s, Math.min(introT, 4.2), L, plate);

      // Seção 1
      const o1 = 1 - smooth(seg(s, 0.02, 0.085));
      for (const n of s1) show(n, o1, -seg(s, 0, 0.1) * 60 * u);
      // Seção 2
      const inT = smooth(seg(s, 0.06, 0.12));
      const outT = smooth(seg(s, 0.6, 0.72));
      show(s2t, inT * (1 - outT), (1 - eout(seg(s, 0.06, 0.13))) * 26 * u - eio(seg(s, 0.6, 0.72)) * 0.28 * H);
      placeLabels(s);
      const ao = smooth(seg(s, 0.1, 0.14)) * (1 - smooth(seg(s, 0.58, 0.66)));
      for (const a of arrows) show(a, ao);
      dashBars.forEach((b, i) => b.classList.toggle("on", i === (s < 0.08 ? 0 : 1)));
      show(dashes, 1 - smooth(seg(s, 0.68, 0.76)));
      // Seção 3
      plateImg.style.opacity = String(smooth(seg(s, 0.765, 0.845)));
      show(s3t, smooth(seg(s, 0.8, 0.88)), (1 - eout(seg(s, 0.8, 0.88))) * 30 * u);
      tags.forEach((t, i) => show(t, smooth(seg(s, 0.83 + 0.01 * i, 0.89 + 0.01 * i)), (1 - eout(seg(s, 0.83 + 0.01 * i, 0.89 + 0.01 * i))) * 10));

      raf = requestAnimationFrame(frame);
    };

    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(stage);
    film.onClipReady = (key) => {
      if (key === "a" && !film.introStart) film.introStart = performance.now();
    };
    void film.load(!L.desktop).then(() => {
      if (!film.introStart) film.introStart = performance.now();
    });
    raf = requestAnimationFrame(frame);

    // Entrada do texto da seção 1
    const reveal = $$(".reveal");
    let failsafe = 0;
    if (!reduced) {
      for (const n of reveal) n.style.opacity = "0";
      void document.fonts.ready.then(() => {
        reveal.forEach((n, i) =>
          n.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], {
            duration: 1000, delay: 150 + 80 * i, easing: "cubic-bezier(.2,.7,.2,1)", fill: "forwards",
          }),
        );
      });
      failsafe = window.setTimeout(() => reveal.forEach((n) => (n.style.opacity = "1")), 2600);
    }

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(failsafe);
      ro.disconnect();
      prev.removeEventListener("click", onPrev);
      next.removeEventListener("click", onNext);
      lenis.destroy();
      film.destroy();
      window.scrollTo(0, 0); // o cardápio abre no topo
    };
  }, []);

  const phone = store.data?.whatsapp;

  return (
    <div id="intro" ref={root} className="desk" style={{ background: STAGE_BG }}>
      <style>{INTRO_CSS}</style>

      <nav id="nav" aria-label="Principal">
        <Link to="/cardapio" className="nav-skip">Pular abertura</Link>
        <Link to="/cardapio" className="nav-logo" aria-label="Brasa Burger — ver cardápio">
          <img src="/brand/logo-dark.svg" alt="Brasa Burger" />
        </Link>
        <div className="nav-links">
          <Link to="/cardapio">Burgers</Link>
          <Link to="/cardapio">Porções</Link>
          <Link to="/cardapio">Bebidas</Link>
        </div>
        <Link to="/cardapio" className="pill nav-pill">Pedir agora</Link>
      </nav>

      <section id="story" aria-label="Como montamos nosso burger">
        <div id="stage">
          <img id="plate" src="/intro/plate.webp" alt="" decoding="async" />
          <canvas id="cv" aria-hidden />

          {/* Seção 1 */}
          <div id="s1a" className="s1">
            <p className="eb reveal">Brasa Burger · O verdadeiro sabor</p>
            <h1 className="h reveal">Burgers<br />montados<br /><span className="hl">camada</span><br /><span className="hl">a camada.</span></h1>
            <Link to="/cardapio" className="pill reveal only-desk">Pedir agora <Arrow /></Link>
          </div>
          <div id="s1b" className="s1">
            <h2 className="h wide reveal only-desk">Na brasa,<br />na hora.</h2>
            <p className="p reveal">Carne fresca, ingredientes de verdade, montados com cuidado e selados na chapa para o máximo de sabor em cada mordida.</p>
            <Link to="/cardapio" className="pill only-mob">Pedir agora <Arrow /></Link>
          </div>

          {/* Seção 2 */}
          <div id="s2t">
            <p className="eb">A montagem</p>
            <h2 className="h">Sabor em <span className="hl">cada camada.</span></h2>
          </div>
          {LABELS.map((l) => (
            <div key={l.text} className="lab"><i /><span>{l.text}</span></div>
          ))}
          <button id="arw-prev" type="button" className="arw" aria-label="Voltar"><svg viewBox="0 0 26 44" aria-hidden><path d="M24 2L3 22l21 20" fill="none" stroke="currentColor" strokeWidth="2" /></svg></button>
          <button id="arw-next" type="button" className="arw" aria-label="Avançar"><svg viewBox="0 0 26 44" aria-hidden><path d="M2 2l21 20L2 42" fill="none" stroke="currentColor" strokeWidth="2" /></svg></button>
          <div id="dash" aria-hidden><span /><span /><span /></div>

          {/* Seção 3 */}
          <div id="s3t">
            <h2 className="h">Um burger para<br /><span className="hl">cada fome.</span></h2>
            <p className="sub">O cardápio da casa.</p>
            <Link to="/cardapio" className="pill fill">Ver cardápio <Arrow /></Link>
          </div>
          {TAGS.map((t) => (
            <div key={t.text} className="tag"><span>{t.text}</span><i /></div>
          ))}
        </div>
      </section>

      {phone && (
        <a id="chat" href={waLink(phone, "Olá! Vim pelo site da Brasa Burger.")} target="_blank" rel="noopener noreferrer" aria-label="Falar com a loja no WhatsApp">
          <WhatsAppIcon />
        </a>
      )}
    </div>
  );
}

/* Estilos da abertura: unidades de design em --u (quadro 1440×810 no desktop). */
const INTRO_CSS = `
#intro { --red:#dd042e; --red-text:#ff4a63; --ink:#f2f2f2; color:var(--ink); min-height:100svh; }
#intro .u { }
#story { position:relative; }
#stage { position:sticky; top:0; height:100svh; overflow:hidden; }
#cv { position:absolute; inset:0; display:block; }
#plate { position:absolute; opacity:0; pointer-events:none; user-select:none; }
#stage > div, #stage > button { position:absolute; }
#stage a, #stage button { pointer-events:auto; }

/* Tipografia da marca */
#intro .eb { font-family:var(--font-body); font-weight:700; text-transform:uppercase; color:var(--red-text); letter-spacing:.16em; line-height:1; }
#intro .h { font-family:var(--font-heading); font-weight:900; font-stretch:125%; text-transform:uppercase; line-height:.98; letter-spacing:-.01em; color:var(--ink); }
#intro .h .hl { color:var(--red-text); }
#intro .p { font-family:var(--font-body); font-weight:500; line-height:1.45; color:rgb(242 242 242 / .86); }
#intro .sub { font-family:var(--font-body); font-weight:600; font-style:italic; color:rgb(242 242 242 / .86); }
#intro .pill { display:inline-flex; align-items:center; border:1.5px solid var(--red); border-radius:999px; color:var(--ink); font-family:var(--font-body); font-weight:700; text-transform:uppercase; letter-spacing:.14em; white-space:nowrap; transition:background-color .2s, color .2s; }
#intro .pill:hover { background:var(--red); }
#intro .pill.fill { background:var(--red); color:#fff; box-shadow:0 10px 30px rgb(221 4 46 / .45); }
#intro .pill.fill:hover { background:#b8031f; }
#intro .pill:focus-visible, #intro a:focus-visible, #intro button:focus-visible { outline:2px solid var(--red-text); outline-offset:3px; }
#intro .intro-arrow { flex:none; }

/* Navegação fixa */
#nav { position:fixed; inset:0 0 auto 0; z-index:20; display:flex; align-items:center; background:linear-gradient(180deg, rgb(17 14 9 / .85), transparent); }
#nav .nav-skip { font-family:var(--font-body); font-weight:600; color:rgb(242 242 242 / .75); text-decoration:underline; text-underline-offset:4px; }
#nav .nav-skip:hover { color:var(--ink); }
#nav .nav-logo { position:absolute; left:50%; transform:translate(-50%,-50%); }
#nav .nav-logo img { display:block; width:auto; }
#nav .nav-links { margin-left:auto; display:flex; }
#nav .nav-links a { font-family:var(--font-body); font-weight:700; text-transform:uppercase; letter-spacing:.14em; color:var(--ink); }
#nav .nav-links a:hover { color:var(--red-text); }
#nav .nav-pill { color:var(--red-text); }
#nav .nav-pill:hover { color:#fff; }

/* Rótulos, setas, traços e etiquetas */
.lab { display:flex; align-items:center; translate:0 0; transform:translateY(-50%); white-space:nowrap; pointer-events:none; }
.lab i { display:block; height:1.5px; background:var(--ink); transform-origin:left center; flex:none; }
.lab span { font-family:var(--font-body); font-weight:700; text-transform:uppercase; letter-spacing:.15em; color:var(--ink); }
.arw { color:var(--ink); background:none; border:0; cursor:pointer; padding:0; }
.arw:hover { color:var(--red-text); }
.arw svg { width:100%; height:100%; display:block; }
#dash { display:flex; left:50%; transform:translateX(-50%); }
#dash span { display:block; height:2.5px; background:rgb(242 242 242 / .85); transition:background-color .4s; }
#dash span.on { background:var(--red); }
.tag { display:flex; flex-direction:column; align-items:center; transform:translate(-50%,-50%); pointer-events:none; }
.tag span { font-family:var(--font-heading); font-weight:800; font-stretch:115%; text-transform:uppercase; letter-spacing:.15em; text-indent:.15em; color:var(--ink); text-shadow:0 2px 10px rgb(0 0 0 / .8); }
.tag i { display:block; width:1.5px; background:var(--red); }
#chat { position:fixed; z-index:21; display:flex; align-items:center; justify-content:center; border-radius:999px; background:var(--red); color:#fff; box-shadow:0 10px 30px rgb(221 4 46 / .45); }
#chat svg { width:46%; height:46%; }

/* ---------- Desktop: quadro de 1440×810 centralizado ---------- */
#intro.desk #nav { height:calc(72 * var(--u)); padding:0 calc(28 * var(--u)); }
#intro.desk .nav-skip { font-size:calc(13 * var(--u)); }
#intro.desk .nav-logo { top:calc(40 * var(--u)); }
#intro.desk .nav-logo img { height:calc(60 * var(--u)); }
#intro.desk .nav-links { gap:calc(35 * var(--u)); }
#intro.desk .nav-links a { font-size:calc(13 * var(--u)); }
#intro.desk .nav-pill { margin-left:calc(28 * var(--u)); height:calc(40 * var(--u)); padding:0 calc(20 * var(--u)); font-size:calc(12.5 * var(--u)); }
#intro.desk .eb { font-size:calc(15 * var(--u)); }
#intro.desk .h { font-size:calc(50 * var(--u)); }
#intro.desk .h.wide { letter-spacing:.02em; }
#intro.desk .p { font-size:calc(19 * var(--u)); width:calc(380 * var(--u)); margin-top:calc(20 * var(--u)); }
#intro.desk .pill { height:calc(54 * var(--u)); padding:0 calc(28 * var(--u)); font-size:calc(14 * var(--u)); gap:calc(18 * var(--u)); }
#intro.desk .intro-arrow { width:calc(22 * var(--u)); height:calc(12 * var(--u)); }
#intro.desk .only-mob { display:none; }
#intro.desk #s1a { left:calc(50% - 646 * var(--u)); top:calc(50% - 205 * var(--u)); }
#intro.desk #s1a .h { margin:calc(24 * var(--u)) 0 calc(26 * var(--u)); }
#intro.desk #s1b { left:calc(50% + 268 * var(--u)); top:calc(50% - 150 * var(--u)); }
#intro.desk #s2t { left:50%; top:calc(50% - 347 * var(--u)); transform:translateX(-50%); text-align:center; white-space:nowrap; }
#intro.desk #s2t .h { font-size:calc(46 * var(--u)); margin-top:calc(22 * var(--u)); }
#intro.desk .lab span { font-size:calc(17 * var(--u)); margin-left:calc(12 * var(--u)); }
#intro.desk .arw { width:calc(20 * var(--u)); height:calc(40 * var(--u)); top:calc(50% + 27 * var(--u)); }
#intro.desk #arw-prev { left:calc(28 * var(--u)); }
#intro.desk #arw-next { right:calc(28 * var(--u)); }
#intro.desk #dash { top:calc(50% + 388 * var(--u)); gap:calc(16 * var(--u)); }
#intro.desk #dash span { width:calc(44 * var(--u)); }
#intro.desk #s3t { left:calc(50% - 644 * var(--u)); top:calc(50% - 315 * var(--u)); }
#intro.desk #s3t .sub { font-size:calc(24 * var(--u)); margin-top:calc(10 * var(--u)); }
#intro.desk #s3t .pill { margin-top:calc(24 * var(--u)); height:calc(56 * var(--u)); padding:0 calc(34 * var(--u)); }
#intro.desk .tag span { font-size:calc(16 * var(--u)); }
#intro.desk .tag i { height:calc(20 * var(--u)); margin-top:calc(8 * var(--u)); }
#intro.desk #chat { width:calc(72 * var(--u)); height:calc(72 * var(--u)); right:calc(26 * var(--u)); bottom:calc(50vh - 392 * var(--u)); }

/* ---------- Celular e retrato estreito ---------- */
#intro.mob #nav { height:64px; padding:0 18px; }
#intro.mob .nav-skip { font-size:12px; }
#intro.mob .nav-logo { top:32px; }
#intro.mob .nav-logo img { height:clamp(34px, 10vw, 44px); }
#intro.mob .nav-links { display:none; }
#intro.mob .nav-pill { margin-left:auto; height:32px; padding:0 12px; font-size:10px; letter-spacing:.1em; }
#intro.mob .eb { font-size:11px; }
#intro.mob .h { font-size:clamp(27px, 8.4vw, 46px); }
#intro.mob .p { font-size:clamp(15px, 2.3vw, 19px); max-width:330px; }
#intro.mob .pill { height:44px; padding:0 18px; font-size:11.5px; gap:12px; }
#intro.mob .intro-arrow { width:18px; height:10px; }
#intro.mob .only-desk { display:none; }
#intro.mob #s1a { left:22px; top:84px; right:22px; }
#intro.mob #s1a .h { margin-top:14px; }
#intro.mob #s1b { left:22px; right:22px; bottom:84px; }
#intro.mob #s1b .pill { margin-top:16px; }
#intro.mob #s2t { left:22px; right:22px; top:84px; text-align:center; }
#intro.mob #s2t .h { font-size:clamp(22px, 6.6vw, 40px); margin-top:12px; }
#intro.mob .lab span { font-size:10.5px; margin-left:7px; }
#intro.mob .arw { display:none; }
#intro.mob #dash { bottom:22px; gap:10px; }
#intro.mob #dash span { width:28px; }
#intro.mob #s3t { left:22px; right:22px; top:84px; }
#intro.mob #s3t .sub { font-size:17px; margin-top:6px; }
#intro.mob #s3t .pill { margin-top:14px; height:48px; padding:0 22px; }
#intro.mob .tag span { font-size:9.5px; }
#intro.mob .tag i { height:8px; margin-top:5px; }
#intro.mob #chat { width:52px; height:52px; right:16px; bottom:16px; }
`;
