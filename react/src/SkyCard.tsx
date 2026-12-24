// "Himlen over huset" i Sky Above-stil: radarkort med alle fly i nærheden og en liste med rute, højde, fart og billede.
// Fly: REST-sensor i Home Assistant med alle fly fra adsb.fi opendata (attributten "aircraft", eller "ac" fra adsb.lol). Rute og flytype: adsbdb.com.
// Billeder: Planespotters.net. Kort: Esri World Dark Gray.
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useDragControls } from "motion/react";

type Hass = { states: Record<string, any>; config?: { latitude?: number; longitude?: number } };
export type SkyConfig = { entity: string; title?: string; photos?: number; center?: string };
export const SKY_DEFAULT: SkyConfig = { entity: "sensor.fly_i_luften", title: "Himlen over huset", photos: 6 };

type Kind = "airline" | "private" | "military";
type Ac = { hex: string; cs: string; lat: number; lon: number; alt?: number; ground: boolean; gs?: number; track?: number; vr?: number;
  type?: string; reg?: string; owner?: string; kind: Kind; km: number; brg: number; raw: any };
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
type Apt = { iata?: string; icao?: string; name?: string; city?: string; country?: string; lat?: number; lon?: number };
type RouteFull = { airline?: string; aicao?: string; country?: string; o: Apt; d: Apt };
const apt = (x: any): Apt => ({ iata: x?.iata_code, icao: x?.icao_code, name: x?.name, city: x?.municipality, country: x?.country_name, lat: x?.latitude, lon: x?.longitude });
const routeFull = (cs: string) => once<RouteFull | null>("rf:" + cs, async () => {
  const f = (await (await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`)).json())?.response?.flightroute;
  return f ? { airline: f.airline?.name, aicao: f.airline?.icao, country: f.airline?.country, o: apt(f.origin), d: apt(f.destination) } : null;
});
type AcInfo = { type?: string; icao?: string; maker?: string; owner?: string; country?: string; reg?: string };
const aircraft = (hex: string) => once<AcInfo | null>("a:" + hex, async () => {
  const a = (await (await fetch(`https://api.adsbdb.com/v0/aircraft/${hex}`)).json())?.response?.aircraft;
  return a ? { type: a.type, icao: a.icao_type, maker: a.manufacturer, owner: a.registered_owner, country: a.registered_owner_country_name, reg: a.registration } : null;
});
type Photo = { src: string; by?: string; link?: string };
const photoBig = (hex: string) => once<Photo | null>("pb:" + hex, async () => {
  const p = (await (await fetch(`https://api.planespotters.net/pub/photos/hex/${hex}`)).json())?.photos?.[0];
  return p ? { src: p.thumbnail_large?.src || p.thumbnail?.src, by: p.photographer, link: p.link } : null;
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

/* ---------- detaljekortet, der glider op ---------- */
const CAT: Record<string, string> = { A1: "Let fly", A2: "Lille fly", A3: "Mellemstort fly", A4: "Stort fly (B757)", A5: "Tungt fly", A6: "Meget hurtigt fly", A7: "Helikopter",
  B1: "Svævefly", B2: "Ballon", B4: "Ultralet", B6: "Drone", C1: "Udrykningskøretøj", C2: "Servicekøretøj" };
const SQ: Record<string, string> = { "7500": "Kapring", "7600": "Radiosvigt", "7700": "Nødsituation" };
const fmt = (v: number, d = 0) => v.toLocaleString("da-DK", { maximumFractionDigits: d, minimumFractionDigits: d });

function Tile({ k, v, sub, c }: { k: string; v?: ReactNode; sub?: ReactNode; c?: string }) {
  if (v === undefined || v === null || v === "") return null;
  return (
    <div className="rounded-lg border border-[#2ad4ff]/15 bg-[#0a0f1e]/80 px-2.5 py-2">
      <div className="font-mono text-[9px] uppercase tracking-wider text-white/45">{k}</div>
      <div className="font-mono text-[15px] font-bold leading-tight" style={{ color: c || "#fff" }}>{v}</div>
      {sub && <div className="font-mono text-[10px] text-white/50">{sub}</div>}
    </div>
  );
}
function Line({ k, v }: { k: string; v?: ReactNode }) {
  if (v === undefined || v === null || v === "") return null;
  return <div className="flex justify-between gap-3 border-b border-white/5 py-1.5 text-[12px]"><span className="text-white/50">{k}</span><span className="text-right font-medium text-white">{v}</span></div>;
}

function Detail({ a, onClose }: { a: Ac; onClose: () => void }) {
  const [r, setR] = useState<RouteFull | null | undefined>(undefined), [info, setInfo] = useState<AcInfo | null>(null), [ph, setPh] = useState<Photo | null | undefined>(undefined);
  useEffect(() => { let on = true; setR(undefined); if (a.kind === "airline") routeFull(a.cs).then((x) => on && setR(x)); else setR(null); return () => { on = false; }; }, [a.cs, a.kind]);
  useEffect(() => { let on = true; setInfo(null); setPh(undefined); aircraft(a.hex).then((x) => on && setInfo(x)); photoBig(a.hex).then((x) => on && setPh(x)); return () => { on = false; }; }, [a.hex]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const x = a.raw || {}, c = COLORS[a.kind];
  const grab = useDragControls();   // kun billedet trækker kortet ned; resten skal kunne rulle
  const who = r?.airline || info?.owner || a.owner || (a.kind === "private" ? "Privat" : a.kind === "military" ? "Militær" : "Ukendt selskab");
  // hvor langt på ruten
  let prog: number | undefined, left: number | undefined;
  if (r?.o.lat != null && r?.d.lat != null) {
    const done = distBrg([r.o.lat, r.o.lon!], [a.lat, a.lon]).km; left = distBrg([a.lat, a.lon], [r.d.lat, r.d.lon!]).km;
    prog = Math.max(0, Math.min(1, done / (done + left)));
  }
  const vr = a.vr ?? undefined, sq = x.squawk ? String(x.squawk) : undefined;
  const altM = a.alt !== undefined ? a.alt * 0.3048 : undefined;
  const src = x.mlat?.length ? "MLAT" : x.tisb?.length ? "TIS-B" : x.type ? String(x.type).toUpperCase().replace(/_/g, " ") : undefined;
  return (
    <motion.div className="fixed inset-0 z-[9999] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      style={{ fontFamily: "-apple-system, 'SF Pro Display', 'Segoe UI', system-ui, sans-serif" }}>
      <motion.div onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`Detaljer for ${a.cs}`}
        className="relative max-h-[90dvh] w-full max-w-[560px] overflow-y-auto overscroll-contain rounded-t-3xl border border-[#2ad4ff]/25 bg-gradient-to-b from-[#0d0826] to-[#120624] text-white shadow-[0_0_40px_rgba(42,212,255,.25)] sm:rounded-3xl"
        initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={{ type: "spring", damping: 28, stiffness: 320 }}
        drag="y" dragListener={false} dragControls={grab} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} onDragEnd={(_, i) => { if (i.offset.y > 120) onClose(); }}>
        {/* billede */}
        <div className="relative h-44 w-full overflow-hidden bg-[#0a0f1e] sm:h-52" style={{ touchAction: "none" }} onPointerDown={(e) => grab.start(e)}>
          {ph?.src ? <img src={ph.src} alt="" className="h-full w-full object-cover" draggable={false} />
            : <div className="flex h-full items-center justify-center opacity-40"><Plane color={c} size={72} track={45} /></div>}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0826] via-[#0d0826]/30 to-transparent" />
          <div className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-white/50 sm:hidden" />
          <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={onClose} aria-label="Luk" className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-full bg-black/60 text-lg text-white hover:bg-black/80">✕</button>
          {ph?.by && <a href={ph.link} target="_blank" rel="noreferrer" className="absolute right-3 bottom-2 text-[9px] text-white/60 hover:text-white">© {ph.by} / Planespotters</a>}
          <div className="absolute bottom-3 left-4">
            <div className="flex items-center gap-2">
              <span className="font-mono text-3xl font-black tracking-wider [text-shadow:0_0_12px_currentColor]" style={{ color: c }}>{a.cs}</span>
              <span className="rounded-sm px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-black" style={{ background: c }}>{NAMES[a.kind]}</span>
            </div>
            <div className="text-[15px] font-semibold">{who}</div>
          </div>
        </div>

        <div className="space-y-3 p-4">
          {sq && SQ[sq] && <div className="rounded-lg border border-[#ff4d8d] bg-[#ff4d8d]/15 px-3 py-2 text-center font-mono text-sm font-bold text-[#ff4d8d]">SQUAWK {sq} · {SQ[sq].toUpperCase()}</div>}

          {/* rute */}
          <div className="rounded-xl border border-[#2ad4ff]/20 bg-[#0a0f1e]/80 p-3">
            {r?.o.iata && r?.d.iata ? (<>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><div className="font-mono text-2xl font-black text-[#34d7ff]">{r.o.iata}</div><div className="truncate text-[11px] text-white/80">{r.o.city}</div><div className="truncate text-[10px] text-white/45">{r.o.name}{r.o.country ? `, ${r.o.country}` : ""}</div></div>
                <div className="min-w-0 text-right"><div className="font-mono text-2xl font-black text-[#34d7ff]">{r.d.iata}</div><div className="truncate text-[11px] text-white/80">{r.d.city}</div><div className="truncate text-[10px] text-white/45">{r.d.name}{r.d.country ? `, ${r.d.country}` : ""}</div></div>
              </div>
              {prog !== undefined && (<>
                <div className="relative my-3 h-1 rounded-full bg-white/10">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#34d7ff]/40 to-[#34d7ff]" style={{ width: `${prog * 100}%` }} />
                  <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${prog * 100}%` }}><Plane color="#34d7ff" size={20} track={90} glow /></div>
                </div>
                <div className="flex justify-between font-mono text-[10px] text-white/55"><span>{fmt(prog * 100)} % fløjet</span><span>{fmt(left!)} km tilbage</span></div>
              </>)}
            </>) : <div className="text-center text-[12px] text-white/55">{r === undefined && a.kind === "airline" ? "Henter rute …" : "Ruten er ikke delt for dette fly"}</div>}
          </div>

          {/* tal */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Tile k="Højde" v={a.ground ? "På jorden" : altM !== undefined ? `${fmt(altM)} m` : undefined} sub={a.alt !== undefined && !a.ground ? `${fmt(a.alt)} ft` : undefined} />
            <Tile k="Stiger / daler" v={vr !== undefined && !a.ground ? `${vr > 0 ? "▲" : vr < 0 ? "▼" : ""} ${fmt(Math.abs(vr * 0.3048))} m/min` : undefined} sub={vr !== undefined && !a.ground ? `${fmt(vr)} ft/min` : undefined}
              c={vr && vr > 300 ? "#3ecf8e" : vr && vr < -300 ? "#ffb84a" : undefined} />
            <Tile k="Fart" v={a.gs !== undefined ? `${fmt(a.gs * 1.852)} km/t` : undefined} sub={a.gs !== undefined ? `${fmt(a.gs)} knob` : undefined} />
            <Tile k="Kurs" v={a.track !== undefined ? `${fmt(a.track)}° ${DIRS[Math.round(a.track / 45) % 8]}` : undefined} />
            <Tile k="Afstand" v={`${fmt(a.km, 1)} km`} sub={`mod ${DIRS[Math.round(a.brg / 45) % 8]} (${fmt(a.brg)}°)`} c={c} />
            <Tile k="Squawk" v={sq} c={sq && SQ[sq] ? "#ff4d8d" : undefined} />
            <Tile k="Valgt højde" v={typeof x.nav_altitude_mcp === "number" ? `${fmt(x.nav_altitude_mcp * 0.3048)} m` : undefined} sub={typeof x.nav_altitude_mcp === "number" ? `${fmt(x.nav_altitude_mcp)} ft` : undefined} />
            <Tile k="Mach" v={typeof x.mach === "number" ? fmt(x.mach, 2) : undefined} sub={typeof x.tas === "number" ? `TAS ${fmt(x.tas * 1.852)} km/t` : undefined} />
            <Tile k="Udetemperatur" v={typeof x.oat === "number" ? `${fmt(x.oat)} °C` : undefined} />
            <Tile k="Vind" v={typeof x.ws === "number" ? `${fmt(x.ws * 1.852)} km/t` : undefined} sub={typeof x.wd === "number" ? `fra ${fmt(x.wd)}° ${DIRS[Math.round(x.wd / 45) % 8]}` : undefined} />
          </div>

          {/* flyet */}
          <div className="rounded-xl border border-[#2ad4ff]/15 bg-[#0a0f1e]/60 px-3 py-1">
            <Line k="Flytype" v={[info?.maker, info?.type].filter(Boolean).join(" ") || a.type} />
            <Line k="ICAO-type" v={info?.icao || x.t} />
            <Line k="Registrering" v={info?.reg || a.reg} />
            <Line k="Ejer" v={info?.owner || a.owner} />
            <Line k="Registreret i" v={info?.country} />
            <Line k="Selskab (ICAO)" v={r?.aicao ? `${r.aicao}${r.country ? ` · ${r.country}` : ""}` : undefined} />
            <Line k="Kategori" v={x.category ? `${CAT[x.category] || x.category} (${x.category})` : undefined} />
            <Line k="Mode S" v={a.hex.toUpperCase()} />
            <Line k="Signal" v={[src, typeof x.rssi === "number" ? `${fmt(x.rssi, 1)} dBFS` : "", typeof x.seen === "number" ? `set for ${fmt(x.seen, 1)} s siden` : ""].filter(Boolean).join(" · ")} />
          </div>

          <div className="flex flex-wrap gap-2 pb-[calc(8px+env(safe-area-inset-bottom))]">
            {[["Følg på adsb.fi", `https://globe.adsb.fi/?icao=${a.hex}`], ["Flightradar24", `https://www.flightradar24.com/${encodeURIComponent(a.cs)}`], ...(ph?.link ? [["Flere billeder", ph.link]] : [])].map(([t, u]) => (
              <a key={t} href={u} target="_blank" rel="noreferrer" className="rounded-sm border border-[#2ad4ff]/50 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#2ad4ff] hover:bg-[#2ad4ff]/10">{t} ↗</a>
            ))}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* lag på body, så kortet ligger over hele Home Assistant (med samme stylesheet som kortet) */
export function useLayer(anchor: RefObject<HTMLElement | null>) {
  const [el, setEl] = useState<ShadowRoot | null>(null);
  useEffect(() => {
    const root = anchor.current?.getRootNode() as ShadowRoot | Document | undefined;
    const host = document.createElement("div"); host.setAttribute("data-noglas", ""); host.className = "hjem-sky-layer";
    const sr = host.attachShadow({ mode: "open" });
    if (root && "adoptedStyleSheets" in root) sr.adoptedStyleSheets = [...root.adoptedStyleSheets];
    document.body.appendChild(host); setEl(sr);
    return () => host.remove();
  }, []);
  return el;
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
  const [open, setOpen] = useState<Ac | undefined>();
  const box = useRef<HTMLDivElement>(null);
  const layer = useLayer(box);

  const all: Ac[] = useMemo(() => {
    const raw = st?.attributes?.ac ?? st?.attributes?.aircraft;
    const ac: any[] = Array.isArray(raw) ? raw : [];
    return ac.filter((a) => typeof a.lat === "number" && typeof a.lon === "number").map((a) => {
      const cs = String(a.flight || a.r || a.hex).trim().toUpperCase();
      const { km, brg } = distBrg(home, [a.lat, a.lon]);
      return { hex: a.hex, cs, lat: a.lat, lon: a.lon, alt: typeof a.alt_baro === "number" ? a.alt_baro : typeof a.alt_geom === "number" ? a.alt_geom : undefined,
        ground: a.alt_baro === "ground", gs: a.gs, track: a.track, vr: a.baro_rate ?? a.geom_rate, type: a.desc || a.t, reg: a.r, owner: a.ownOp, kind: kindOf(a, cs), km, brg, raw: a } as Ac;
    }).sort((x, y) => x.km - y.km);
  }, [st?.last_updated, home[0], home[1]]);
  const inRange = all.filter((a) => a.km <= range);
  const shown = inRange.filter((a) => filter === "all" || a.kind === filter);
  const count = (k: Kind) => inRange.filter((a) => a.kind === k).length;
  // det åbne fly følger med live, så længe det stadig er i luften omkring dig
  const live = open ? all.find((a) => a.hex === open.hex) || open : undefined;
  const pick = (h: string) => { const a = all.find((x) => x.hex === h); setSel(h); if (a) setOpen(a); };
  const close = () => { setOpen(undefined); setSel(undefined); };
  const pickRange = (r: number) => { setRange(r); try { localStorage.setItem("hjem-sky-range", String(r)); } catch { /* ok */ } };

  const chip = (on: boolean, color: string) => "rounded-sm border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors " +
    (on ? "text-black" : "bg-transparent") + " " + (on ? "" : "hover:bg-white/5");

  return (
    <div ref={box} className="overflow-hidden rounded-3xl bg-gradient-to-b from-[#0b0620] to-[#120624] p-3 text-white sm:p-4" style={{ fontFamily: "-apple-system, 'SF Pro Display', 'Segoe UI', system-ui, sans-serif" }}>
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
            <Radar home={home} list={shown} range={range} sel={sel} onSel={pick} showMap={map} />
            <button type="button" onClick={() => setMap((m) => !m)} className="rounded-sm border border-[#2ad4ff]/60 px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#2ad4ff] hover:bg-[#2ad4ff]/10">
              Kort {map ? "til" : "fra"}</button>
          </div>
          <div className="flex max-h-[min(70vh,640px)] flex-col gap-1.5 overflow-y-auto pr-1">
            {shown.length === 0 ? <div className="py-10 text-center text-sm text-white/55">Ingen fly inden for {range} km lige nu</div>
              : shown.map((a, i) => <Row key={a.hex} a={a} sel={sel === a.hex} onSel={() => pick(a.hex)} withPhoto={i < (cfg.photos ?? 6)} />)}
          </div>
        </div>
      )}
      {layer && createPortal(<AnimatePresence>{live && <Detail key={live.hex} a={live} onClose={close} />}</AnimatePresence>, layer as unknown as Element)}
      <div className="mt-2 text-right text-[9px] text-white/35">Data: adsb.fi · ruter: adsbdb · billeder: Planespotters.net · kort: Esri, HERE, Garmin, © OpenStreetMap</div>
    </div>
  );
}
