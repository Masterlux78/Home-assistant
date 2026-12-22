// Statuskort bygget med BoardUI (MIT, (c) 2026 Mertcan Dundar Esmergul): stat-kort med små grafer,
// et notifikationscenter og batterimålere. Al tekst er dansk via BoardUI's egen oversætter.
import { useEffect, useMemo, useRef, useState } from "react";
import { RiBatteryLowLine, RiDownloadCloud2Line, RiToolsLine, RiNotification3Fill } from "@remixicon/react";
import { StatCards, type Stat } from "@/boardui/components/application/dashboard/stat-cards";
import { NotificationCenter, type NotificationCenterItem } from "@/boardui/components/application/notification-center/notification-center";
import { Meter } from "@/boardui/components/base/meter/meter";
import { Button } from "@/boardui/components/base/buttons/button";
import { I18nProvider } from "react-aria-components";
import { TemplateCopyProvider } from "@/boardui/components/foundations/template-copy/template-copy";

export type StatusStat = { entity: string; label: string; unit?: string; decimals?: number; lowerIsBetter?: boolean };
export type StatusConfig = { title?: string; stats: StatusStat[]; low_battery?: number; batteries_shown?: number; exclude?: string[] };
type Hass = { states: Record<string, any>; callWS: (m: any) => Promise<any>; callService: (d: string, s: string, data?: any) => Promise<any>; connection: any };

export const STATUS_DEFAULT: StatusConfig = {
  title: "Status i huset",
  low_battery: 20,
  batteries_shown: 8,
  stats: [
    { entity: "sensor.stue_temperature", label: "Inde · stuen", unit: "°", decimals: 1 },
    { entity: "sensor.stue_humidity", label: "Luftfugtighed", unit: " %", decimals: 0 },
    { entity: "sensor.varmepumpe_outside_temperature", label: "Ude", unit: "°", decimals: 1 },
    { entity: "sensor.watts_live_5005428_positive_active_power", label: "Strøm nu", unit: " W", decimals: 0, lowerIsBetter: true },
  ],
};

/* ---------- dansk tekst til BoardUI's komponenter ---------- */
const DA: Record<string, string> = {
  All: "Alle", Mentions: "Hjemmet", System: "System", "Mark all read": "Markér som læst",
  "No unread notifications": "Ingen ulæste", "New activity will appear here when it arrives.": "Nye beskeder dukker op her, når de kommer.",
  Unread: "Ulæst", "Notification category": "Kategori",
};
const translate = (t: string) => DA[t] ?? t.replace(/^(\d+) unread$/, "$1 ulæste");

const num = (v: number, d = 0) => v.toLocaleString("da-DK", { minimumFractionDigits: d, maximumFractionDigits: d });
function ago(iso?: string) {
  if (!iso) return "";
  const m = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "nu" : m < 60 ? `${Math.round(m)} min` : m < 1440 ? `${Math.round(m / 60)} t` : `${Math.round(m / 1440)} d`;
}
function cleanName(n: string) {   // "Kamera stue Battery Level Kamera stue" → "Kamera stue"
  let s = n.replace(/\b(battery level|battery|batteri|batteriniveau)\b/gi, " ").replace(/\s+/g, " ").trim();
  const w = s.split(" ");
  for (let k = Math.floor(w.length / 2); k > 0; k--) if (w.slice(-k).join(" ") === w.slice(0, k).join(" ")) { s = w.slice(0, -k).join(" "); break; }
  return /^[a-zæøå][a-zæøå]/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s;   // "iPad" forbliver "iPad"
}
const isBattery = (s: any) => s.entity_id.startsWith("sensor.") && s.attributes.device_class === "battery";
const go = (path: string) => { history.pushState(null, "", path); window.dispatchEvent(new CustomEvent("location-changed")); };

/* ---------- 24 timers historik, én værdi i timen ---------- */
async function history24(h: Hass, ids: string[]) {
  const start = new Date(Date.now() - 24 * 3600e3);
  const r = await h.callWS({ type: "history/history_during_period", start_time: start.toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true, significant_changes_only: false });
  const out: Record<string, { v: number[]; l: string[] }> = {};
  for (const id of ids) {
    const pts: [number, number][] = (r[id] || []).map((p: any) => [typeof p.lu === "number" ? p.lu * 1000 : new Date(p.last_updated || p.last_changed).getTime(), parseFloat(p.s ?? p.state)] as [number, number])
      .filter(([t, v]: [number, number]) => !isNaN(v) && !isNaN(t));
    const v: number[] = [], l: string[] = []; let last = pts.length ? pts[0][1] : NaN, j = 0;
    for (let i = 0; i < 24; i++) {   // timegennemsnit; tom time arver den forrige værdi
      const a = start.getTime() + i * 3600e3, b = a + 3600e3; let sum = 0, n = 0;
      while (j < pts.length && pts[j][0] < b) { if (pts[j][0] >= a) { sum += pts[j][1]; n++; } last = pts[j][1]; j++; }
      const val = n ? sum / n : last;
      if (!isNaN(val)) { v.push(val); l.push(`kl. ${String(new Date(a).getHours()).padStart(2, "0")}`); }
    }
    out[id] = { v, l };
  }
  return out;
}

