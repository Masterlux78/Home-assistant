// Skråfoto af huset: Klimadatastyrelsens flyfotos fra nord, øst, syd, vest og lodret, for hvert år de er taget.
// Listen over billeder kommer fra en REST-sensor (nøglen bliver i Home Assistant); billedudsnittene læses direkte fra COG-filerne.
// Omregningen fra sted til billedpunkt følger getImageXY i @dataforsyningen/saul (MIT, Klimadatastyrelsen).
import { useEffect, useMemo, useRef, useState, type PointerEvent as PE } from "react";
import { fromUrl, type GeoTIFF } from "geotiff";
import { Columns2, House, Loader2, Minus, Plus } from "lucide-react";

type Hass = { states: Record<string, any>; config?: any };
export type SkraaConfig = { entity: string; title?: string; height?: string; shots?: Shot[] };   // shots: færdig liste i stedet for sensoren
export const SKRAA_DEFAULT: SkraaConfig = { entity: "sensor.skraafoto", title: "Huset fra luften" };

export type Shot = { id: string; year: string; dir: string; url: string; at?: string; x: number; y: number; w: number; h: number; off: number; img?: [string, number][] };   // img: gemte udsnit omkring huset [adresse, antal billedpunkter fra midten til kanten]
const DIRS: [string, string][] = [["north", "Mod nord"], ["east", "Mod øst"], ["south", "Mod syd"], ["west", "Mod vest"], ["nadir", "Lige ned"]];

/** WGS84 → UTM zone 32N (EPSG:25832), som kameraets position er angivet i. */
export function utm32(lat: number, lon: number): [number, number] {
  const a = 6378137, f = 1 / 298.257222101, k0 = .9996, n = f / (2 - f), r = Math.PI / 180, A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240], p = lat * r, l = (lon - 9) * r, e = 2 * Math.sqrt(n) / (1 + n);
  const t = Math.sinh(Math.atanh(Math.sin(p)) - e * Math.atanh(e * Math.sin(p))), xi = Math.atan2(t, Math.cos(l)), et = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let E = et, N = xi; al.forEach((c, i) => { const j = 2 * (i + 1); E += c * Math.cos(j * xi) * Math.sinh(j * et); N += c * Math.sin(j * xi) * Math.cosh(j * et); });
  return [500000 + k0 * A * E, k0 * A * N];
}
/** Hvor i billedet ligger punktet? */
export function project(p: any, X: number, Y: number, Z: number): [number, number] {
  const io = p["pers:interior_orientation"], [xx, yy] = io.principal_point_offset, px = io.pixel_spacing[0], [w, h] = io.sensor_array_dimensions, [X0, Y0, Z0] = p["pers:perspective_center"], r = Math.PI / 180;
  const o = p["pers:omega"] * r, f = p["pers:phi"] * r, k = p["pers:kappa"] * r, { cos: C, sin: S } = Math, dx = X - X0, dy = Y - Y0, dz = Z - Z0;
  const q = S(f) * dx - S(o) * C(f) * dy + C(o) * C(f) * dz;
  const u = C(f) * C(k) * dx + (C(o) * S(k) + S(o) * S(f) * C(k)) * dy + (S(o) * S(k) - C(o) * S(f) * C(k)) * dz;
  const v = -C(f) * S(k) * dx + (C(o) * C(k) - S(o) * S(f) * S(k)) * dy + (S(o) * C(k) + C(o) * S(f) * S(k)) * dz;
  // sauls række tælles nedefra; billedfilens tælles oppefra, så y vendes i forhold til saul
  const x = io.focal_length * u / q, y = io.focal_length * v / q;
  return [w / 2 - (x - xx) / px, h / 2 + (y - yy) / px];
}
/** Det billede pr. år og retning, hvor huset ligger tættest på midten. */
export function choose(features: any[], X: number, Y: number, Z: number): Shot[] {
  const best = new Map<string, Shot>();
  for (const f of features) {
    try {
      const p = f.properties, url = f.assets?.data?.href, dir = p.direction, year = (String(f.collection).match(/\d{4}/) || [String(p.datetime).slice(0, 4)])[0]; if (!url || !dir) continue;
      const [w, h] = p["pers:interior_orientation"].sensor_array_dimensions, [x, y] = project(p, X, Y, Z); if (!(x > 0 && y > 0 && x < w && y < h)) continue;
      const off = Math.hypot(x / w - .5, y / h - .5), k = year + dir, b = best.get(k); if (!b || off < b.off) best.set(k, { id: f.id, year, dir, url, at: p.datetime, x, y, w, h, off });
    } catch { /* et billede uden kameradata springes over */ }
  }
  return [...best.values()];
}

