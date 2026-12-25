import { enableShadowDOM } from "react-stately/private/flags/flags";
enableShadowDOM();   // react-aria skal vide, at kortene ligger i shadow DOM

import { createRoot, type Root } from "react-dom/client";
import * as ReactAll from "react";
import * as ReactDOMAll from "react-dom";
import * as ReactDOMClientAll from "react-dom/client";
import * as JSXRuntime from "react/jsx-runtime";
import * as MotionReact from "motion/react";
import { useSyncExternalStore } from "react";
import css from "../dist/tw.css";
import { StromCard, type Hass, type StromConfig } from "./StromCard";
import { LysCard, LYS_DEFAULT, type LysConfig } from "./LysCard";
import { StatusCard, STATUS_DEFAULT, type StatusConfig } from "./StatusCard";
import { StyringCard, STYRING_DEFAULT, type StyringConfig } from "./StyringCard";
import { AktivitetCard, AKTIVITET_DEFAULT, type AktivitetConfig } from "./AktivitetCard";
import { Island } from "./Island";
import { FlyCard, FLY_DEFAULT, type FlyConfig } from "./FlyCard";
import { SkyCard, SKY_DEFAULT, type SkyConfig } from "./SkyCard";
import { SpotifyApp, SPOTIFY_DEFAULT, type SpotifyConfig } from "./SpotifyApp";
import { JellyfinApp, JELLYFIN_DEFAULT, type JellyfinConfig } from "./JellyfinApp";
import { SkraafotoCard, draw as skraaDraw, SKRAA_DEFAULT, type SkraaConfig } from "./SkraafotoCard";
import { initGlass } from "./Glass";

// Tailwind v4 bruger @property-regler, som ikke virker inde i shadow DOM – de lægges én gang i dokumentet.
const props = css.match(/@property[^{]+\{[^}]*\}/g) || [];
if (props.length && !document.getElementById("hjem-react-props")) {
  const s = document.createElement("style"); s.id = "hjem-react-props"; s.textContent = props.join("\n"); document.head.appendChild(s);
}
// CSS-moduler (Arc UI) er samlet af build.mjs og lægges i samme stilark
const modCss = ((window as any).__hjemModuleCss || []).join("\n");
const sheet = new CSSStyleSheet(); sheet.replaceSync(css.replace(/@property[^{]+\{[^}]*\}/g, "") + "\n" + modCss);

class HassStore {   // lille "store", så React kun tegner om, når hass skifter
  h: Hass | null = null; ls = new Set<() => void>();
  set(h: Hass) { this.h = h; this.ls.forEach((f) => f()); }
  sub = (f: () => void) => { this.ls.add(f); return () => this.ls.delete(f); };
  get = () => this.h;
}

function Bridge({ store, config, C }: { store: HassStore; config: any; C: any }) {
  const hass = useSyncExternalStore(store.sub, store.get);
  return hass ? <C hass={hass} config={config} /> : null;
}

const DEF: StromConfig = { energy: "sensor.watts_live_5005428_positive_active_energy", cost: "sensor.watts_live_5005428_positive_active_energy_cost",
  power: "sensor.watts_live_5005428_positive_active_power", price: "sensor.elpriser_inkl_afgifter" };

