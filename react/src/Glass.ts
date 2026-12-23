// Glas mode: gør mørke flader i Hjem-kortene, pop-ups, øen og søgningen til frostet glas over Hjem Glas-gradienten.
// Slås til og fra med hændelsen "hjem-glas-toggle" (knappen "Glas" i topbjælken) og huskes pr. skærm i localStorage.
// Motoren ændrer kun inline-stil på de elementer, den selv har gjort til glas, og lægger alt tilbage, når den slås fra.

const KEY = "hjem-glas";
const BG = [
  "radial-gradient(60% 70% at 8% 100%, #4f8ff7 0%, transparent 60%)",
  "radial-gradient(55% 60% at 100% 100%, #ffb3a8 0%, transparent 65%)",
  "radial-gradient(70% 80% at 85% 10%, #ff2d55 0%, transparent 60%)",
  "radial-gradient(60% 70% at 30% 0%, #8e3ad6 0%, transparent 70%)",
  "linear-gradient(120deg, #7b3fe4 0%, #d6337f 45%, #ff4d4d 70%, #ff8f8f 100%)",
].join(", ");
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
  const fill = overlay && big && !nested ? "rgba(28,14,48,.62)" : big ? (nested ? "rgba(255,255,255,.07)" : "rgba(255,255,255,.13)") : "rgba(255,255,255,.10)";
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
    const dim = night() ? "linear-gradient(rgba(10,5,30,.32), rgba(10,5,30,.32)), " : "";
    for (const el of findViewBgs()) {
      if (!views.has(el)) views.set(el, el.style.getPropertyValue("--view-background"));
      el.style.setProperty("--view-background", `${dim}${BG}`);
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
  const dim = night() ? "linear-gradient(rgba(10,5,30,.32), rgba(10,5,30,.32)), " : "";
  rootStyle.textContent = `html {
    --lovelace-background: ${dim}${BG} fixed !important;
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

export function initGlass() {
  if ((window as any).hjemGlas) return;
  (window as any).hjemGlas = { get on() { return on; }, set: setGlass, toggle: () => setGlass(!on) };
  window.addEventListener("hjem-glas-toggle", () => setGlass(!on));
  window.addEventListener("location-changed", () => setTimeout(() => { paintRoot(); discover(); }, 50));
  window.addEventListener("popstate", () => setTimeout(() => { paintRoot(); viewBackgrounds(); }, 50));
  setTimeout(() => { if (on) apply(); }, 1500);
}
