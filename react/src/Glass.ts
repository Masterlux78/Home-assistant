// Glas mode: gør mørke flader i Hjem-kortene, pop-ups, øen og søgningen til frostet glas over Hjem Glas-gradienten.
// Knappen "Glas" i topbjælken (hændelsen "hjem-glas-toggle") åbner en vælger med farveskemaer og "Fra". Valget huskes pr. skærm i localStorage.
// Motoren ændrer kun inline-stil på de elementer, den selv har gjort til glas, og lægger alt tilbage, når den slås fra.

const KEY = "hjem-glas";
type Theme = { id: string; name: string; bg: string; pop: string; dim: string };
const rg = (...l: string[]) => l.join(", ");
const THEMES: Theme[] = [
  { id: "solnedgang", name: "Solnedgang", pop: "rgba(28,14,48,.62)", dim: "rgba(10,5,30,.32)", bg: rg(
    "radial-gradient(60% 70% at 8% 100%, #4f8ff7 0%, transparent 60%)", "radial-gradient(55% 60% at 100% 100%, #ffb3a8 0%, transparent 65%)",
    "radial-gradient(70% 80% at 85% 10%, #ff2d55 0%, transparent 60%)", "radial-gradient(60% 70% at 30% 0%, #8e3ad6 0%, transparent 70%)",
    "linear-gradient(120deg, #7b3fe4 0%, #d6337f 45%, #ff4d4d 70%, #ff8f8f 100%)") },
  { id: "nordlys", name: "Nordlys", pop: "rgba(6,22,30,.66)", dim: "rgba(0,8,16,.35)", bg: rg(
    "radial-gradient(50% 60% at 20% 20%, #2ee59d 0%, transparent 65%)", "radial-gradient(45% 55% at 75% 30%, #19c3e6 0%, transparent 60%)",
    "radial-gradient(60% 60% at 90% 90%, #8a4dff 0%, transparent 65%)", "radial-gradient(50% 50% at 10% 95%, #0f6b8f 0%, transparent 70%)",
    "linear-gradient(160deg, #041a2b 0%, #06304a 40%, #0b2a4f 70%, #1d1146 100%)") },
  { id: "hav", name: "Hav", pop: "rgba(6,20,44,.64)", dim: "rgba(0,10,30,.32)", bg: rg(
    "radial-gradient(60% 60% at 15% 85%, #00c6ff 0%, transparent 60%)", "radial-gradient(55% 60% at 85% 15%, #4facfe 0%, transparent 60%)",
    "radial-gradient(50% 50% at 60% 60%, #6dd5ed 0%, transparent 65%)", "linear-gradient(135deg, #0b3d91 0%, #1565c0 45%, #0097a7 80%, #26c6da 100%)") },
  { id: "lava", name: "Lava", pop: "rgba(36,10,6,.66)", dim: "rgba(20,4,0,.32)", bg: rg(
    "radial-gradient(55% 60% at 20% 90%, #ffb000 0%, transparent 60%)", "radial-gradient(60% 60% at 85% 20%, #ff3d00 0%, transparent 60%)",
    "radial-gradient(50% 50% at 50% 50%, #ff6a00 0%, transparent 65%)", "linear-gradient(140deg, #3a0a0a 0%, #8b1a00 40%, #e2401c 75%, #ff8a3d 100%)") },
  { id: "skov", name: "Skov", pop: "rgba(8,26,16,.66)", dim: "rgba(0,14,6,.32)", bg: rg(
    "radial-gradient(55% 60% at 15% 20%, #a8e063 0%, transparent 60%)", "radial-gradient(60% 60% at 85% 85%, #11998e 0%, transparent 60%)",
    "radial-gradient(45% 50% at 70% 25%, #38ef7d 0%, transparent 60%)", "linear-gradient(150deg, #0b3d2e 0%, #14613f 45%, #1e8a4c 75%, #56ab2f 100%)") },
  { id: "rose", name: "Rosé", pop: "rgba(48,18,40,.62)", dim: "rgba(30,6,24,.30)", bg: rg(
    "radial-gradient(55% 60% at 10% 15%, #ffd1dc 0%, transparent 60%)", "radial-gradient(60% 60% at 90% 90%, #c3a6ff 0%, transparent 60%)",
    "radial-gradient(50% 55% at 80% 15%, #ff9a9e 0%, transparent 60%)", "linear-gradient(135deg, #e96f9b 0%, #f4a0b5 40%, #d8a7e8 75%, #a88beb 100%)") },
  { id: "citrus", name: "Citrus", pop: "rgba(40,28,4,.64)", dim: "rgba(24,14,0,.30)", bg: rg(
    "radial-gradient(55% 60% at 15% 85%, #fff200 0%, transparent 60%)", "radial-gradient(55% 60% at 85% 15%, #ff7e00 0%, transparent 60%)",
    "radial-gradient(45% 50% at 60% 55%, #a8e000 0%, transparent 60%)", "linear-gradient(130deg, #f7971e 0%, #ffd200 50%, #9bd400 100%)") },
  { id: "midnat", name: "Midnat", pop: "rgba(10,10,30,.70)", dim: "rgba(0,0,10,.25)", bg: rg(
    "radial-gradient(50% 55% at 20% 15%, #3b2c8f 0%, transparent 65%)", "radial-gradient(55% 60% at 85% 85%, #1f4fa8 0%, transparent 65%)",
    "radial-gradient(40% 45% at 75% 20%, #6a2c91 0%, transparent 60%)", "linear-gradient(160deg, #05060f 0%, #0b1030 50%, #141a45 100%)") },
  { id: "is", name: "Is", pop: "rgba(14,28,44,.66)", dim: "rgba(0,10,24,.30)", bg: rg(
    "radial-gradient(55% 60% at 15% 15%, #e0f7ff 0%, transparent 60%)", "radial-gradient(55% 60% at 85% 85%, #7fb8ff 0%, transparent 60%)",
    "radial-gradient(45% 50% at 80% 20%, #b8e6ff 0%, transparent 60%)", "linear-gradient(140deg, #5a8bd6 0%, #8ec5fc 45%, #c2e9fb 75%, #a1c4fd 100%)") },
  { id: "neon", name: "Neon", pop: "rgba(16,6,30,.70)", dim: "rgba(0,0,10,.25)", bg: rg(
    "radial-gradient(45% 50% at 15% 85%, #00f0ff 0%, transparent 60%)", "radial-gradient(45% 50% at 85% 15%, #ff00c8 0%, transparent 60%)",
    "radial-gradient(40% 45% at 60% 60%, #7a00ff 0%, transparent 60%)", "linear-gradient(150deg, #0a0118 0%, #1a0533 50%, #12002a 100%)") },
  { id: "grafit", name: "Grafit", pop: "rgba(20,20,24,.70)", dim: "rgba(0,0,0,.25)", bg: rg(
    "radial-gradient(50% 55% at 15% 20%, #8e9aaf 0%, transparent 60%)", "radial-gradient(55% 60% at 85% 85%, #5c6476 0%, transparent 60%)",
    "linear-gradient(150deg, #1c1f26 0%, #343a46 50%, #59606e 100%)") },
];
const TKEY = "hjem-glas-tema";
let theme: Theme = THEMES[0];
try { theme = THEMES.find((t) => t.id === localStorage.getItem(TKEY)) || THEMES[0]; } catch { /* ok */ }
const BGNOW = () => theme.bg;
const PATHS = /^\/(hjem-nyt|hjem-glas)(\/|$)/;
const SKIP = new Set(["CANVAS", "IMG", "VIDEO", "SVG", "PATH", "IFRAME", "HA-ICON", "STYLE", "SCRIPT", "INPUT", "TEXTAREA"]);

