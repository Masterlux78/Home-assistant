// Dynamisk ø øverst på Hjem-siderne, bygget på beUI's DynamicIsland (MIT, (c) 2026 Saurabh Chauhan).
// I ro: klokken, temperatur og tændte lys. Musik: lydbølger og titel. Støvsuger: mens den kører.
// Døre, vinduer og personer: folder sig ud et øjeblik med en besked.
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Pause, Play, SkipBack, SkipForward, DoorOpen, House, Lightbulb, Thermometer, Zap } from "lucide-react";
import { DynamicIsland, DynamicIslandView } from "@/beui/dynamic-island";

const getHass = (): any => (document.querySelector("home-assistant") as any)?.hass;
const INSIDE = "sensor.stue_temperature", POWER = "sensor.watts_live_5005428_positive_active_power";
const DOOR = ["door", "window", "garage_door", "opening"];
const nm = (s: any) => { const n = String(s?.attributes.friendly_name || s?.entity_id || "").replace(/^home /i, ""); return n.charAt(0).toUpperCase() + n.slice(1); };
const clock = () => new Date().toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit" });

function EqBars() {
  const reduce = useReducedMotion();
  return (
    <span className="flex h-4 items-end gap-0.5" aria-hidden>
      {[0, 0.18, 0.09, 0.27].map((delay) => (
        <motion.span key={delay} animate={reduce ? undefined : { scaleY: [0.4, 1, 0.55, 0.9, 0.4] }}
          transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut", delay }}
          className="h-full w-0.5 origin-bottom rounded-full bg-[#3ecf8e]" style={{ scaleY: 0.6 }} />
      ))}
    </span>
  );
}

type Snap = { t: string; temp?: string; lights: number; power?: string; music?: any; vac?: any };
function snapshot(h: any): Snap {
  const S = h.states, st = (id: string) => S[id];
  const playing = Object.values<any>(S).filter((s) => s.entity_id.startsWith("media_player.") && s.state === "playing" && s.attributes.media_title)
    .sort((a, b) => (b.entity_id.includes("spotify") ? 1 : 0) - (a.entity_id.includes("spotify") ? 1 : 0))[0];
  const vac = Object.values<any>(S).find((s) => s.entity_id.startsWith("vacuum.") && ["cleaning", "returning"].includes(s.state));
  return {
    t: clock(),
    temp: st(INSIDE) && !isNaN(+st(INSIDE).state) ? (+st(INSIDE).state).toLocaleString("da-DK", { maximumFractionDigits: 1 }) + "°" : undefined,
    lights: Object.values<any>(S).filter((s) => s.entity_id.startsWith("light.") && s.state === "on" && !h.entities?.[s.entity_id]?.hidden).length,
    power: st(POWER) && !isNaN(+st(POWER).state) ? Math.round(+st(POWER).state) + " W" : undefined,
    music: playing && { id: playing.entity_id, title: playing.attributes.media_title, artist: playing.attributes.media_artist || nm(playing), art: playing.attributes.entity_picture, on: nm(playing) },
    vac: vac && { id: vac.entity_id, name: nm(vac), state: vac.state, bat: vac.attributes.battery_level },
  };
}

