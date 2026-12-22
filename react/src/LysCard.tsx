import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { RangeSlider } from "./liquid-glass/controls/RangeSlider";
import { Switch } from "./liquid-glass/controls/Switch";

export type Hass = { states: Record<string, any>; callService: (d: string, s: string, data?: any, target?: any) => Promise<any> };
export type LysConfig = { title?: string; rooms: { name: string; lights: ({ entity: string; name?: string } | string)[] }[] };

const ROOMS: LysConfig["rooms"] = [
  { name: "Stue", lights: [{ entity: "light.stue", name: "Loftlys" }, { entity: "light.lys_stue_venstre_light", name: "Lampe venstre" }, { entity: "light.lys_stue_hojre_light", name: "Lampe højre" }, { entity: "light.hue_color_lamp_1_2", name: "Farvelampe" }, { entity: "light.hue_ambiance_pendant_1", name: "Sofabord" }] },
  { name: "Køkken", lights: [{ entity: "light.kokken", name: "Køkkenlys" }, { entity: "light.kokken_lys", name: "Bordlys" }, { entity: "light.hue_ambiance_pendant_1_2", name: "Pendel" }, { entity: "light.hue_white_spot_1", name: "Spots" }] },
  { name: "Soveværelse", lights: [{ entity: "light.sovevaerelse", name: "Loftlys" }, { entity: "light.hue_lightstrip_plus_1_2", name: "Lysbånd" }] },
  { name: "Gang", lights: [{ entity: "light.hall", name: "Entré" }, { entity: "light.lampe_gang", name: "Lampe gang" }, { entity: "light.trappe_nederst", name: "Trappe nederst" }, { entity: "light.trappe_overst", name: "Trappe øverst" }] },
  { name: "Ude", lights: [{ entity: "light.hoveddor_light", name: "Hoveddør" }, { entity: "light.trappe_foran_light", name: "Trappe foran" }, { entity: "light.have_bagved", name: "Have bagved" }, { entity: "light.garage", name: "Garage" }] },
  { name: "Bar & kontor", lights: [{ entity: "light.bar_venstre", name: "Bar venstre" }, { entity: "light.bar_midt", name: "Bar midt" }, { entity: "light.bar_hojre", name: "Bar højre" }, { entity: "light.kontor", name: "Kontor" }, { entity: "light.gamer_strip", name: "Gamer LED" }] },
];
export const LYS_DEFAULT: LysConfig = { rooms: ROOMS };

const toHex = (rgb?: number[]) => (rgb && rgb.length === 3 ? "#" + rgb.map((v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, "0")).join("") : "#ffb020");
const dimmable = (s: any) => { const m = s?.attributes?.supported_color_modes || []; return m.some((x: string) => x !== "onoff"); };

function Lamp({ hass, id, name }: { hass: Hass; id: string; name: string }) {
  const s = hass.states[id], on = s?.state === "on", un = !s || s.state === "unavailable";
  const pct = on && s.attributes.brightness != null ? Math.max(1, Math.round(s.attributes.brightness / 2.55)) : 0;
  const color = on ? toHex(s.attributes.rgb_color) : "#ffb020";
  const t = useRef<any>(null), mine = useRef<{ v: number; at: number } | null>(null);
  const shown = mine.current && Date.now() - mine.current.at < 1500 ? mine.current.v : pct;   // lad ikke HA-opdateringer flytte skyderen under fingeren
  const setBri = (v: number) => { mine.current = { v, at: Date.now() }; clearTimeout(t.current); t.current = setTimeout(() => {   // vent til fingeren holder pause
    if (v <= 0) hass.callService("light", "turn_off", {}, { entity_id: id }); else hass.callService("light", "turn_on", { brightness_pct: Math.round(v) }, { entity_id: id });
  }, 250); };
  useEffect(() => () => clearTimeout(t.current), []);
  return (
    <motion.div layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: un ? 0.45 : 1, y: 0 }} exit={{ opacity: 0 }}
      className={`rounded-2xl border px-3.5 py-3 transition-colors ${on ? "border-white/20 bg-white/[0.10]" : "border-white/10 bg-white/[0.04]"}`}>
      <div className="flex items-center gap-3">
        <span className="size-2.5 shrink-0 rounded-full transition-all" style={{ background: on ? color : "rgba(255,255,255,.18)", boxShadow: on ? `0 0 12px ${color}` : "none" }} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-white">{name}</div>
          <div className="text-[11px] text-white/55">{un ? "Utilgængelig" : on ? (pct ? `${pct} %` : "Tændt") : "Slukket"}</div>
        </div>
        <div className={un ? "pointer-events-none" : ""}>
          <Switch checked={on} theme="dark" size="sm" color={on ? color : "#30d158"} label="" onChange={(c) => hass.callService("light", c ? "turn_on" : "turn_off", {}, { entity_id: id })} />
        </div>
      </div>
      {dimmable(s) && !un && (
        <div className="mt-2 [&_[data-theme]]:max-w-none">
          <RangeSlider value={shown} min={0} max={100} theme="dark" size="sm" color={color} label="" showValue={false} startIcon="moon" endIcon="sun" onChange={setBri} />
        </div>
      )}
    </motion.div>
  );
}

