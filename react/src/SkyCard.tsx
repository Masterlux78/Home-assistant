// "Himlen over huset" i Sky Above-stil: radarkort med alle fly i nærheden og en liste med rute, højde, fart og billede.
// Fly: REST-sensor i Home Assistant med alle fly fra adsb.fi opendata (attributten "aircraft", eller "ac" fra adsb.lol). Rute og flytype: adsbdb.com.
// Billeder: Planespotters.net. Kort: Esri World Dark Gray.
import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";

type Hass = { states: Record<string, any>; config?: { latitude?: number; longitude?: number } };
export type SkyConfig = { entity: string; title?: string; photos?: number; center?: string };
export const SKY_DEFAULT: SkyConfig = { entity: "sensor.fly_i_luften", title: "Himlen over huset", photos: 6 };

type Kind = "airline" | "private" | "military";
type Ac = { hex: string; cs: string; lat: number; lon: number; alt?: number; ground: boolean; gs?: number; track?: number; vr?: number;
  type?: string; reg?: string; owner?: string; kind: Kind; km: number; brg: number };
type Route = { airline?: string; o?: string; oc?: string; d?: string; dc?: string };

const COLORS: Record<Kind, string> = { airline: "#34d7ff", private: "#ffd84a", military: "#ff4d8d" };
const NAMES: Record<Kind, string> = { airline: "Flyselskab", private: "Privat", military: "Militær" };
const RANGES = [10, 25, 50, 75];
const DIRS = ["N", "NØ", "Ø", "SØ", "S", "SV", "V", "NV"];

const rad = (d: number) => (d * Math.PI) / 180;
function distBrg(a: [number, number], b: [number, number]) {
  const dl = rad(b[0] - a[0]), dn = rad(b[1] - a[1]);
  const x = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dn / 2) ** 2;
  const km = 2 * 6371 * Math.asin(Math.sqrt(x));
  const y = Math.sin(dn) * Math.cos(rad(b[0])), z = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(dn);
  return { km, brg: (Math.atan2(y, z) * 180 / Math.PI + 360) % 360 };
}
const merc = (lat: number, lon: number, z: number) => {
  const n = 256 * 2 ** z;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2) * n];
};
const num = (v: number) => Math.round(v).toLocaleString("da-DK");