let on = false;
try { on = localStorage.getItem(KEY) === "1"; } catch { /* privat vindue */ }

type Orig = { bg: string; bgp: string; bf: string; wbf: string; bc: string; bcp: string; col?: string; colp?: string };
const touched = new Map<HTMLElement, Orig>();
const glassed = new WeakSet<Element>();
let watched = new WeakSet<Node>();
const observers: MutationObserver[] = [];
const overlayRoots = new WeakSet<Node>();   // pop-ups og søgning: mørkere, tættere glas, så de kan læses

/* ---------- farver: alle CSS-farver (også oklch) læses via et 1×1-lærred ---------- */
const cv = document.createElement("canvas"); cv.width = cv.height = 1;
const cx = cv.getContext("2d", { willReadFrequently: true })!;
const cache = new Map<string, [number, number, number, number] | null>();
function rgba(c: string): [number, number, number, number] | null {
  if (!c || c === "transparent" || c === "none") return null;
  if (cache.has(c)) return cache.get(c)!;
  let out: [number, number, number, number] | null = null;
  try { cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; out = [d[0], d[1], d[2], d[3] / 255]; } catch { out = null; }
  cache.set(c, out); return out;
}
const lum = (c: [number, number, number, number]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function gradDark(img: string) {
  const cols = img.match(/(rgba?|oklch|oklab|hsla?|color)\([^()]*\)|#[0-9a-f]{3,8}\b/gi) || [];
  const ok = cols.map(rgba).filter((x): x is [number, number, number, number] => !!x && x[3] > 0.3);
  if (!ok.length) return false;
  return ok.reduce((a, c) => a + lum(c), 0) / ok.length < 75;
}

/** Ligger elementet på en lys flade (fx knoppen i en tændt kontakt)? Så er det mørke med vilje. */
function onLight(el: Element) {
  let n: any = el.parentNode;
  for (let i = 0; n && i < 6; i++) {
    if (n instanceof ShadowRoot) n = n.host;
    if (!(n instanceof Element) || n === document.body || n === document.documentElement || n.tagName === "HUI-VIEW-BACKGROUND") return false;
    if (glassed.has(n)) return false;
    const c = rgba(getComputedStyle(n).backgroundColor);
    if (c && c[3] > 0.5) return lum(c) > 170;
    n = n.parentNode;
  }
  return false;
}

function insideGlass(el: Element) {
  let n: any = el.parentNode;
  for (let i = 0; n && i < 40; i++) {
    if (n instanceof ShadowRoot) n = n.host;
    if (glassed.has(n)) return true;
    n = n.parentNode;
  }
  return false;
}

/** Ligger elementet (også gennem shadow DOM) under noget med data-noglas? */
function noGlas(el: Element) {
  let n: any = el;
  for (let i = 0; n && i < 12; i++) {
    if (n.closest?.("[data-noglas]")) return true;
    const r = n.getRootNode?.(); n = r instanceof ShadowRoot ? r.host : null;
  }
  return false;
}

/* ---------- ét element ---------- */
function glassEl(el: HTMLElement) {
  if (glassed.has(el) || SKIP.has(el.tagName) || noGlas(el)) return;
  const cs = getComputedStyle(el);
  const bgc = rgba(cs.backgroundColor), img = cs.backgroundImage;
  const darkColor = !!bgc && bgc[3] > 0.35 && lum(bgc) < 70;
  const darkGrad = !!img && img !== "none" && !/url\(/.test(img) && /gradient/.test(img) && gradDark(img);
  if (!darkColor && !darkGrad) return;
  const w = el.offsetWidth, h = el.offsetHeight;
  if (w * h < 300 || onLight(el)) return;
  const big = w * h > 30000 || parseFloat(cs.borderTopLeftRadius) >= 14;
  const nested = insideGlass(el);
  const overlay = overlayRoots.has(el.getRootNode()) || !!el.closest(".command-overlay");
  const s = el.style;
  touched.set(el, { bg: s.getPropertyValue("background"), bgp: s.getPropertyPriority("background"), bf: s.getPropertyValue("backdrop-filter"), wbf: s.getPropertyValue("-webkit-backdrop-filter"),
    bc: s.getPropertyValue("border-color"), bcp: s.getPropertyPriority("border-color") });
  const fill = overlay && big && !nested ? theme.pop : big ? (nested ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.13)") : "rgba(255,255,255,.10)";
  s.setProperty("background", fill, "important");
  if (big && !nested) { const f = overlay ? "blur(34px) saturate(160%)" : "blur(22px) saturate(150%)"; s.setProperty("backdrop-filter", f); s.setProperty("-webkit-backdrop-filter", f); }
  const bd = rgba(cs.borderTopColor);
  if (parseFloat(cs.borderTopWidth) > 0 && bd && lum(bd) < 110) s.setProperty("border-color", "rgba(255,255,255,.2)", "important");
  glassed.add(el);
}

/* ---------- grå tekst bliver lysere, så den kan læses på den farverige baggrund ---------- */
const lit = new WeakSet<Element>();
function liftText(el: HTMLElement) {
  if (lit.has(el)) return;
  let own = false; for (const n of el.childNodes) if (n.nodeType === 3 && n.textContent!.trim()) { own = true; break; }
  if (!own) return;
  const c = rgba(getComputedStyle(el).color); if (!c) return;
  const spread = Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]), L = lum(c);
  if (spread > 40 || L < 70 || L > 205) return;   // farvet, mørk (står på lys flade) eller allerede lys tekst
  const s = el.style, o = touched.get(el) || { bg: s.getPropertyValue("background"), bgp: s.getPropertyPriority("background"), bf: s.getPropertyValue("backdrop-filter"),
    wbf: s.getPropertyValue("-webkit-backdrop-filter"), bc: s.getPropertyValue("border-color"), bcp: s.getPropertyPriority("border-color") };
  o.col = s.getPropertyValue("color"); o.colp = s.getPropertyPriority("color"); touched.set(el, o);
  s.setProperty("color", "rgba(255,255,255,.86)", "important"); lit.add(el);
}

/* ---------- et helt træ, også skjulte shadow roots ---------- */
function walk(root: Node) {
  const list: Element[] = root instanceof Element ? [root, ...root.querySelectorAll("*")] : [...(root as ParentNode).querySelectorAll("*")];
  for (const el of list) {
    if (el instanceof HTMLElement) { glassEl(el); if (insideGlass(el) || glassed.has(el)) liftText(el); }
    if (el.shadowRoot) { watch(el.shadowRoot); walk(el.shadowRoot); }
  }
}

/** Holder øje med et træ: nye elementer bliver glas, så snart kortene tegner om. */
function watch(root: Node) {
  if (watched.has(root)) return; watched.add(root);
  let queue: Node[] = [], t = 0;
  const mo = new MutationObserver((recs) => {
    if (!on) return;
    for (const r of recs) r.addedNodes.forEach((n) => n.nodeType === 1 && queue.push(n));
    if (!t) t = requestAnimationFrame(() => { t = 0; const q = queue; queue = []; q.forEach((n) => (n as Element).isConnected && walk(n)); });
  });
  mo.observe(root, { childList: true, subtree: true });
  observers.push(mo);
}

/** Finder Hjem-kortene (og andre egne kort) i hele Home Assistant. */
function discover() {
  if (!on) return;
  const stack: (Document | ShadowRoot)[] = [document];
  while (stack.length) {
    const r = stack.pop()!;
    for (const el of r.querySelectorAll("*")) {
      const t = el.tagName;
      if (t.startsWith("HJEM-") || t === "HUSPLAN-CARD" || el.id === "hjem-island") { if (el.shadowRoot && !watched.has(el.shadowRoot)) { watch(el.shadowRoot); walk(el.shadowRoot); } continue; }
      if (el.shadowRoot) stack.push(el.shadowRoot);
    }
  }
  // pop-ups (div med shadow root) og søgningen ligger direkte i <body> – men aldrig Home Assistant selv
  for (const el of document.body.children) {
    const sr = (el as HTMLElement).shadowRoot;
    if (sr && el.tagName === "DIV" && !watched.has(sr)) { if (el.id !== "hjem-island") overlayRoots.add(sr); watch(sr); walk(sr); }
    if (el.classList.contains("command-overlay")) walk(el);
  }
  viewBackgrounds();
}

/* ---------- sidens baggrund: dashboardet har sin egen farve sat direkte på hui-view-background ---------- */
const views = new Map<HTMLElement, string>();
function findViewBgs(): HTMLElement[] {
  const out: HTMLElement[] = [], stack: (Document | ShadowRoot)[] = [document];
  while (stack.length) {
    const r = stack.pop()!;
    for (const el of r.querySelectorAll("*")) {
      if (el.tagName === "HUI-VIEW-BACKGROUND") out.push(el as HTMLElement);
      else if (el.shadowRoot && !el.tagName.startsWith("HJEM-") && !el.tagName.startsWith("HA-ICON")) stack.push(el.shadowRoot);
    }
  }
  return out;
}
function viewBackgrounds() {
  const here = on && PATHS.test(location.pathname);
  if (here) {
    const dim = night() ? `linear-gradient(${theme.dim}, ${theme.dim}), ` : "";
    for (const el of findViewBgs()) {
      if (!views.has(el)) views.set(el, el.style.getPropertyValue("--view-background"));
      el.style.setProperty("--view-background", `${dim}${BGNOW()}`);
      el.style.setProperty("background-attachment", "fixed");
    }
  } else {
    for (const [el, v] of views) { v ? el.style.setProperty("--view-background", v) : el.style.removeProperty("--view-background"); el.style.removeProperty("background-attachment"); }
    views.clear();
  }
}

/* ---------- baggrund og Home Assistants egne kort ---------- */
const rootStyle = document.createElement("style"); rootStyle.id = "hjem-glas-root";
function night() { try { return (document.querySelector("home-assistant") as any)?.hass?.states["sun.sun"]?.state === "below_horizon"; } catch { return false; } }
function paintRoot() {
  const here = on && PATHS.test(location.pathname);
  if (!here) { rootStyle.remove(); return; }
  const dim = night() ? `linear-gradient(${theme.dim}, ${theme.dim}), ` : "";
  rootStyle.textContent = `html {
    --lovelace-background: ${dim}${BGNOW()} fixed !important;
    --ha-card-background: rgba(255,255,255,.13) !important; --card-background-color: rgba(255,255,255,.13) !important;
    --ha-card-backdrop-filter: blur(22px) saturate(150%) !important; --ha-card-border-color: rgba(255,255,255,.2) !important;
  }`;
  if (!rootStyle.isConnected) document.head.appendChild(rootStyle);
}

/* ---------- body-observatør: nye pop-ups og søgning ---------- */
const bodyMo = new MutationObserver((recs) => {
  if (!on) return;
  for (const r of recs) r.addedNodes.forEach((n) => {
    if (!(n instanceof HTMLElement)) return;
    if (n.shadowRoot) { if (n.id !== "hjem-island") overlayRoots.add(n.shadowRoot); watch(n.shadowRoot); requestAnimationFrame(() => walk(n.shadowRoot!)); }
    else if (n.classList.contains("command-overlay")) requestAnimationFrame(() => walk(n));
  });
});

let timer = 0;
function apply() {
  paintRoot();
  if (on) {
    bodyMo.observe(document.body, { childList: true });
    discover();
    if (!timer) timer = window.setInterval(() => { paintRoot(); discover(); }, 2500);
  } else {
    viewBackgrounds();
    clearInterval(timer); timer = 0; bodyMo.disconnect();
    observers.splice(0).forEach((m) => m.disconnect());
    for (const [el, o] of touched) {
      const s = el.style;
      o.bg ? s.setProperty("background", o.bg, o.bgp) : s.removeProperty("background");
      o.bf ? s.setProperty("backdrop-filter", o.bf) : s.removeProperty("backdrop-filter");
      o.wbf ? s.setProperty("-webkit-backdrop-filter", o.wbf) : s.removeProperty("-webkit-backdrop-filter");
      o.bc ? s.setProperty("border-color", o.bc, o.bcp) : s.removeProperty("border-color");
      if (o.col !== undefined) o.col ? s.setProperty("color", o.col, o.colp) : s.removeProperty("color");
      glassed.delete(el); lit.delete(el);
    }
    touched.clear();
    // næste gang skal alle træer findes igen
    watched = new WeakSet<Node>();
  }
  document.documentElement.toggleAttribute("data-hjem-glas", on);
  window.dispatchEvent(new CustomEvent("hjem-glas", { detail: { on } }));
}

export function setGlass(v: boolean) {
  on = v;
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* ok */ }
  apply();
}

