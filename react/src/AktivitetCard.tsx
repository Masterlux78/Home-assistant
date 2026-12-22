// Aktivitet bygget med Arc UI (MIT, (c) 2026 Elia Kuratli): målere for huset lige nu,
// et varmekort over strømforbruget hver dag det seneste år og en tidslinje over dagen i dag.
import { useEffect, useRef, useState } from "react";
import { Gauge, type GaugeThreshold } from "@/arc/gauge/gauge";
import { ActivityHeatmap, type ActivityDay } from "@/arc/activity-heatmap/activity-heatmap";
import { Timeline, type TimelineEvent } from "@/arc/timeline/timeline";

type Hass = { states: Record<string, any>; callWS: (m: any) => Promise<any>; config?: { time_zone?: string } };
export type AktivitetGauge = { entity: string; label: string; min: number; max: number; unit: string; decimals?: number; thresholds: GaugeThreshold[] };
export type AktivitetConfig = { title?: string; energy: string; gauges: AktivitetGauge[]; log_domains?: string[] };

export const AKTIVITET_DEFAULT: AktivitetConfig = {
  title: "Aktivitet",
  energy: "sensor.watts_live_5005428_positive_active_energy",
  log_domains: ["light", "cover", "person", "vacuum", "lock", "climate", "alarm_control_panel", "binary_sensor"],
  gauges: [
    { entity: "sensor.watts_live_5005428_positive_active_power", label: "Strøm nu", min: 0, max: 4000, unit: " W",
      thresholds: [{ from: 0, tone: "success", label: "Lavt" }, { from: 1200, tone: "warning", label: "Normalt" }, { from: 2500, tone: "danger", label: "Højt" }] },
    { entity: "sensor.elpriser_inkl_afgifter", label: "Elpris", min: 0, max: 5, unit: " kr", decimals: 2,
      thresholds: [{ from: 0, tone: "success", label: "Billig" }, { from: 2, tone: "warning", label: "Middel" }, { from: 3, tone: "danger", label: "Dyr" }] },
    { entity: "sensor.stue_temperature", label: "Inde · stuen", min: 10, max: 30, unit: "°", decimals: 1,
      thresholds: [{ from: 10, tone: "warning", label: "Koldt" }, { from: 19, tone: "success", label: "Behageligt" }, { from: 24, tone: "danger", label: "Varmt" }] },
    { entity: "sensor.stue_humidity", label: "Luftfugtighed", min: 0, max: 100, unit: " %",
      thresholds: [{ from: 0, tone: "warning", label: "Tørt" }, { from: 40, tone: "success", label: "Godt" }, { from: 60, tone: "warning", label: "Fugtigt" }, { from: 70, tone: "danger", label: "For fugtigt" }] },
  ],
};

/* dansk tekst til logbogen */
const DOOR = ["door", "window", "garage_door", "opening"];
function phrase(domain: string, state: string, dc?: string) {
  if (domain === "light" || domain === "switch") return state === "on" ? "blev tændt" : state === "off" ? "blev slukket" : null;
  if (domain === "cover") return ({ open: "blev åbnet", closed: "blev lukket", opening: "åbner", closing: "lukker" } as any)[state] ?? null;
  if (domain === "binary_sensor") return DOOR.includes(dc || "") ? (state === "on" ? "blev åbnet" : state === "off" ? "blev lukket" : null) : null;
  if (domain === "person") return state === "home" ? "kom hjem" : state === "not_home" ? "tog hjemmefra" : `er ved ${state}`;
  if (domain === "vacuum") return ({ cleaning: "begyndte at støvsuge", docked: "kørte hjem i dock", returning: "kører hjem", error: "har en fejl", paused: "holder pause" } as any)[state] ?? null;
  if (domain === "lock") return ({ locked: "blev låst", unlocked: "blev låst op" } as any)[state] ?? null;
  if (domain === "climate") return state === "off" ? "blev slukket" : `skiftede til ${({ heat: "varme", cool: "køl", heat_cool: "auto", dry: "affugtning", fan_only: "blæser" } as any)[state] || state}`;
  if (domain === "alarm_control_panel") return ({ armed_away: "blev slået til (ude)", armed_home: "blev slået til (hjemme)", disarmed: "blev slået fra", triggered: "GIK I ALARM" } as any)[state] ?? null;
  return null;
}
const DOM_NAME: Record<string, string> = { light: "Lys", cover: "Gardin / port", person: "Person", vacuum: "Støvsuger", lock: "Lås", climate: "Varme", alarm_control_panel: "Alarm", binary_sensor: "Dør / vindue" };
const ymd = (t: number, tz: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);

