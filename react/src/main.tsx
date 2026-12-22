import { createRoot, type Root } from "react-dom/client";
import { useSyncExternalStore } from "react";
import css from "../dist/tw.css";
import { StromCard, type Hass, type StromConfig } from "./StromCard";

// Tailwind v4 bruger @property-regler, som ikke virker inde i shadow DOM – de lægges én gang i dokumentet.
const props = css.match(/@property[^{]+\{[^}]*\}/g) || [];
if (props.length && !document.getElementById("hjem-react-props")) {
  const s = document.createElement("style"); s.id = "hjem-react-props"; s.textContent = props.join("\n"); document.head.appendChild(s);
}
const sheet = new CSSStyleSheet(); sheet.replaceSync(css.replace(/@property[^{]+\{[^}]*\}/g, ""));

class HassStore {   // lille "store", så React kun tegner om, når hass skifter
  h: Hass | null = null; ls = new Set<() => void>();
  set(h: Hass) { this.h = h; this.ls.forEach((f) => f()); }
  sub = (f: () => void) => { this.ls.add(f); return () => this.ls.delete(f); };
  get = () => this.h;
}

function Bridge({ store, config }: { store: HassStore; config: StromConfig }) {
  const hass = useSyncExternalStore(store.sub, store.get);
  return hass ? <StromCard hass={hass} config={config} /> : null;
}

const DEF: StromConfig = { energy: "sensor.watts_live_5005428_positive_active_energy", cost: "sensor.watts_live_5005428_positive_active_energy_cost",
  power: "sensor.watts_live_5005428_positive_active_power", price: "sensor.elpriser_inkl_afgifter" };

class HjemStromCard extends HTMLElement {
  private root?: Root; private store = new HassStore(); private cfg: StromConfig = DEF;
  setConfig(c: Partial<StromConfig>) { this.cfg = { ...DEF, ...(c || {}) }; this.render(); }
  set hass(h: Hass) { const p = h.states[this.cfg.power]; const sig = p && p.state; if (!this.store.h || sig !== (this as any)._sig) { (this as any)._sig = sig; this.store.set(h); } }
  getCardSize() { return 6; }
  getGridOptions() { return { columns: "full", rows: "auto" }; }
  connectedCallback() { this.render(); }
  disconnectedCallback() { const r = this.root; this.root = undefined; setTimeout(() => r?.unmount(), 0); }
  private render() {
    if (!this.isConnected) return;
    if (!this.shadowRoot) { const sr = this.attachShadow({ mode: "open" }); sr.adoptedStyleSheets = [sheet]; }
    if (!this.root) { const m = document.createElement("div"); this.shadowRoot!.replaceChildren(m); this.root = createRoot(m); }
    this.root.render(<Bridge store={this.store} config={this.cfg} />);
  }
}
if (!customElements.get("hjem-strom-card")) customElements.define("hjem-strom-card", HjemStromCard);
(window as any).customCards = (window as any).customCards || [];
(window as any).customCards.push({ type: "hjem-strom-card", name: "Hjem Strøm (React + EvilCharts)" });