/* ---------- opslag med hukommelse, så hvert fly kun slås op én gang ---------- */
const cache = new Map<string, Promise<any>>();
const once = <T,>(k: string, f: () => Promise<T>): Promise<T | null> => { if (!cache.has(k)) cache.set(k, f().catch(() => null)); return cache.get(k)!; };
const route = (cs: string) => once<Route | null>("r:" + cs, async () => {
  const f = (await (await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`)).json())?.response?.flightroute;
  return f ? { airline: f.airline?.name, o: f.origin?.iata_code, oc: f.origin?.municipality, d: f.destination?.iata_code, dc: f.destination?.municipality } : null;
});
const photo = (hex: string) => once<string | null>("p:" + hex, async () => {
  const p = (await (await fetch(`https://api.planespotters.net/pub/photos/hex/${hex}`)).json())?.photos?.[0];
  return p?.thumbnail?.src || null;
});

/* ---------- hvilken slags fly ---------- */
function kindOf(a: any, cs: string): Kind {
  if ((a.dbFlags ?? 0) & 1) return "military";
  // flyselskaber flyver med tre bogstaver + tal (SAS1415, DLH1CL); privatfly bruger tit registreringen
  if (/^[A-Z]{3}\d/.test(cs) && cs.replace(/-/g, "") !== String(a.r || "").replace(/-/g, "")) return "airline";
  return "private";
}

function Plane({ color, track, size = 18, glow }: { color: string; track?: number; size?: number; glow?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill={color} style={{ transform: `rotate(${track ?? 0}deg)`, filter: glow ? `drop-shadow(0 0 6px ${color})` : undefined }}>
      <path d="M12 2c.8 0 1.3.9 1.3 2v5.2l7.7 4.5v2l-7.7-2.3v4.4l2.2 1.7V21L12 20l-3.5 1v-1.5l2.2-1.7v-4.4L3 15.7v-2l7.7-4.5V4c0-1.1.5-2 1.3-2z" />
    </svg>
  );
}

/* ---------- radarkortet ---------- */
function Radar({ home, list, range, sel, onSel, showMap }: { home: [number, number]; list: Ac[]; range: number; sel?: string; onSel: (h: string) => void; showMap: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [S, setS] = useState(420);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setS(Math.max(240, Math.min(e.contentRect.width, 760))));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const R = S / 2 - 6;
  // zoom, så "range" km passer til radius R
  const zf = Math.log2((R * 40075 * Math.cos(rad(home[0]))) / (256 * range));
  const z = Math.max(3, Math.min(13, Math.floor(zf))), sc = 2 ** (zf - z);
  const [hx, hy] = merc(home[0], home[1], z);
  const tiles = [];
  const span = Math.ceil(R / (256 * sc)) + 1, tx = Math.floor(hx / 256), ty = Math.floor(hy / 256), n = 2 ** z;
  if (showMap) for (let dy = -span; dy <= span; dy++) for (let dx = -span; dx <= span; dx++) {
    const x = (((tx + dx) % n) + n) % n, y = ty + dy; if (y < 0 || y >= n) continue;
    const st = { left: (tx + dx) * 256 - hx, top: y * 256 - hy, width: 256, height: 256 };
    tiles.push(<img key={`b${dx}:${dy}:${z}`} alt="" draggable={false} className="absolute max-w-none select-none" style={st}
      src={`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`} />);
    tiles.push(<img key={`l${dx}:${dy}:${z}`} alt="" draggable={false} className="pointer-events-none absolute max-w-none select-none opacity-80" style={st}
      src={`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${y}/${x}`} />);
  }
  const px = (lat: number, lon: number) => { const [x, y] = merc(lat, lon, z); return [(x - hx) * sc, (y - hy) * sc]; };

  return (
    <div ref={box} className="relative w-full" data-noglas>
      <div className="relative mx-auto overflow-hidden rounded-full border-2 border-[#2ad4ff]/60 bg-[#06101c] shadow-[0_0_40px_rgba(42,212,255,.25)]" style={{ width: S, height: S }}>
        <div className="absolute left-1/2 top-1/2" style={{ transform: `scale(${sc})`, transformOrigin: "0 0" }}>{tiles}</div>
        <div className="absolute inset-0 bg-[#05101f]/35" />
        {[0.25, 0.5, 0.75].map((f) => (
          <span key={f} className="absolute rounded-full border border-[#2ad4ff]/20" style={{ width: S * f, height: S * f, left: S / 2 - (S * f) / 2, top: S / 2 - (S * f) / 2 }} />
        ))}
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <span key={"t" + f} className="absolute font-mono text-[9px] text-[#2ad4ff]/70" style={{ left: S / 2 + 4, top: S / 2 - (R * f) + 2 }}>{num(range * f)} km</span>
        ))}
        <motion.div className="absolute inset-0 rounded-full" animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
          style={{ background: "conic-gradient(from 0deg, rgba(255,64,140,.38), rgba(255,64,140,.08) 14%, transparent 22%)" }} />
        {(["N", "Ø", "S", "V"] as const).map((d, i) => (
          <span key={d} className="absolute font-mono text-xs font-bold text-[#ff4d8d]" style={{ left: S / 2 + Math.sin(rad(i * 90)) * (R - 12) - 4, top: S / 2 - Math.cos(rad(i * 90)) * (R - 12) - 8 }}>{d}</span>
        ))}
        <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ff4d8d] shadow-[0_0_10px_#ff4d8d]" style={{ left: S / 2, top: S / 2 }} title="Hjem" />
        {list.map((a) => {
          const [x, y] = px(a.lat, a.lon); const c = COLORS[a.kind], on = sel === a.hex;
          return (
            <button key={a.hex} type="button" onClick={() => onSel(a.hex)} className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-0.5"
              style={{ left: S / 2 + x, top: S / 2 + y, transition: "left 10s linear, top 10s linear", zIndex: on ? 5 : 2 }}>
              <Plane color={c} track={a.track} size={on ? 24 : 18} glow={on} />
              <span className="font-mono text-[9px] font-bold" style={{ color: c, textShadow: "0 0 3px #000" }}>{a.cs}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- én række i listen ---------- */
function Row({ a, sel, onSel, withPhoto }: { a: Ac; sel: boolean; onSel: () => void; withPhoto: boolean }) {
  const [r, setR] = useState<Route | null | undefined>(undefined), [p, setP] = useState<string | null | undefined>(undefined);
  useEffect(() => { let on = true; if (a.kind === "airline") route(a.cs).then((x) => on && setR(x)); else setR(null); return () => { on = false; }; }, [a.cs, a.kind]);
  useEffect(() => { let on = true; if (withPhoto) photo(a.hex).then((x) => on && setP(x)); return () => { on = false; }; }, [a.hex, withPhoto]);
  const c = COLORS[a.kind];
  const who = r?.airline || a.owner || (a.kind === "private" ? "Privat" : a.kind === "military" ? "Militær" : "Ukendt selskab");
  const way = r?.o && r?.d ? `${r.o} ${r.oc || ""} → ${r.d} ${r.dc || ""}` : "Destination ikke delt";
  const alt = a.ground ? "på jorden" : a.alt !== undefined ? `${num(a.alt * 0.3048)} m ${a.vr && a.vr > 300 ? "▲" : a.vr && a.vr < -300 ? "▼" : ""}` : "højde ?";
  return (
    <button type="button" onClick={onSel} className={"flex w-full gap-2 border-l-4 bg-[#0a0f1e]/85 px-2.5 py-2 text-left transition-colors " + (sel ? "bg-[#14203a]" : "hover:bg-[#101830]")}
      style={{ borderColor: c, outline: sel ? `1px solid ${c}` : "1px solid rgba(42,212,255,.15)" }}>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-[15px] font-bold tracking-wider" style={{ color: c }}>{a.cs}</span>
          <span className="rounded-sm px-1.5 py-px text-[8px] font-bold uppercase tracking-wider text-black" style={{ background: c }}>{NAMES[a.kind]}</span>
        </div>
        <div className="truncate text-[12px] font-semibold text-white">{who}</div>
        <div className="truncate text-[10px] text-white/70">{way}</div>
        <div className="truncate font-mono text-[10px] text-white/55">{alt} · {a.gs !== undefined ? `${num(a.gs * 1.852)} km/t` : "–"} · {[a.type, a.reg].filter(Boolean).join(" ")}</div>
      </div>
      <div className="flex shrink-0 flex-col items-end justify-between gap-1">
        <span className="font-mono text-[11px] font-semibold text-white/85">{a.km.toLocaleString("da-DK", { maximumFractionDigits: 1 })} km {DIRS[Math.round(a.brg / 45) % 8]}</span>
        {withPhoto && p && <img src={p} alt="" className="h-10 w-16 rounded-sm object-cover" />}
      </div>
    </button>
  );
}

export function SkyCard({ hass, config }: { hass: Hass; config: SkyConfig }) {
  const cfg = { ...SKY_DEFAULT, ...config };
  const st = hass.states[cfg.entity];
  // Midtpunkt: telefonens position (person/device_tracker i "center"), ellers husets position
  const c = cfg.center ? hass.states[cfg.center] : undefined;
  const useC = typeof c?.attributes?.latitude === "number" && typeof c?.attributes?.longitude === "number";
  const home: [number, number] = useC ? [c.attributes.latitude, c.attributes.longitude] : [hass.config?.latitude ?? 55.7, hass.config?.longitude ?? 12.5];
  const where = !useC ? "HUSET" : c.state === "home" ? "HJEMME" : "TELEFONEN";
  const [range, setRange] = useState(() => { try { return +(localStorage.getItem("hjem-sky-range") || 50); } catch { return 50; } });
  const [filter, setFilter] = useState<Kind | "all">("all");
  const [sel, setSel] = useState<string | undefined>();
  const [map, setMap] = useState(true);

  const all: Ac[] = useMemo(() => {
    const raw = st?.attributes?.ac ?? st?.attributes?.aircraft;
    const ac: any[] = Array.isArray(raw) ? raw : [];
    return ac.filter((a) => typeof a.lat === "number" && typeof a.lon === "number").map((a) => {
      const cs = String(a.flight || a.r || a.hex).trim().toUpperCase();
      const { km, brg } = distBrg(home, [a.lat, a.lon]);
      return { hex: a.hex, cs, lat: a.lat, lon: a.lon, alt: typeof a.alt_baro === "number" ? a.alt_baro : typeof a.alt_geom === "number" ? a.alt_geom : undefined,
        ground: a.alt_baro === "ground", gs: a.gs, track: a.track, vr: a.baro_rate ?? a.geom_rate, type: a.desc || a.t, reg: a.r, owner: a.ownOp, kind: kindOf(a, cs), km, brg } as Ac;
    }).sort((x, y) => x.km - y.km);
  }, [st?.last_updated, home[0], home[1]]);
  const inRange = all.filter((a) => a.km <= range);
  const shown = inRange.filter((a) => filter === "all" || a.kind === filter);
  const count = (k: Kind) => inRange.filter((a) => a.kind === k).length;
  const pickRange = (r: number) => { setRange(r); try { localStorage.setItem("hjem-sky-range", String(r)); } catch { /* ok */ } };

  const chip = (on: boolean, color: string) => "rounded-sm border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors " +
    (on ? "text-black" : "bg-transparent") + " " + (on ? "" : "hover:bg-white/5");

  return (
    <div className="overflow-hidden rounded-3xl bg-gradient-to-b from-[#0b0620] to-[#120624] p-3 text-white sm:p-4" style={{ fontFamily: "-apple-system, 'SF Pro Display', 'Segoe UI', system-ui, sans-serif" }}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-lg font-black tracking-[0.2em] text-white [text-shadow:0_0_10px_#2ad4ff]">{(where === "TELEFONEN" && cfg.title === SKY_DEFAULT.title ? "Himlen over dig" : cfg.title)?.toUpperCase()}</span>
          <span className="flex items-center gap-1 font-mono text-[10px] text-[#3ecf8e]"><span className="size-1.5 animate-pulse rounded-full bg-[#3ecf8e]" />LIVE</span>
          <span className="font-mono text-[10px] text-[#ff4d8d]">◉ {where}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setFilter("all")} className={chip(filter === "all", "#2ad4ff")} style={{ borderColor: "#2ad4ff", color: filter === "all" ? "#000" : "#2ad4ff", background: filter === "all" ? "#2ad4ff" : undefined }}>I luften {inRange.length}</button>
          {(Object.keys(COLORS) as Kind[]).map((k) => (
            <button key={k} type="button" onClick={() => setFilter(filter === k ? "all" : k)} className={chip(filter === k, COLORS[k])}
              style={{ borderColor: COLORS[k], color: filter === k ? "#000" : COLORS[k], background: filter === k ? COLORS[k] : undefined }}>{NAMES[k]} {count(k)}</button>
          ))}
          <span className="ml-1 font-mono text-[10px] text-white/50">RÆKKEVIDDE</span>
          {RANGES.map((r) => (
            <button key={r} type="button" onClick={() => pickRange(r)} className={chip(range === r, "#2ad4ff")}
              style={{ borderColor: range === r ? "#2ad4ff" : "transparent", color: range === r ? "#000" : "#2ad4ff", background: range === r ? "#2ad4ff" : undefined }}>{r} km</button>
          ))}
        </div>
      </div>

      {!st ? (
        <div className="py-16 text-center text-sm text-white/60">Sensoren {cfg.entity} findes ikke endnu</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col items-center gap-2">
            <Radar home={home} list={shown} range={range} sel={sel} onSel={setSel} showMap={map} />
            <button type="button" onClick={() => setMap((m) => !m)} className="rounded-sm border border-[#2ad4ff]/60 px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#2ad4ff] hover:bg-[#2ad4ff]/10">
              Kort {map ? "til" : "fra"}</button>
          </div>
          <div className="flex max-h-[min(70vh,640px)] flex-col gap-1.5 overflow-y-auto pr-1">
            {shown.length === 0 ? <div className="py-10 text-center text-sm text-white/55">Ingen fly inden for {range} km lige nu</div>
              : shown.map((a, i) => <Row key={a.hex} a={a} sel={sel === a.hex} onSel={() => setSel(sel === a.hex ? undefined : a.hex)} withPhoto={i < (cfg.photos ?? 6)} />)}
          </div>
        </div>
      )}
      <div className="mt-2 text-right text-[9px] text-white/35">Data: adsb.fi · ruter: adsbdb · billeder: Planespotters.net · kort: Esri, HERE, Garmin, © OpenStreetMap</div>
    </div>
  );
}