export function AktivitetCard({ hass, config }: { hass: Hass; config: AktivitetConfig }) {
  const cfg = { ...AKTIVITET_DEFAULT, ...config };
  const hr = useRef(hass); hr.current = hass;
  const tz = hass.config?.time_zone || "Europe/Copenhagen";
  const [days, setDays] = useState<ActivityDay[]>([]);
  const [log, setLog] = useState<TimelineEvent[] | null>(null);   // null = henter stadig
  const [now, setNow] = useState(Date.now());
  const [pick, setPick] = useState<string | null>(null);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30e3); return () => clearInterval(t); }, []);

  /* strøm pr. dag i et år (fra Home Assistants statistik) – hentes igen hver time */
  useEffect(() => {
    let on = true;
    const load = async () => {
      const h = hr.current, start = new Date(Date.now() - 365 * 864e5); start.setHours(0, 0, 0, 0);
      const r = await h.callWS({ type: "recorder/statistics_during_period", start_time: start.toISOString(), statistic_ids: [cfg.energy], period: "day", types: ["change"] });
      const wh = /^wh$/i.test(h.states[cfg.energy]?.attributes.unit_of_measurement || "");
      const out = (r[cfg.energy] || []).map((d: any) => ({ date: ymd(d.start + 12 * 3600e3, tz), count: Math.max(0, Math.round((d.change || 0) / (wh ? 1000 : 1))) }));
      if (on) setDays(out);
    };
    load().catch(() => setTimeout(() => load().catch(() => {}), 4e3)); const t = setInterval(() => load().catch(() => {}), 3600e3);
    return () => { on = false; clearInterval(t); };
  }, [cfg.energy]);

  /* dagens logbog for de vigtige ting – hentes hvert minut */
  useEffect(() => {
    let on = true;
    const load = async () => {
      const h = hr.current, doms = cfg.log_domains || [];
      const ids = Object.values<any>(h.states).filter((s) => {
        const d = s.entity_id.split(".")[0];
        return doms.includes(d) && (d !== "binary_sensor" || DOOR.includes(s.attributes.device_class));
      }).map((s) => s.entity_id);
      if (!ids.length) return;
      const start = new Date(); start.setHours(0, 0, 0, 0); start.setTime(start.getTime() - 6 * 3600e3);   // lidt af i går med
      const r: any[] = await h.callWS({ type: "logbook/get_events", start_time: start.toISOString(), entity_ids: ids });
      const ev: TimelineEvent[] = [];
      for (const e of r) {
        if (!e.entity_id || e.state == null) continue;
        const d = e.entity_id.split(".")[0], st = h.states[e.entity_id];
        const p = phrase(d, e.state, st?.attributes.device_class); if (!p) continue;
        ev.push({ id: `${e.entity_id}:${e.when}`, at: Math.round(e.when * 1000), actor: st?.attributes.friendly_name || e.name || e.entity_id, title: p,
          meta: DOM_NAME[d], tone: e.state === "error" || e.state === "triggered" ? "danger" : d === "person" && e.state === "home" ? "success" : "neutral" });
      }
      if (on) setLog(ev.slice(-80));
    };
    // logbogen kan være 10-20 s om at svare på en stor database; fejler den, prøves igen om 5 s
    let busy = false, t0 = 0;
    const run = () => { if (busy) return; busy = true; load().catch(() => { t0 = window.setTimeout(run, 5e3); }).finally(() => { busy = false; }); };
    run(); const t = setInterval(run, 60e3);
    return () => { on = false; clearTimeout(t0); clearInterval(t); };
  }, [(cfg.log_domains || []).join()]);

  const total = days.reduce((a, d) => a + d.count, 0);
  /* farverne følger fordelingen: hver nuance dækker ca. en fjerdedel af dagene, så én ekstrem dag ikke gør resten ens */
  const q = (() => {
    const v = days.map((d) => d.count).filter((x) => x > 0).sort((a, b) => a - b);
    if (v.length < 8) return undefined;
    const at = (f: number) => v[Math.min(v.length - 1, Math.floor(f * v.length))];
    const t: [number, number, number] = [at(0.25), at(0.5), at(0.75)];
    return t[0] < t[1] && t[1] < t[2] ? t : undefined;
  })();
  const pickDay = pick ? days.find((d) => d.date === pick) : null;

  return (
    <div className="arc flex flex-col gap-4 rounded-3xl bg-[var(--background)] p-4 text-[var(--foreground)] sm:p-5" data-theme="dark" data-accent="green" style={{ fontFamily: "var(--font-body)" }}>
      <div>
        <h1 className="v2-title">{cfg.title}</h1>
        <p className="v2-body text-[var(--text-secondary)]">Huset lige nu, strømmen det seneste år og hvad der er sket i dag</p>
      </div>

      <section className="grid grid-cols-2 gap-x-2 gap-y-6 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-5 lg:grid-cols-4">
        {cfg.gauges.map((g) => {
          const v = parseFloat(hass.states[g.entity]?.state);
          return <Gauge key={g.entity} value={isNaN(v) ? g.min : v} min={g.min} max={g.max} label={g.label} unit={g.unit} decimals={g.decimals ?? 0}
            thresholds={g.thresholds} detail={isNaN(v) ? "ingen data" : undefined} />;
        })}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:items-start">
        <section className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="v2-heading">Strøm hver dag</h2>
          <div className="overflow-x-auto pb-1">
            {days.length > 0 && <ActivityHeatmap days={days} label="Strømforbrug pr. dag det seneste år" period="det seneste år" unit={{ one: "kWh", other: "kWh" }}
              weekStartsOn={1} locale="da-DK" thresholds={q} selectedDate={pick} onSelectDate={(d) => setPick((p) => (p === d ? null : d))} />}
          </div>
          <p className="v2-caption text-[var(--text-muted)]">
            {pickDay ? `${new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(pickDay.date + "T12:00:00Z"))}: ${pickDay.count.toLocaleString("da-DK")} kWh`
              : days.length ? `I gennemsnit ${(total / days.length).toLocaleString("da-DK", { maximumFractionDigits: 1 })} kWh om dagen · tryk på en dag for at se den` : "Henter statistik …"}
          </p>
        </section>

        <section className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="v2-heading">Dagbog</h2>
          {log === null ? <p className="v2-body text-[var(--text-secondary)]">Henter dagbog …</p>
            : log.length ? <Timeline events={log} now={now} label="Hændelser i dag" timeZone={tz} locale="da-DK" maxHeight={420} headingLevel={3} />
            : <p className="v2-body text-[var(--text-secondary)]">Ingen hændelser endnu.</p>}
        </section>
      </div>
    </div>
  );
}
