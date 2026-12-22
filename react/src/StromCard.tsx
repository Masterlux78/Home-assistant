import { useEffect, useMemo, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { EvilBarChart } from "@/registry/charts/recharts-bar-chart";
import { EvilAreaChart } from "@/registry/charts/recharts-area-chart";
import type { ChartConfig } from "@/registry/ui/recharts-chart";

export type Hass = { states: Record<string, any>; callWS: (m: any) => Promise<any> };
export type StromConfig = { energy: string; cost?: string; power: string; price?: string; title?: string };

const DAYS = ["søn", "man", "tir", "ons", "tor", "fre", "lør"];
const kwhConfig = { kwh: { label: "kWh", colors: { dark: ["#10b981", "#34d399"], light: ["#047857"] } } } satisfies ChartConfig;
const wConfig = { w: { label: "Watt", colors: { dark: ["#f59e0b"], light: ["#b45309"] } } } satisfies ChartConfig;

const fmt = (v: number, d = 1) => (isFinite(v) ? v.toLocaleString("da-DK", { minimumFractionDigits: d, maximumFractionDigits: d }) : "–");
const num = (s: any) => { const v = parseFloat(s && s.state); return isFinite(v) ? v : NaN; };

function LiveWatt({ value }: { value: number }) {   // tallet tæller blødt op og ned, når strømmen ændrer sig
  const mv = useMotionValue(isFinite(value) ? value : 0);
  const text = useTransform(mv, (v) => Math.round(v).toLocaleString("da-DK"));
  useEffect(() => { if (isFinite(value)) { const c = animate(mv, value, { duration: 0.8, ease: "easeOut" }); return c.stop; } }, [value]);
  return <motion.span>{text}</motion.span>;
}

async function stats(h: Hass, ids: string[], period: string, start: Date, end?: Date) {
  try { return await h.callWS({ type: "recorder/statistics_during_period", start_time: start.toISOString(), end_time: end?.toISOString(), statistic_ids: ids, period, types: ["change"], units: { energy: "kWh" } }); }
  catch { return {}; }
}

export function StromCard({ hass, config }: { hass: Hass; config: StromConfig }) {
  const [tab, setTab] = useState<"dag" | "uge" | "live">("dag");
  const [hours, setHours] = useState<{ t: string; kwh: number }[] | null>(null);
  const [days, setDays] = useState<{ t: string; kwh: number }[] | null>(null);
  const [live, setLive] = useState<{ t: string; w: number }[] | null>(null);
  const [today, setToday] = useState({ kwh: NaN, kr: NaN });
  const power = num(hass.states[config.power]), price = config.price ? num(hass.states[config.price]) : NaN;

  useEffect(() => {
    let dead = false;
    const load = async () => {
      const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      const ids = [config.energy, ...(config.cost ? [config.cost] : [])];
      const [h, w] = await Promise.all([stats(hass, ids, "hour", d0), stats(hass, [config.energy], "day", new Date(d0.getTime() - 6 * 864e5))]);
      const hr = (h[config.energy] || []) as any[], byH: Record<number, number> = {};
      hr.forEach((p) => { byH[new Date(p.start).getHours()] = (byH[new Date(p.start).getHours()] || 0) + (p.change || 0); });
      const nowH = new Date().getHours();
      const H = Array.from({ length: 24 }, (_, i) => ({ t: String(i).padStart(2, "0"), kwh: i <= nowH ? +(byH[i] || 0).toFixed(3) : 0 }));
      const kr = ((config.cost && h[config.cost]) || []).reduce((s: number, p: any) => s + (p.change || 0), 0);
      const D = ((w[config.energy] || []) as any[]).map((p) => { const dt = new Date(p.start); return { t: `${DAYS[dt.getDay()]} ${dt.getDate()}.`, kwh: +(p.change || 0).toFixed(2) }; });
      let L: { t: string; w: number }[] = [];
      try {
        const r = await hass.callWS({ type: "history/history_during_period", start_time: new Date(Date.now() - 6 * 3600e3).toISOString(), entity_ids: [config.power], minimal_response: true, no_attributes: true });
        const pts = ((r && r[config.power]) || []).map((p: any) => ({ ts: (p.lu || p.last_updated_ts || 0) * 1000 || Date.parse(p.last_updated), v: parseFloat(p.s ?? p.state) })).filter((p: any) => isFinite(p.v));
        const B: Record<number, number[]> = {};   // 5-minutters gennemsnit
        pts.forEach((p: any) => { const k = Math.floor(p.ts / 300e3); (B[k] = B[k] || []).push(p.v); });
        L = Object.keys(B).map(Number).sort((a, b) => a - b).map((k) => { const d = new Date(k * 300e3); return { t: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`, w: Math.round(B[k].reduce((a, b) => a + b, 0) / B[k].length) }; });
      } catch {}
      if (dead) return;
      setHours(H); setDays(D); setLive(L); setToday({ kwh: hr.reduce((s, p) => s + (p.change || 0), 0), kr: config.cost ? kr : NaN });
    };
    load(); const iv = setInterval(load, 5 * 60e3);
    return () => { dead = true; clearInterval(iv); };
  }, [config.energy, config.cost, config.power]);

  const peak = useMemo(() => (hours ? hours.reduce((m, x) => (x.kwh > m.kwh ? x : m), hours[0]) : null), [hours]);
  const Tab = ({ k, children }: { k: typeof tab; children: any }) => (
    <button onClick={() => setTab(k)} className={`relative rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${tab === k ? "text-[#062015]" : "text-muted-foreground hover:text-foreground"}`}>
      {tab === k && <motion.span layoutId="strom-tab" className="absolute inset-0 rounded-full bg-primary" transition={{ type: "spring", bounce: 0.25, duration: 0.45 }} />}
      <span className="relative">{children}</span>
    </button>
  );

  return (
    <div className="dark font-sans text-foreground">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
        className="rounded-3xl border border-border bg-gradient-to-b from-[#132420]/95 to-[#0d1714]/95 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-amber-400 opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-amber-400" /></span>
              {config.title || "Strøm lige nu"}
            </div>
            <div className="mt-1 text-4xl font-bold tabular-nums tracking-tight sm:text-5xl"><LiveWatt value={power} /> <span className="text-lg font-semibold text-muted-foreground">W</span></div>
          </div>
          <div className="ml-auto grid grid-cols-3 gap-2 text-center">
            {[["I dag", `${fmt(today.kwh)} kWh`], ["Pris i dag", isFinite(today.kr) ? `${fmt(today.kr, 2)} kr` : "–"], ["Elpris nu", isFinite(price) ? `${fmt(price, 2)} kr` : "–"]].map(([l, v]) => (
              <div key={l} className="rounded-2xl bg-muted px-3 py-2"><div className="text-[11px] text-muted-foreground">{l}</div><div className="text-sm font-bold tabular-nums">{v}</div></div>
            ))}
          </div>
        </div>
        <div className="mt-4 flex items-center gap-1">
          <Tab k="dag">I dag</Tab><Tab k="uge">7 dage</Tab><Tab k="live">Live 6 t</Tab>
          {tab === "dag" && peak && peak.kwh > 0 && <span className="ml-auto text-[11px] text-muted-foreground">Højest kl. {peak.t}: {fmt(peak.kwh, 2)} kWh</span>}
        </div>
        <div className="mt-2 h-56 sm:h-64">
          {tab === "dag" && (
            <EvilBarChart key="dag" data={hours || []} config={kwhConfig} isLoading={!hours} className="h-full w-full">
              <EvilBarChart.Grid />
              <EvilBarChart.XAxis dataKey="t" interval={2} />
              <EvilBarChart.Tooltip variant="frosted-glass" />
              <EvilBarChart.Bar dataKey="kwh" variant="gradient" glowing />
            </EvilBarChart>
          )}
          {tab === "uge" && (
            <EvilBarChart key="uge" data={days || []} config={kwhConfig} isLoading={!days} className="h-full w-full">
              <EvilBarChart.Grid />
              <EvilBarChart.XAxis dataKey="t" />
              <EvilBarChart.Tooltip variant="frosted-glass" />
              <EvilBarChart.Bar dataKey="kwh" variant="duotone" />
            </EvilBarChart>
          )}
          {tab === "live" && (
            <EvilAreaChart key="live" data={live || []} config={wConfig} isLoading={!live} curveType="monotone" className="h-full w-full">
              <EvilAreaChart.Grid />
              <EvilAreaChart.XAxis dataKey="t" minTickGap={40} />
              <EvilAreaChart.YAxis width={44} />
              <EvilAreaChart.Tooltip variant="frosted-glass" />
              <EvilAreaChart.Area dataKey="w" variant="gradient" strokeVariant="solid"><EvilAreaChart.ActiveDot variant="default" /></EvilAreaChart.Area>
            </EvilAreaChart>
          )}
        </div>
      </motion.div>
    </div>
  );
}
