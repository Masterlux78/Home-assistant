// Styring bygget med Bencho (MIT, (c) 2026 Lorenzo Cabra): rullende tæller til varmepumpen, flydende kontakt,
// "træk for at bekræfte" til store handlinger, bølge-skydere til rullegardiner og små lyde ved tryk.
import { useEffect, useRef, useState } from "react";
import { SlideConfirm } from "@/bencho/SlideConfirm";
import { Counter } from "@/bencho/Counter";
import { Toggle } from "@/bencho/Toggle";
import { WakeSlider } from "@/bencho/WakeSlider";
import { play, type SoundName } from "@/bencho/sounds";

type Hass = { states: Record<string, any>; callService: (d: string, s: string, data?: any, target?: any) => Promise<any> };
export type StyringAction = { label: string; done?: string; service: string; data?: any; target?: any; when?: { entity: string; state: string } };
export type StyringConfig = { title?: string; climate?: string; covers: string[]; actions: StyringAction[] };

export const STYRING_DEFAULT: StyringConfig = {
  title: "Styring",
  climate: "climate.varmepumpe",
  covers: ["cover.vindue_1", "cover.vindue_2", "cover.vindue_3", "cover.vindue_4", "cover.sovevaerelse"],
  actions: [
    { label: "Sluk alt lys", done: "Lyset er slukket", service: "light.turn_off", target: { entity_id: "all" } },
    { label: "Start støvsugeren", done: "Støvsugeren kører", service: "vacuum.start", target: { entity_id: "vacuum.roborock_s6" } },
    { label: "Åbn carporten", done: "Carporten åbner", service: "cover.open_cover", target: { entity_id: "cover.carport" }, when: { entity: "cover.carport", state: "closed" } },
    { label: "Luk carporten", done: "Carporten lukker", service: "cover.close_cover", target: { entity_id: "cover.carport" }, when: { entity: "cover.carport", state: "open" } },
  ],
};