function define(tag: string, C: any, def: any, watch: (c: any, h: any) => string[]) {
  class Card extends HTMLElement {
    private root?: Root; private store = new HassStore(); private cfg: any = def; private sig = "";
    setConfig(c: any) { this.cfg = { ...def, ...(c || {}) }; this.render(); }
    set hass(h: any) {   // tegn kun om, når en af kortets egne enheder har ændret sig
      const sig = watch(this.cfg, h).map((e) => { const s = h.states[e]; return s ? s.last_updated + s.state : "-"; }).join("|");
      if (!this.store.h || sig !== this.sig) { this.sig = sig; this.store.set(h); }
    }
    getCardSize() { return 6; }
    getGridOptions() { return { columns: "full", rows: "auto" }; }
    connectedCallback() { this.render(); }
    disconnectedCallback() { const r = this.root; this.root = undefined; setTimeout(() => r?.unmount(), 0); }
    private render() {
      if (!this.isConnected) return;
      if (!this.shadowRoot) { const sr = this.attachShadow({ mode: "open" }); sr.adoptedStyleSheets = [sheet]; }
      if (!this.root) { const m = document.createElement("div"); this.shadowRoot!.replaceChildren(m); this.root = createRoot(m); }
      this.root.render(<Bridge store={this.store} config={this.cfg} C={C} />);
    }
  }
  if (!customElements.get(tag)) customElements.define(tag, Card);
}
define("hjem-strom-card", StromCard, DEF, (c: StromConfig) => [c.power, c.price || ""]);
define("hjem-lys-card", LysCard, LYS_DEFAULT, (c: LysConfig) => c.rooms.flatMap((r) => r.lights.map((l: any) => (typeof l === "string" ? l : l.entity))));
// statuskortet følger også alle batterier og opdateringer; listen over dem bygges højst hvert minut
let autoIds: string[] = [], autoAt = 0;
const statusWatch = (c: StatusConfig, h: any) => {
  if (Date.now() - autoAt > 60e3) { autoAt = Date.now(); autoIds = Object.values<any>(h.states).filter((s) => s.entity_id.startsWith("update.") || (s.entity_id.startsWith("sensor.") && s.attributes.device_class === "battery")).map((s) => s.entity_id); }
  return [...c.stats.map((s) => s.entity), ...autoIds];
};
define("hjem-status-card", StatusCard, STATUS_DEFAULT, statusWatch);
define("hjem-aktivitet-card", AktivitetCard, AKTIVITET_DEFAULT, (c: AktivitetConfig) => c.gauges.map((g) => g.entity));
define("hjem-fly-card", FlyCard, FLY_DEFAULT, (c: FlyConfig) => [c.entity]);
define("hjem-sky-card", SkyCard, SKY_DEFAULT, (c: SkyConfig) => (c.center ? [c.entity, c.center] : [c.entity]));
define("hjem-spotify-app", SpotifyApp, SPOTIFY_DEFAULT, (c: SpotifyConfig) => c.players.map((p) => p.id));
define("hjem-jellyfin-app", JellyfinApp, JELLYFIN_DEFAULT, (c: JellyfinConfig) => [c.clients || "", ...c.tvs.flatMap((t) => [t.id, t.power || ""])]);
define("hjem-skraafoto-card", SkraafotoCard, SKRAA_DEFAULT, (c: SkraaConfig) => [c.entity]);
define("hjem-styring-card", StyringCard, STYRING_DEFAULT, (c: StyringConfig) => [c.climate || "", ...c.covers, ...c.actions.map((a) => a.when?.entity || "")]);
(window as any).customCards = (window as any).customCards || [];
(window as any).customCards.push({ type: "hjem-strom-card", name: "Hjem Strøm (React + EvilCharts)" }, { type: "hjem-lys-card", name: "Hjem Lys (React + Liquid Glass)" }, { type: "hjem-status-card", name: "Hjem Status (React + BoardUI)" }, { type: "hjem-styring-card", name: "Hjem Styring (React + Bencho)" }, { type: "hjem-aktivitet-card", name: "Hjem Aktivitet (React + Arc UI)" }, { type: "hjem-fly-card", name: "Hjem Fly over huset" }, { type: "hjem-spotify-app", name: "Hjem Spotify (Music Assistant)" }, { type: "hjem-jellyfin-app", name: "Hjem Jellyfin" }, { type: "hjem-skraafoto-card", name: "Hjem Skråfoto" }, { type: "hjem-sky-card", name: "Hjem Himlen over huset (radar)" });

// Deler React og Motion med andre private moduler (fx "Søg i huset"), så de ikke skal have deres egen kopi med.
(window as any).hjemShared = (window as any).hjemShared || { skraaDraw, react: ReactAll, "react-dom": ReactDOMAll, "react-dom/client": ReactDOMClientAll, "react/jsx-runtime": JSXRuntime, "motion/react": MotionReact };

// Den dynamiske ø (beUI) vises kun på Hjem-dashboardene og ligger i sin egen shadow DOM med samme stilark.
(() => {
  if (document.getElementById("hjem-island")) return;
  const host = document.createElement("div"); host.id = "hjem-island";
  host.style.cssText = "position:fixed;inset:auto 0 0 0;z-index:5;pointer-events:none;";
  const sr = host.attachShadow({ mode: "open" }); sr.adoptedStyleSheets = [sheet];
  const mount = document.createElement("div"); sr.appendChild(mount);
  let root: Root | null = null;
  const sync = () => {
    const on = /^\/(hjem-nyt|hjem-glas)(\/|$)/.test(location.pathname) && !(window as any).hjemIslandOff;
    if (on && !root) { if (!host.isConnected) document.body.appendChild(host); root = createRoot(mount); root.render(<Island />); }
    else if (!on && root) { root.unmount(); root = null; }
  };
  window.addEventListener("location-changed", () => setTimeout(sync, 0)); window.addEventListener("popstate", sync);
  setTimeout(sync, 0);
})();

initGlass();