const files = new Map<string, Promise<{ t: GeoTIFF; sizes: [number, number][] }>>();
const openTiff = (url: string) => { let p = files.get(url); if (!p) { p = (async () => { const t = await fromUrl(url), n = await t.getImageCount(), sizes: [number, number][] = []; for (let i = 0; i < n; i++) { const m = await t.getImage(i); sizes.push([m.getWidth(), m.getHeight()]); } return { t, sizes }; })(); files.set(url, p); p.catch(() => files.delete(url)); } return p; };

/** Tegner udsnittet omkring (cx, cy); s er antal billedpunkter pr. skærmpunkt. */
export async function draw(cv: HTMLCanvasElement, shot: Shot, cx: number, cy: number, s: number, W: number, H: number, sig: AbortSignal) {
  const dpr = Math.min(2, window.devicePixelRatio || 1), { t, sizes } = await openTiff(shot.url), full = sizes[0]; if (sig.aborted) return;
  let i = 0; sizes.forEach(([w], j) => { const f = full[0] / w; if (f <= s / dpr * 1.25 && w < sizes[i][0]) i = j; });   // mindste udgave, der stadig er skarp nok
  const im = await t.getImage(i), k = sizes[i][0] / full[0], x0 = (cx - W * s / 2) * k, y0 = (cy - H * s / 2) * k, x1 = x0 + W * s * k, y1 = y0 + H * s * k;
  const a = Math.max(0, Math.floor(x0)), b = Math.max(0, Math.floor(y0)), c = Math.min(sizes[i][0], Math.ceil(x1)), d = Math.min(sizes[i][1], Math.ceil(y1)); if (c <= a || d <= b) throw new Error("Uden for billedet");
  const rgb = (await im.readRGB({ window: [a, b, c, d], interleave: true, signal: sig })) as any; if (sig.aborted) return;
  const tw = c - a, th = d - b, id = new ImageData(tw, th); for (let n = 0, m = 0; n < tw * th; n++) { id.data[m++] = rgb[n * 3]; id.data[m++] = rgb[n * 3 + 1]; id.data[m++] = rgb[n * 3 + 2]; id.data[m++] = 255; }
  const tmp = document.createElement("canvas"); tmp.width = tw; tmp.height = th; tmp.getContext("2d")!.putImageData(id, 0, 0);
  cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext("2d")!, z = cv.width / (x1 - x0); g.imageSmoothingQuality = "high"; g.fillStyle = "#11161d"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(tmp, (a - x0) * z, (b - y0) * z, tw * z, th * z);
}

const pics = new Map<string, Promise<HTMLImageElement>>();
const pic = (u: string) => { let p = pics.get(u); if (!p) { p = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { pics.delete(u); no(new Error("billedet svarer ikke")); }; i.src = u; }); pics.set(u, p); } return p; };
/** Som draw, men fra udsnit gemt i Home Assistant. Virker i alle browsere, også dem COG-serveren afviser. */
async function drawSaved(cv: HTMLCanvasElement, shot: Shot, cx: number, cy: number, s: number, W: number, H: number, sig: AbortSignal) {
  const l = [...shot.img!].sort((a, b) => b[1] - a[1]), ox = cx - shot.x, oy = cy - shot.y, near = l[l.length - 1][1], fits = Math.abs(ox) + W * s / 2 <= near && Math.abs(oy) + H * s / 2 <= near;
  const use = fits ? [l[l.length - 1]] : l, im = await Promise.all(use.map(([u]) => pic(u))); if (sig.aborted) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), z = dpr / s; cv.width = W * dpr; cv.height = H * dpr; const g = cv.getContext("2d")!; g.imageSmoothingQuality = "high"; g.fillStyle = "#11161d"; g.fillRect(0, 0, cv.width, cv.height);
  use.forEach(([, r], i) => g.drawImage(im[i], cv.width / 2 + (-ox - r) * z, cv.height / 2 + (-oy - r) * z, 2 * r * z, 2 * r * z));
}

function Photo({ shot, view, W, H, onState, clip }: { shot: Shot; view: { dx: number; dy: number; s: number }; W: number; H: number; onState: (s: string) => void; clip?: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (!W || !cv.current) return; const a = new AbortController(); onState("load"); (shot.img?.length ? drawSaved : draw)(cv.current, shot, shot.x + view.dx, shot.y + view.dy, view.s, W, H, a.signal).then(() => !a.signal.aborted && onState(""), (e) => !a.signal.aborted && onState(String(e?.message || e))); return () => a.abort(); }, [shot.url, view.dx, view.dy, view.s, W, H]);
  return <canvas ref={cv} style={{ clipPath: clip }} />;
}