export function Island() {
  const [snap, setSnap] = useState<Snap | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; sub: string; icon: "door" | "home" } | null>(null);
  const prev = useRef<Record<string, string>>({}), sig = useRef(""), msgT = useRef(0);

  useEffect(() => {
    const tick = () => {
      const h = getHass(); if (!h) return;
      const s = snapshot(h), k = JSON.stringify(s);
      if (k !== sig.current) { sig.current = k; setSnap(s); }
      // døre/vinduer der åbnes og personer der kommer hjem
      for (const e of Object.values<any>(h.states)) {
        const d = e.entity_id.split(".")[0];
        const watch = d === "person" || (d === "binary_sensor" && DOOR.includes(e.attributes.device_class));
        if (!watch) continue;
        const was = prev.current[e.entity_id]; prev.current[e.entity_id] = e.state;
        if (was === undefined || was === e.state) continue;
        const hit = d === "person" ? (e.state === "home" ? { text: `${nm(e)} kom hjem`, sub: "Velkommen hjem", icon: "home" as const } : null)
          : e.state === "on" ? { text: `${nm(e)} blev åbnet`, sub: clock(), icon: "door" as const } : null;
        if (hit) {
          setMsg(hit); setView("msg"); clearTimeout(msgT.current);
          msgT.current = window.setTimeout(() => setView((v) => (v === "msg" ? null : v)), 5000);
        }
      }
    };
    tick(); const t = setInterval(tick, 1000);
    return () => { clearInterval(t); clearTimeout(msgT.current); };
  }, []);

  if (!snap) return null;
  const h = getHass();
  const call = (d: string, s: string, id: string) => h?.callService(d, s, { entity_id: id });
  const m = snap.music, v = snap.vac;
  const toggle = () => setView((cur) => (cur ? null : m ? "music" : v ? "vac" : "home"));

  const compact = m ? (<><EqBars /><span className="max-w-[180px] truncate">{m.title}</span></>)
    : v ? (<><Zap className="size-3.5 text-[#7fd8ff]" /><span>{v.state === "cleaning" ? "Støvsuger" : "Kører hjem"}</span></>)
    : (<><span className="size-1.5 rounded-full bg-[#3ecf8e]" /><span className="tabular-nums">{snap.t}</span>{snap.temp && <span className="opacity-60">{snap.temp}</span>}
        {snap.lights > 0 && <span className="flex items-center gap-1 opacity-60"><Lightbulb className="size-3" />{snap.lights}</span>}</>);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(18px,env(safe-area-inset-bottom))] z-[8] flex justify-center">
      <div className="pointer-events-auto cursor-pointer" onClick={toggle} title="Tryk for at folde ud">
        <DynamicIsland view={view} compact={compact} className="bg-black text-white ring-1 ring-white/10">
          <DynamicIslandView id="home" className="gap-6">
            <div className="flex items-center gap-6 whitespace-nowrap text-sm">
              <div className="flex flex-col"><span className="text-[11px] uppercase tracking-wider opacity-50">Klokken</span><span className="text-xl font-semibold tabular-nums">{snap.t}</span></div>
              {snap.temp && <div className="flex flex-col"><span className="flex items-center gap-1 text-[11px] uppercase tracking-wider opacity-50"><Thermometer className="size-3" />Inde</span><span className="text-xl font-semibold">{snap.temp}</span></div>}
              <div className="flex flex-col"><span className="flex items-center gap-1 text-[11px] uppercase tracking-wider opacity-50"><Lightbulb className="size-3" />Lys</span><span className="text-xl font-semibold">{snap.lights} tændt</span></div>
              {snap.power && <div className="flex flex-col"><span className="flex items-center gap-1 text-[11px] uppercase tracking-wider opacity-50"><Zap className="size-3" />Strøm</span><span className="text-xl font-semibold">{snap.power}</span></div>}
            </div>
          </DynamicIslandView>

          {m && (
            <DynamicIslandView id="music" className="gap-4">
              <div className="flex items-center gap-4" onClick={(e) => e.stopPropagation()}>
                {m.art ? <img src={m.art} alt="" className="size-14 rounded-xl object-cover" /> : <div className="size-14 rounded-xl bg-white/10" />}
                <div className="flex w-[170px] flex-col whitespace-nowrap sm:w-[210px]">
                  <span className="truncate text-sm font-semibold">{m.title}</span>
                  <span className="truncate text-xs opacity-60">{m.artist}</span>
                  <span className="mt-0.5 truncate text-[11px] text-[#3ecf8e]">på {m.on}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" aria-label="Forrige" className="grid size-9 place-items-center rounded-full hover:bg-white/10" onClick={() => call("media_player", "media_previous_track", m.id)}><SkipBack className="size-4" /></button>
                  <button type="button" aria-label="Pause" className="grid size-10 place-items-center rounded-full bg-white text-black" onClick={() => call("media_player", "media_play_pause", m.id)}>{getHass()?.states[m.id]?.state === "playing" ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
                  <button type="button" aria-label="Næste" className="grid size-9 place-items-center rounded-full hover:bg-white/10" onClick={() => call("media_player", "media_next_track", m.id)}><SkipForward className="size-4" /></button>
                </div>
              </div>
            </DynamicIslandView>
          )}

          {v && (
            <DynamicIslandView id="vac" className="gap-4">
              <div className="flex items-center gap-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                <Zap className="size-6 text-[#7fd8ff]" />
                <div className="flex flex-col"><span className="text-sm font-semibold">{v.name}</span><span className="text-xs opacity-60">{v.state === "cleaning" ? "støvsuger" : "kører hjem"}{v.bat != null ? ` · ${v.bat} % batteri` : ""}</span></div>
                {v.state === "cleaning" && <button type="button" className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black" onClick={() => call("vacuum", "return_to_base", v.id)}>Send hjem</button>}
              </div>
            </DynamicIslandView>
          )}

          {msg && (
            <DynamicIslandView id="msg" className="gap-3">
              <div className="flex items-center gap-3 whitespace-nowrap">
                <span className="grid size-10 place-items-center rounded-full bg-[#3ecf8e]/20 text-[#3ecf8e]">{msg.icon === "home" ? <House className="size-5" /> : <DoorOpen className="size-5" />}</span>
                <div className="flex flex-col"><span className="text-sm font-semibold">{msg.text}</span><span className="text-xs opacity-60">{msg.sub}</span></div>
              </div>
            </DynamicIslandView>
          )}
        </DynamicIsland>
      </div>
    </div>
  );
}