export function LysCard({ hass, config }: { hass: Hass; config: LysConfig }) {
  const rooms = config.rooms.map((r) => ({ name: r.name, lights: r.lights.map((l) => (typeof l === "string" ? { entity: l } : l)).filter((l) => hass.states[l.entity]) })).filter((r) => r.lights.length);
  const [room, setRoom] = useState(0);
  const cur = rooms[Math.min(room, rooms.length - 1)];
  const countOn = (r: (typeof rooms)[number]) => r.lights.filter((l) => hass.states[l.entity]?.state === "on").length;
  const allOn = rooms.reduce((n, r) => n + countOn(r), 0);
  const curOn = cur ? cur.lights.filter((l) => hass.states[l.entity]?.state === "on").map((l) => l.entity) : [];
  const glow = useMemo(() => { const c = cur?.lights.map((l) => hass.states[l.entity]).filter((s) => s?.state === "on").map((s) => toHex(s.attributes.rgb_color)) || []; return c[0] || null; }, [hass, cur]);
  if (!cur) return null;
  return (
    <div className="dark font-sans text-white" data-theme="dark">
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0d1714] p-4 sm:p-5">
        {/* farvede klatter bag glasset: Liquid Glass skal have noget at bøje */}
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -left-10 -top-16 size-64 rounded-full bg-emerald-500/25 blur-3xl" />
          <div className="absolute -right-10 top-24 size-56 rounded-full bg-indigo-500/20 blur-3xl" />
          <motion.div className="absolute bottom-[-4rem] left-1/3 size-72 rounded-full blur-3xl" animate={{ background: glow || "rgba(255,176,32,0)", opacity: glow ? 0.35 : 0 }} transition={{ duration: 0.8 }} />
        </div>
        <div className="relative">
          <div className="flex items-end gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-white/55">{config.title || "Lys"}</div>
              <div className="mt-1 text-2xl font-bold">{allOn ? `${allOn} ${allOn === 1 ? "lampe" : "lamper"} tændt` : "Alt er slukket"}</div>
            </div>
            {curOn.length > 0 && (
              <button onClick={() => hass.callService("light", "turn_off", {}, { entity_id: curOn })} className="ml-auto rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold backdrop-blur transition active:scale-95 hover:bg-white/15">
                Sluk {cur.name.toLowerCase()}
              </button>
            )}
          </div>
          <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
            {rooms.map((r, i) => { const n = countOn(r), act = r === cur;
              return (
                <button key={r.name} onClick={() => setRoom(i)} className={`relative shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${act ? "text-[#062015]" : "text-white/70 hover:text-white"}`}>
                  {act && <motion.span layoutId="lys-room" className="absolute inset-0 rounded-full bg-[#3ecf8e]" transition={{ type: "spring", bounce: 0.25, duration: 0.45 }} />}
                  <span className="relative">{r.name}{n ? ` · ${n}` : ""}</span>
                </button>
              ); })}
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <AnimatePresence mode="popLayout">
              {cur.lights.map((l) => <Lamp key={cur.name + l.entity} hass={hass} id={l.entity} name={l.name || hass.states[l.entity]?.attributes.friendly_name || l.entity} />)}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