const ZOOM = [.5, .75, 1, 1.5, 2, 3, 4.5, 7, 10];
export function SkraafotoCard({ hass, config }: { hass: Hass; config: SkraaConfig }) {
  const cfg = { ...SKRAA_DEFAULT, ...config }, st = hass.states[cfg.entity], z = hass.states["zone.home"]?.attributes || {}, lat = z.latitude ?? hass.config?.latitude, lon = z.longitude ?? hass.config?.longitude, el = hass.config?.elevation || 0;
  const shots = useMemo(() => { if (cfg.shots?.length) return cfg.shots; const [X, Y] = utm32(lat, lon); return choose(st?.attributes?.features || [], X, Y, el); }, [config.shots, st?.attributes?.features, lat, lon, el]);
  const years = [...new Set(shots.map((s) => s.year))].sort().reverse(), [dir, setDir] = useState("north"), [year, setYear] = useState(""), [old, setOld] = useState(""), [cmp, setCmp] = useState(false), [cut, setCut] = useState(50);
  const [v, setV] = useState({ dx: 0, dy: 0, s: 1.5 }), [drag, setDrag] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null), [pin, setPin] = useState(true), [s1, setS1] = useState(""), [s2, setS2] = useState("");
  const box = useRef<HTMLDivElement>(null), [sz, setSz] = useState({ W: 0, H: 0 });
  useEffect(() => { const e = box.current; if (!e) return; let t = 0; const o = new ResizeObserver(() => { clearTimeout(t); t = window.setTimeout(() => setSz({ W: Math.round(e.clientWidth), H: Math.round(e.clientHeight) }), 80); }); o.observe(e); return () => { clearTimeout(t); o.disconnect(); }; }, [!!shots.length]);
  const dirs = DIRS.filter(([d]) => shots.some((s) => s.dir === d)), D = dirs.some(([d]) => d === dir) ? dir : dirs[0]?.[0], here = years.filter((y) => shots.some((s) => s.year === y && s.dir === D));
  const Y1 = here.includes(year) ? year : here[0], Y0 = here.includes(old) && old !== Y1 ? old : [...here].reverse().find((y) => y !== Y1), A = shots.find((s) => s.year === Y1 && s.dir === D), B = cmp ? shots.find((s) => s.year === Y0 && s.dir === D) : undefined;
  const zoom = (n: number) => setV((c) => { const i = ZOOM.indexOf(c.s) - n; return { ...c, s: ZOOM[Math.max(0, Math.min(ZOOM.length - 1, i))] }; });
  const down = (e: PE) => { if ((e.target as HTMLElement).closest("button,input")) return; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDrag({ x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); };
  const move = (e: PE) => drag && setDrag({ ...drag, dx: e.clientX - drag.x, dy: e.clientY - drag.y });
  const up = () => { if (drag && (drag.dx || drag.dy)) setV((c) => ({ ...c, dx: c.dx - drag.dx * c.s, dy: c.dy - drag.dy * c.s })); setDrag(null); };
  const bad = [s1, B ? s2 : ""].find((x) => x && x !== "load"), busy = s1 === "load" || (!!B && s2 === "load"), t = `translate(${drag?.dx || 0}px,${drag?.dy || 0}px)`;
  const when = (s?: Shot) => (s?.at ? new Date(s.at).toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" }) : "");
  return <div className="sf" data-noglas="">
    <style>{CSS}</style>
    <div className="hd"><div><h2>{cfg.title}</h2><p>{A ? (B ? `${when(B)} og ${when(A)}` : `Fotograferet ${when(A)}`) : "Flyfotos fra Klimadatastyrelsen"}</p></div>
      {!!dirs.length && <div className="seg" role="group" aria-label="Retning">{dirs.map(([d, n]) => <button key={d} className={d === D ? "on" : ""} aria-pressed={d === D} onClick={() => setDir(d)}>{n}</button>)}</div>}</div>
    {!A ? <div className="no">{!st ? "Sensoren til Skråfoto er ikke sat op endnu." : ["unavailable", "unknown"].includes(st.state) ? "Kunne ikke hente listen over flyfotos." : "Der er ingen flyfotos af dette sted."}</div> : <>
      <div className="vw" ref={box} style={{ height: cfg.height || "min(56dvh, 640px)" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} onDoubleClick={() => zoom(1)}>
        <div className="ly" style={{ transform: t }}>{B && <Photo shot={B} view={v} {...sz} onState={setS2} />}<Photo shot={A} view={v} {...sz} onState={setS1} clip={B ? `inset(0 0 0 ${cut}%)` : undefined} />
          {pin && <i className="pin" style={{ left: sz.W / 2 - v.dx / v.s, top: sz.H / 2 - v.dy / v.s }} />}</div>
        {B && <><i className="cut" style={{ left: `${cut}%` }} /><b className="l">{Y0}</b><b className="r">{Y1}</b><input type="range" min={0} max={100} value={cut} onChange={(e) => setCut(+e.target.value)} aria-label="Skift mellem årene" /></>}
        {busy && <Loader2 className="spin" />}{bad && !busy && <div className="er">Kunne ikke hente billedet: {bad}</div>}
        <div className="zm"><button aria-label="Zoom ind" onClick={() => zoom(1)}><Plus /></button><button aria-label="Zoom ud" onClick={() => zoom(-1)}><Minus /></button><button aria-label="Tilbage til huset" onClick={() => { setV({ dx: 0, dy: 0, s: 1.5 }); setPin(true); }} onDoubleClick={(e) => e.stopPropagation()}><House /></button></div>
      </div>
      <div className="ft"><div className="seg" role="group" aria-label="År">{here.map((y) => <button key={y} className={y === Y1 ? "on" : cmp && y === Y0 ? "sec" : ""} aria-pressed={y === Y1} onClick={() => { if (cmp && y !== Y1 && y < Y1!) setOld(y); else setYear(y); }}>{y}</button>)}</div>
        {here.length > 1 && <button className={`cp ${cmp ? "on" : ""}`} aria-pressed={cmp} onClick={() => setCmp(!cmp)}><Columns2 />Før og nu</button>}<label><input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} />Vis prik på huset</label></div></>}
    <small>Kilde: Skråfoto, Klimadatastyrelsen (CC BY 4.0)</small></div>;
}
const CSS = `
.sf{container-type:inline-size;padding:18px;border-radius:22px;background:#10161e;color:#eef3f8;font:14px/1.4 -apple-system,"SF Pro Display","Segoe UI",system-ui,sans-serif}.sf *{box-sizing:border-box}.sf h2,.sf p{margin:0}.sf h2{font-size:22px;font-weight:700}.sf p,.sf small{color:#9fb0c0}.sf small{display:block;margin-top:12px;font-size:12px}
.sf button{font:inherit;color:inherit;border:0;cursor:pointer;background:none}.sf svg{width:19px;height:19px}.sf button:focus-visible,.sf input:focus-visible{outline:2px solid #fff;outline-offset:2px}.sf .hd,.sf .ft{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.sf .hd{margin-bottom:14px}.sf .ft{margin-top:14px;justify-content:flex-start}
.seg{display:flex;gap:3px;padding:4px;border-radius:13px;background:#1d2630;overflow-x:auto;scrollbar-width:none;max-width:100%}.sf .seg button{min-height:38px;padding:0 14px;border-radius:10px;font-weight:600;white-space:nowrap;color:#c3cfda}.sf .seg .on{background:#f2c14e;color:#1a1405}.sf .seg .sec{background:#3a4a5a;color:#fff}.sf .cp{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 15px;border-radius:13px;background:#1d2630;font-weight:600}.sf .cp.on{background:#f2c14e;color:#1a1405}.sf label{display:flex;align-items:center;gap:8px;min-height:44px;color:#c3cfda;cursor:pointer}.sf label input{accent-color:#f2c14e;width:18px;height:18px}
.vw{position:relative;overflow:hidden;border-radius:16px;background:#0a0e13;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}.vw:active{cursor:grabbing}.ly,.ly canvas{position:absolute;inset:0;width:100%;height:100%}.pin{position:absolute;width:16px;height:16px;margin:-8px;border-radius:50%;border:3px solid #fff;background:#f2c14e;box-shadow:0 0 0 2px rgba(0,0,0,.5)}
.cut{position:absolute;inset:0 auto 0 0;width:3px;margin-left:-1px;background:#fff}.vw b{position:absolute;top:12px;padding:4px 11px;border-radius:9px;background:rgba(0,0,0,.65)}.vw .l{left:12px}.vw .r{right:12px}.vw input{position:absolute;left:14px;right:70px;bottom:16px;width:calc(100% - 84px);height:28px;accent-color:#f2c14e}.zm{position:absolute;right:12px;bottom:12px;display:grid;gap:7px}.sf .zm button{display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;background:rgba(0,0,0,.65)}
.sf .spin{position:absolute;left:14px;bottom:52px;width:28px;height:28px;animation:sfs 1s linear infinite}@keyframes sfs{to{transform:rotate(360deg)}}.er,.no{padding:40px 16px;text-align:center;color:#c3cfda}.er{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(10,14,19,.8)}@container(max-width:560px){.sf .seg button{padding:0 11px;font-size:13px}.sf .hd .seg{width:100%}}
`;