export function StatusCard({ hass, config }: { hass: Hass; config: StatusConfig }) {
  const cfg = { ...STATUS_DEFAULT, ...config };
  const hr = useRef(hass); hr.current = hass;
  const [hist, setHist] = useState<Record<string, { v: number[]; l: string[] }>>({});
  const [pn, setPn] = useState<Record<string, any>>({});
  const [repairs, setRepairs] = useState<any[]>([]);
  const [allBat, setAllBat] = useState(false);
  const ids = cfg.stats.map((s) => s.entity).join(",");

  useEffect(() => {   // historik nu og hvert 10. minut
    let on = true; const load = () => history24(hr.current, ids.split(",")).then((x) => on && setHist(x)).catch(() => {});
    load(); const t = setInterval(load, 600e3); return () => { on = false; clearInterval(t); };
  }, [ids]);

  useEffect(() => {   // vedvarende beskeder (live) og reparationer
    let unsub: any, on = true;
    hr.current.connection?.subscribeMessage((e: any) => {
      setPn((cur) => {
        const n = e.type === "current" ? {} : { ...cur };
        for (const [k, v] of Object.entries(e.notifications || {})) { if (e.type === "removed") delete n[k]; else n[k] = v; }
        return n;
      });
    }, { type: "persistent_notification/subscribe" }).then((u: any) => { if (on) unsub = u; else u(); }).catch(() => {});
    const rep = () => hr.current.callWS({ type: "repairs/list_issues" }).then((r: any) => on && setRepairs((r.issues || []).filter((i: any) => !i.ignored && !i.dismissed_version))).catch(() => {});
    rep(); const t = setInterval(rep, 300e3);
    return () => { on = false; clearInterval(t); unsub?.(); };
  }, []);

  /* stat-kortene: sidste punkt er altid den aktuelle værdi */
  const stats: Stat[] = cfg.stats.map((s) => {
    const st = hass.states[s.entity], now = parseFloat(st?.state), d = s.decimals ?? 0;
    const series = [...(hist[s.entity]?.v || [])], labels = [...(hist[s.entity]?.l || [])];
    if (!isNaN(now)) { series.push(now); labels.push("nu"); }
    const first = series[0], diff = !isNaN(now) && first != null ? now - first : 0;
    const flat = Math.abs(diff) < Math.pow(10, -d) / 2;
    const good = s.lowerIsBetter ? diff < 0 : diff > 0;
    return {
      icon: RiNotification3Fill, label: s.label, value: isNaN(now) ? "–" : num(now, d) + (s.unit || ""),
      delta: flat ? "± 0" : (diff > 0 ? "+" : "−") + num(Math.abs(diff), d) + (s.unit || "").trim().replace("%", " %").replace(/^W$/, " W"),
      deltaColor: flat || !s.lowerIsBetter ? "neutral" : good ? "lime" : "rose",
      series, seriesLabels: labels, format: (v: number) => num(v, d) + (s.unit || ""),
    } as Stat;
  });

  /* batterier: unikke enheder, laveste først */
  const bats = useMemo(() => {
    const seen = new Set<string>(), out: { id: string; name: string; v: number; t?: string }[] = [];
    for (const s of Object.values(hass.states)) {
      if (!isBattery(s) || (cfg.exclude || []).includes(s.entity_id)) continue;
      const v = parseFloat(s.state); if (isNaN(v)) continue;
      const name = cleanName(s.attributes.friendly_name || s.entity_id), key = name + "|" + Math.round(v);
      if (seen.has(key)) continue; seen.add(key); out.push({ id: s.entity_id, name, v: Math.round(v), t: s.last_changed });
    }
    // samme navn to gange (fx to "Stue") → sæt producenten på, så man kan se forskel
    const h: any = hass, cnt: Record<string, number> = {};
    out.forEach((b) => (cnt[b.name] = (cnt[b.name] || 0) + 1));
    out.forEach((b) => {
      if (cnt[b.name] < 2) return;
      const d = h.devices?.[h.entities?.[b.id]?.device_id];
      b.name += " · " + (d?.manufacturer || b.id.replace(/^sensor\./, "")).replace(/ of Sweden$/, "");
    });
    return out.sort((a, b) => a.v - b.v || a.name.localeCompare(b.name, "da"));
  }, [hass]);
  const low = cfg.low_battery ?? 20;

  /* notifikationer: beskeder, reparationer, opdateringer og lave batterier */
  const items: NotificationCenterItem[] = [];
  for (const n of Object.values(pn).sort((a: any, b: any) => (b.created_at || "").localeCompare(a.created_at || ""))) {
    items.push({ id: "pn:" + n.notification_id, category: "system", group: "", title: n.title || "Besked", description: String(n.message || "").replace(/[*_`#>]/g, "").slice(0, 220),
      timestamp: ago(n.created_at), unread: true, status: "information", actions: [{ id: "dismiss", label: "Afvis", variant: "secondary" }] });
  }
  for (const r of repairs) {
    items.push({ id: "rep:" + r.domain + ":" + r.issue_id, category: "system", group: "", title: `Reparation: ${r.domain}`, description: String(r.translation_key || r.issue_id).replace(/_/g, " "),
      timestamp: ago(r.created), unread: true, status: r.severity === "error" || r.severity === "critical" ? "error" : "information", icon: RiToolsLine,
      actions: [{ id: "repairs", label: "Åbn reparationer", variant: "secondary" }] });
  }
  for (const s of Object.values(hass.states)) {
    if (!s.entity_id.startsWith("update.") || s.state !== "on") continue;
    items.push({ id: "upd:" + s.entity_id, category: "system", group: "", title: `Opdatering: ${s.attributes.title || cleanName(s.attributes.friendly_name || "")}`,
      description: `${s.attributes.installed_version ?? "?"} → ${s.attributes.latest_version ?? "?"}`, timestamp: ago(s.last_changed), status: "information", icon: RiDownloadCloud2Line,
      actions: [{ id: "updates", label: "Se opdateringer", variant: "secondary" }] });
  }
  for (const b of bats.filter((b) => b.v < low)) {
    items.push({ id: "bat:" + b.id, category: "mentions", group: "", title: `Lavt batteri: ${b.name}`, description: b.v <= 5 ? `${b.v} % tilbage – skift det snart.` : `${b.v} % tilbage.`,
      timestamp: ago(b.t), unread: b.v <= 5, status: b.v <= 5 ? "error" : "neutral", icon: RiBatteryLowLine });
  }

  items.sort((a, b) => Number(!!b.unread) - Number(!!a.unread));   // ulæste øverst, ellers samme rækkefølge

  const onAction = (id: string, act: string) => {
    if (act === "dismiss") hass.callService("persistent_notification", "dismiss", { notification_id: id.slice(3) });
    else if (act === "updates") go("/config/updates");
    else if (act === "repairs") go("/config/repairs");
  };

  const shown = allBat ? bats : bats.slice(0, cfg.batteries_shown ?? 8);
  return (
    <I18nProvider locale="da-DK"><TemplateCopyProvider translate={translate}>
      <div className="dark bu-root flex flex-col gap-4 rounded-3xl p-4 text-text-primary sm:p-5">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h1 className="text-title-2-medium text-text-primary">{cfg.title}</h1>
            <p className="text-body-regular text-text-secondary">Seneste 24 timer · rør ved en graf for at se hver time</p>
          </div>
        </div>
        <StatCards variant="sparkline" stats={stats} className="bg-background-primary-default" />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <NotificationCenter notifications={items} onAction={onAction} title="Beskeder" emptyMessage="Alt er i orden." className="max-w-none" />
          <section className="flex flex-col overflow-hidden rounded-3xl border border-border-button-default bg-notification-center-background shadow-dropdown">
            <div className="flex items-start justify-between gap-4 p-4 pb-3">
              <div>
                <h2 className="text-title-3-medium text-text-primary">Batterier</h2>
                <p className="text-body-regular text-text-secondary">
                  {bats.filter((b) => b.v < low).length ? `${bats.filter((b) => b.v < low).length} under ${low} %` : "Alle er fine"} · {bats.length} enheder
                </p>
              </div>
              {bats.length > (cfg.batteries_shown ?? 8) && (
                <Button variant="ghost" size="small" onClick={() => setAllBat((v) => !v)}>{allBat ? "Vis færre" : `Vis alle (${bats.length})`}</Button>
              )}
            </div>
            <div className="p-1.5 pt-0">
              <div className="flex flex-col gap-4 rounded-2xl bg-background-primary-default p-4">
                {shown.map((b) => (
                  <Meter key={b.id} label={b.name} value={b.v} variant="dashes" tone={b.v < low ? "error" : b.v < 40 ? "warning" : "success"} />
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </TemplateCopyProvider></I18nProvider>
  );
}