/** Skift farveskema: overlay-glas (pop-ups) har temaets egen farve, så alt glas males om. */
export function setTheme(id: string) {
  theme = THEMES.find((t) => t.id === id) || THEMES[0];
  try { localStorage.setItem(TKEY, theme.id); } catch { /* ok */ }
  if (on) { setGlass(false); setGlass(true); } else setGlass(true);
  window.dispatchEvent(new CustomEvent("hjem-glas-tema", { detail: { id: theme.id } }));
}

/* ---------- vælgeren: åbnes af knappen "Glas" i topbjælken ---------- */
let picker: HTMLElement | null = null;
function closePicker() { if (!picker) return; const p = picker; picker = null; p.shadowRoot!.querySelector(".sheet")!.classList.remove("in"); p.shadowRoot!.querySelector(".bd")!.classList.remove("in"); setTimeout(() => p.remove(), 220); window.removeEventListener("keydown", onKey); }
function onKey(e: KeyboardEvent) { if (e.key === "Escape") closePicker(); }
function renderPicker() {
  if (!picker) return;
  const grid = picker.shadowRoot!.querySelector(".grid")!;
  grid.innerHTML = "";
  const tile = (id: string, name: string, bg: string, sel: boolean, off = false) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "t" + (sel ? " sel" : ""); b.setAttribute("aria-pressed", String(sel));
    b.innerHTML = `<span class="sw${off ? " off" : ""}" style="background:${bg}">${off ? "⦸" : ""}</span><span class="nm"></span>${sel ? '<span class="ck">✓</span>' : ""}`;
    (b.querySelector(".nm") as HTMLElement).textContent = name;
    b.onclick = () => { off ? setGlass(false) : setTheme(id); renderPicker(); };
    grid.appendChild(b);
  };
  tile("fra", "Fra", "linear-gradient(135deg,#2a2f3a,#14171d)", !on, true);
  for (const t of THEMES) tile(t.id, t.name, t.bg, on && theme.id === t.id);
}
export function openPicker() {
  if (picker) { closePicker(); return; }
  const host = document.createElement("div"); host.id = "hjem-glas-vaelger"; host.setAttribute("data-noglas", "");
  const sr = host.attachShadow({ mode: "open" });
  sr.innerHTML = `<style>
    :host{all:initial} *{box-sizing:border-box;font-family:-apple-system,'SF Pro Display','Segoe UI',system-ui,sans-serif}
    .bd{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.35);opacity:0;transition:opacity .2s}
    .bd.in{opacity:1}
    .sheet{position:fixed;z-index:10001;right:16px;top:64px;width:min(380px,calc(100vw - 32px));max-height:calc(100vh - 90px);overflow:auto;
      padding:16px;border-radius:22px;color:#fff;background:rgba(18,16,30,.78);backdrop-filter:blur(28px) saturate(160%);-webkit-backdrop-filter:blur(28px) saturate(160%);
      border:1px solid rgba(255,255,255,.18);box-shadow:0 20px 60px rgba(0,0,0,.45);opacity:0;transform:translateY(-8px) scale(.98);transition:opacity .2s,transform .22s cubic-bezier(.2,.9,.3,1.2)}
    .sheet.in{opacity:1;transform:none}
    @media (max-width:640px){.sheet{left:0;right:0;top:auto;bottom:0;width:100%;border-radius:24px 24px 0 0;max-height:80vh;padding:12px 16px calc(20px + env(safe-area-inset-bottom));transform:translateY(30px)}
      .sheet::before{content:"";display:block;width:40px;height:4px;border-radius:4px;background:rgba(255,255,255,.4);margin:0 auto 10px}}
    .hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px}
    h2{margin:0;font-size:17px;font-weight:700} p{margin:0 0 12px;font-size:12px;color:rgba(255,255,255,.6)}
    .x{all:unset;cursor:pointer;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.12);font-size:14px}
    .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
    .t{all:unset;cursor:pointer;position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 4px 6px;border-radius:16px;transition:background .15s,transform .1s}
    .t:hover{background:rgba(255,255,255,.08)} .t:active{transform:scale(.95)}
    .sw{display:flex;align-items:center;justify-content:center;width:100%;aspect-ratio:1.3;border-radius:14px;border:1px solid rgba(255,255,255,.2);box-shadow:inset 0 0 0 1px rgba(0,0,0,.15);font-size:24px;color:rgba(255,255,255,.55)}
    .t.sel .sw{outline:2.5px solid #fff;outline-offset:2px}
    .nm{font-size:12px;font-weight:600}
    .ck{position:absolute;top:12px;right:10px;width:20px;height:20px;border-radius:50%;background:#fff;color:#111;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center}
  </style><div class="bd"></div><div class="sheet" role="dialog" aria-label="Farveskema"><div class="hd"><h2>Glas og farver</h2><button class="x" type="button" aria-label="Luk">✕</button></div>
    <p>Vælg et farveskema til glasset. Det huskes på denne skærm.</p><div class="grid"></div></div>`;
  sr.querySelector(".bd")!.addEventListener("click", closePicker);
  sr.querySelector(".x")!.addEventListener("click", closePicker);
  document.body.appendChild(host); picker = host; renderPicker();
  window.addEventListener("keydown", onKey);
  requestAnimationFrame(() => { sr.querySelector(".sheet")!.classList.add("in"); sr.querySelector(".bd")!.classList.add("in"); });
}

export function initGlass() {
  if ((window as any).hjemGlas) return;
  (window as any).hjemGlas = { get on() { return on; }, get theme() { return theme.id; }, themes: THEMES.map((t) => t.id), set: setGlass, toggle: () => setGlass(!on), setTheme, open: openPicker };
  window.addEventListener("hjem-glas-toggle", () => openPicker());
  window.addEventListener("location-changed", () => setTimeout(() => { paintRoot(); discover(); }, 50));
  window.addEventListener("popstate", () => setTimeout(() => { paintRoot(); viewBackgrounds(); }, 50));
  setTimeout(() => { if (on) apply(); }, 1500);
}
