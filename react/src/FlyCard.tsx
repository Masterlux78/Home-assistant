// Flytracker i Skytile-stil: det nærmeste fly over huset med kort, billede, højde, fart og rute.
// Kort: Esri World Dark Gray (gratis, med kildeangivelse). Position: en REST-sensor i Home Assistant (adsb.lol), fordi deres API ikke kan hentes direkte fra en browser.
// Rute og flytype: adsbdb.com. Billede: Planespotters.net (med fotografens navn, som de kræver).
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

type Hass = { states: Record<string, any>; config?: { latitude?: number; longitude?: number } };
export type FlyConfig = { entity: string; title?: string };
export const FLY_DEFAULT: FlyConfig = { entity: "sensor.fly_over_huset", title: "Fly over huset" };

type Route = { flight?: string; airline?: string; o?: Airport; d?: Airport };
type Airport = { iata: string; city: string; lat: number; lon: number };
type Craft = { type?: string; reg?: string; owner?: string };
type Photo = { src: string; credit: string; link: string };

const cache = new Map<string, any>();
async function cached<T>(key: string, f: () => Promise<T>): Promise<T> {
  if (cache.has(key)) return cache.get(key);
  const p = f().catch(() => null as any); cache.set(key, p); return p;
}
const ap = (a: any): Airport | undefined => a && { iata: a.iata_code || a.icao_code, city: a.municipality || a.name, lat: a.latitude, lon: a.longitude };
const route = (cs: string) => cached<Route | null>("r:" + cs, async () => {
  const r = await (await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`)).json();
  const f = r?.response?.flightroute; if (!f) return null;
  return { flight: f.callsign_iata || f.callsign, airline: f.airline?.name, o: ap(f.origin), d: ap(f.destination) };
});
const craft = (hex: string) => cached<Craft | null>("a:" + hex, async () => {
  const r = await (await fetch(`https://api.adsbdb.com/v0/aircraft/${hex}`)).json();
  const a = r?.response?.aircraft; if (!a) return null;
  return { type: [a.manufacturer, a.type].filter(Boolean).join(" "), reg: a.registration, owner: a.registered_owner };
});
const photo = (hex: string) => cached<Photo | null>("p:" + hex, async () => {
  const r = await (await fetch(`https://api.planespotters.net/pub/photos/hex/${hex}`)).json();
  const p = r?.photos?.[0]; if (!p) return null;
  return { src: p.thumbnail_large?.src || p.thumbnail?.src, credit: p.photographer, link: p.link };
});

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;
function km(a: [number, number], b: [number, number]) {
  const dl = rad(b[0] - a[0]), dn = rad(b[1] - a[1]);
  const x = Math.sin(dl / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const num = (v: number) => Math.round(v).toLocaleString("da-DK");

/* ---------- kort af tiles (CARTO dark, data fra OpenStreetMap) ---------- */
function MapTiles({ lat, lon, home, track }: { lat: number; lon: number; home?: [number, number]; track?: number }) {
  const z = 10, n = 2 ** z;
  const X = ((lon + 180) / 360) * n, Y = ((1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2) * n;
  const tx = Math.floor(X), ty = Math.floor(Y), fx = X - tx, fy = Y - ty, T = 256;
  const pos = (la: number, lo: number) => {
    const x = ((lo + 180) / 360) * n, y = ((1 - Math.log(Math.tan(rad(la)) + 1 / Math.cos(rad(la))) / Math.PI) / 2) * n;
    return { left: `calc(50% + ${(x - X) * T}px)`, top: `calc(50% + ${(y - Y) * T}px)` };
  };
  const tiles = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = (((tx + dx) % n) + n) % n, y = ty + dy; if (y < 0 || y >= n) continue;
    const st = { left: `calc(50% + ${(dx - fx) * T}px)`, top: `calc(50% + ${(dy - fy) * T}px)`, width: T, height: T };
    tiles.push(<img key={`b${dx}:${dy}`} alt="" draggable={false} src={`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}`}
      className="absolute max-w-none select-none" style={st} />);
    tiles.push(<img key={`l${dx}:${dy}`} alt="" draggable={false} src={`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/${z}/${y}/${x}`}
      className="pointer-events-none absolute max-w-none select-none" style={st} />);
  }
  return (
    <div className="relative size-full overflow-hidden rounded-2xl bg-[#1d1f22]" data-noglas>
      {tiles}
      {home && <span className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#3ecf8e] shadow" style={pos(home[0], home[1])} title="Hjem" />}
      <span className="absolute -translate-x-1/2 -translate-y-1/2 text-[#ffd84a] drop-shadow-[0_0_8px_rgba(255,216,74,.7)]" style={{ ...pos(lat, lon) }}>
        <svg viewBox="0 0 24 24" width="34" height="34" style={{ transform: `rotate(${track ?? 0}deg)` }} fill="currentColor"><path d="M12 2c.8 0 1.3.9 1.3 2v5.2l7.7 4.5v2l-7.7-2.3v4.4l2.2 1.7V21L12 20l-3.5 1v-1.5l2.2-1.7v-4.4L3 15.7v-2l7.7-4.5V4c0-1.1.5-2 1.3-2z" /></svg>
      </span>
      <span className="absolute bottom-1.5 left-2 text-[9px] text-white/50">Esri, HERE, Garmin · © OpenStreetMap</span>
    </div>
  );
}

function Radar() {
  return (
    <div className="relative grid size-40 place-items-center">
      {[1, 2, 3].map((i) => <span key={i} className="absolute rounded-full border border-[#3ecf8e]/25" style={{ width: `${i * 33}%`, height: `${i * 33}%` }} />)}
      <motion.span className="absolute inset-0 rounded-full" style={{ background: "conic-gradient(from 0deg, rgba(62,207,142,.35), transparent 25%)" }}
        animate={{ rotate: 360 }} transition={{ duration: 3, repeat: Infinity, ease: "linear" }} />
      <span className="size-2 rounded-full bg-[#3ecf8e]" />
    </div>
  );
}

export function FlyCard({ hass, config }: { hass: Hass; config: FlyConfig }) {
  const cfg = { ...FLY_DEFAULT, ...config };
  const st = hass.states[cfg.entity];
  const a = st?.attributes || {};
  const hex: string | undefined = st && st.state !== "ingen" && st.state !== "unknown" && st.state !== "unavailable" ? String(a.hex || st.state).toLowerCase() : undefined;
  const cs: string | undefined = a.flight ? String(a.flight).trim() : undefined;
  const [info, setInfo] = useState<{ r?: Route | null; c?: Craft | null; p?: Photo | null }>({});
  const [flash, setFlash] = useState(false);
  const last = useRef<string | undefined>(undefined);

  useEffect(() => {   // nyt fly: grønt blink og hent rute, flytype og billede
    if (!hex) { setInfo({}); last.current = undefined; return; }
    if (last.current === hex) return;
    last.current = hex; setInfo({}); setFlash(true);
    let on = true; const t = setTimeout(() => setFlash(false), 2200);
    Promise.all([cs ? route(cs) : Promise.resolve(null), craft(hex), photo(hex)]).then(([r, c, p]) => on && setInfo({ r, c, p }));
    return () => { on = false; clearTimeout(t); setFlash(false); };
  }, [hex]);

  useEffect(() => {   // kaldesignalet kan komme lidt efter selve flyet
    if (!hex || !cs || info.r) return;
    let on = true; route(cs).then((r) => on && r && setInfo((i) => ({ ...i, r }))); return () => { on = false; };
  }, [hex, cs]);

  const home: [number, number] | undefined = hass.config?.latitude != null ? [hass.config.latitude!, hass.config.longitude!] : undefined;
  const alt = typeof a.alt_baro === "number" ? a.alt_baro : typeof a.alt_geom === "number" ? a.alt_geom : undefined;
  const r = info.r, o = r?.o, d = r?.d;
  const here: [number, number] | undefined = typeof a.lat === "number" ? [a.lat, a.lon] : undefined;
  const prog = o && d && here ? Math.max(0, Math.min(1, km([o.lat, o.lon], here) / Math.max(1, km([o.lat, o.lon], here) + km(here, [d.lat, d.lon])))) : undefined;
  const left = d && here ? km(here, [d.lat, d.lon]) : undefined;
  const type = info.c?.type || a.desc || a.t;
  const reg = info.c?.reg || a.r;

  return (
    <div className="relative overflow-hidden rounded-3xl bg-[#0b0d10] p-3 text-white sm:p-4" style={{ fontFamily: "-apple-system, 'SF Pro Display', 'Segoe UI', system-ui, sans-serif" }}>
      <AnimatePresence>
        {flash && (
          <motion.div key="flash" className="absolute inset-0 z-20 grid place-items-center bg-[#2fe04f] text-center text-[clamp(26px,6vw,54px)] font-semibold leading-tight tracking-wide text-[#0d3b16]"
            initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0.75, 1] }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
            NYT FLY<br />OPDAGET
          </motion.div>
        )}
      </AnimatePresence>

      {!hex || !here ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center gap-4 text-center">
          <Radar />
          <div><div className="text-lg font-semibold">Ingen fly over huset lige nu</div>
            <div className="text-sm text-white/55">{st ? "Kigger efter fly inden for ca. 45 km …" : `Sensoren ${cfg.entity} findes ikke endnu`}</div></div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-[1.25fr_1fr]">
          <div className="h-[240px] md:h-auto md:min-h-[300px]"><MapTiles lat={here[0]} lon={here[1]} home={home} track={a.track} /></div>
          <div className="flex flex-col gap-3">
            <div className="relative aspect-[3/2] overflow-hidden rounded-2xl bg-white/5">
              {info.p?.src ? <img src={info.p.src} alt={type || "Fly"} className="size-full object-cover" /> : <div className="grid size-full place-items-center text-sm text-white/40">{info.p === null ? "Intet billede" : "Henter billede …"}</div>}
              {info.p?.credit && <a href={info.p.link} target="_blank" rel="noreferrer" className="absolute bottom-1 right-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[9px] text-white/80">© {info.p.credit} / Planespotters.net</a>}
            </div>
            <div className="flex items-start justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-white/50">
              <div><div>{r?.airline || info.c?.owner || "Fly"}</div><div className="mt-0.5 text-[15px] normal-case tracking-normal text-white">{type || "Ukendt type"}</div></div>
              {reg && <div className="text-right"><div>Registrering</div><div className="mt-0.5 text-[15px] tracking-normal text-white">{reg}</div></div>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-white/5 px-3 py-2"><div className="text-[10px] font-semibold uppercase tracking-wider text-white/50">Højde</div>
                <div className="text-2xl font-semibold tabular-nums">{alt !== undefined ? num(alt * 0.3048) : "–"}<span className="ml-0.5 text-xs text-white/50">m</span></div></div>
              <div className="rounded-xl bg-white/5 px-3 py-2"><div className="text-[10px] font-semibold uppercase tracking-wider text-white/50">Fart</div>
                <div className="text-2xl font-semibold tabular-nums">{typeof a.gs === "number" ? num(a.gs * 1.852) : "–"}<span className="ml-0.5 text-xs text-white/50">km/t</span></div></div>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-3 md:col-span-2">
            <div className="w-[88px] shrink-0"><div className="text-3xl font-bold leading-none">{o?.iata || "—"}</div><div className="truncate text-[11px] uppercase tracking-wide text-white/55">{o?.city || "Ukendt"}</div></div>
            <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <div className="text-sm font-bold tracking-wide">{r?.flight || cs || hex.toUpperCase()}</div>
              <div className="relative h-0.5 w-full rounded bg-white/15">
                <div className="absolute inset-y-0 left-0 rounded bg-[#3ecf8e]" style={{ width: `${(prog ?? 0) * 100}%` }} />
                {prog !== undefined && <span className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-white" style={{ left: `${prog * 100}%` }}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style={{ transform: "rotate(90deg)" }}><path d="M12 2c.8 0 1.3.9 1.3 2v5.2l7.7 4.5v2l-7.7-2.3v4.4l2.2 1.7V21L12 20l-3.5 1v-1.5l2.2-1.7v-4.4L3 15.7v-2l7.7-4.5V4c0-1.1.5-2 1.3-2z" /></svg></span>}
              </div>
              <div className="flex w-full justify-between text-[10px] uppercase tracking-wide text-white/50">
                <span>{typeof a.dst === "number" ? `${num(a.dst * 1.852)} km fra huset` : ""}</span>
                <span>{left !== undefined ? `${num(left)} km tilbage` : ""}</span>
              </div>
            </div>
            <div className="w-[88px] shrink-0 text-right"><div className="text-3xl font-bold leading-none">{d?.iata || "—"}</div><div className="truncate text-[11px] uppercase tracking-wide text-white/55">{d?.city || "Ukendt"}</div></div>
          </div>
        </div>
      )}
    </div>
  );
}