const MODES: [string, string][] = [["heat", "Varme"], ["cool", "Køl"], ["heat_cool", "Auto"], ["fan_only", "Blæser"]];
const ACTION: Record<string, string> = { heating: "varmer op", cooling: "køler", idle: "holder temperaturen", fan: "blæser", drying: "affugter", off: "slukket" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const nameOf = (s: any, id: string) => cap(String(s?.attributes.friendly_name || id).replace(/^home /i, ""));

let soundOn = true;
try { soundOn = localStorage.getItem("hjem-lyd") !== "0"; } catch { /* privat vindue */ }
const sfx = (n: SoundName, o?: { pitch?: number; volume?: number }) => { if (soundOn) try { play(n, { volume: 0.6, ...o }); } catch { /* ingen lyd */ } };

function Panel({ title, sub, children, right }: { title: string; sub?: string; children: any; right?: any }) {
  return (
    <section className="flex flex-col gap-4 rounded-[28px] border border-white/10 bg-[#141414] p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold text-white">{title}</h2>
          {sub && <p className="text-[13px] text-white/55">{sub}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function StyringCard({ hass, config }: { hass: Hass; config: StyringConfig }) {
  const cfg = { ...STYRING_DEFAULT, ...config };
  const hr = useRef(hass); hr.current = hass;
  const [lyd, setLyd] = useState(soundOn);
  /* træk-knapperne er faste i bredden, så de skal passe til telefonen */
  const [vw, setVw] = useState(() => window.innerWidth);
  useEffect(() => { const f = () => setVw(window.innerWidth); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  const slideW = Math.max(220, Math.min(320, vw - 116));
  const call = (svc: string, data?: any, target?: any) => { const [d, s] = svc.split("."); return hr.current.callService(d, s, data || {}, target); };

  /* varmepumpe: tælleren sender først, når man har holdt en pause på 0,7 s */
  const cl = cfg.climate ? hass.states[cfg.climate] : undefined;
  const target = cl ? Math.round(Number(cl.attributes.temperature ?? 20)) : 20;
  const tmr = useRef(0);
  const setTemp = (v: number) => {
    sfx("tick", { pitch: 0.9 + (v - 16) / 30 });
    clearTimeout(tmr.current);
    tmr.current = window.setTimeout(() => call("climate.set_temperature", { temperature: v }, { entity_id: cfg.climate }), 700);
  };
  useEffect(() => () => clearTimeout(tmr.current), []);
  const clOn = cl && cl.state !== "off";

  const actions = cfg.actions.filter((a) => !a.when || hass.states[a.when.entity]?.state === a.when.state);

  return (
    <div className="bch flex flex-col gap-4 rounded-3xl bg-[#0a0a0a] p-4 text-white sm:p-5" data-theme="dark" style={{ fontFamily: "var(--font-ui)" }}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold">{cfg.title}</h1>
          <p className="hidden text-[13px] text-white/55 sm:block">Varme, rullegardiner og de store knapper</p>
        </div>
        <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[13px] text-white/70">
          Lyd ved tryk
          <span className="liq-small"><Toggle checked={lyd} label="Lyd ved tryk" onChange={(v) => { soundOn = v; setLyd(v); try { localStorage.setItem("hjem-lyd", v ? "1" : "0"); } catch { /* ok */ } if (v) sfx("latch"); }} /></span>
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-4">
        {cl && cl.state !== "unavailable" && (
          <Panel title={nameOf(cl, cfg.climate!)} sub={`Inde ${String(cl.attributes.current_temperature ?? "–").replace(".", ",")}° · ${ACTION[cl.attributes.hvac_action] || cl.state}`}
            right={<span className="liq-small"><Toggle checked={!!clOn} label="Varmepumpe tænd/sluk" onChange={(v) => { sfx("latch"); call(v ? "climate.turn_on" : "climate.turn_off", {}, { entity_id: cfg.climate }); }} /></span>}>
            <div className="flex flex-col items-center gap-4 pb-1" style={{ opacity: clOn ? 1 : 0.45, transition: "opacity .3s" }}>
              <div className="flex items-center gap-3">
                <Counter value={target} min={Number(cl.attributes.min_temp ?? 16)} max={Number(cl.attributes.max_temp ?? 30)} places={2}
                  label="Ønsket temperatur. Træk op eller ned for at ændre den." onChange={setTemp} />
                <span className="text-[28px] font-medium text-white/60">°C</span>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {MODES.filter(([m]) => (cl.attributes.hvac_modes || []).includes(m)).map(([m, n]) => (
                  <button key={m} type="button" onClick={() => { sfx("clack"); call("climate.set_hvac_mode", { hvac_mode: m }, { entity_id: cfg.climate }); }}
                    className={"rounded-full border px-4 py-1.5 text-[13px] font-medium transition-colors " + (cl.state === m ? "border-white bg-white text-black" : "border-white/15 text-white/75 hover:border-white/40")}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </Panel>
        )}

        <Panel title="Store handlinger" sub="Træk hele vejen over for at sætte i gang">
          <div className="flex flex-col items-center gap-3 py-1">
            {actions.map((a) => (
              <SlideConfirm key={a.label} width={slideW} label={a.label} doneLabel={a.done || "Udført"}
                onConfirm={() => { sfx("landed"); call(a.service, a.data, a.target); }} />
            ))}
          </div>
        </Panel>
        </div>

        <Panel title="Rullegardiner" sub="Træk i stregerne · 100 % er helt åbent">
          <div className="flex flex-col gap-3">
            {cfg.covers.map((id) => {
              const s = hass.states[id]; if (!s) return null;
              const pos = Number(s.attributes.current_position ?? (s.state === "open" ? 100 : 0));
              return (
                <div key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="min-w-[96px] text-[14px] text-white/80">{nameOf(s, id)}</span>
                  <WakeSlider bars={28} value={pos} suffix=" %" label={`${nameOf(s, id)} position`}
                    onChange={(v) => { sfx("glide", { pitch: 0.8 + v / 250 }); call("cover.set_cover_position", { position: v }, { entity_id: id }); }} />
                </div>
              );
            })}
          </div>
        </Panel>
      </div>
    </div>
  );
}
