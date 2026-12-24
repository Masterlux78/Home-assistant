// Jellyfin til Home Assistant: aktive streams, fortsæt, nyt, hele filmsamlingen og afspilning på tv'et.
// Film og plakater kommer fra Home Assistants Jellyfin-integration. Streams, "Fortsæt", "Nyt" og beskrivelser kræver
// den lille udvidelse jellyfin_thumbs (websocket-kommandoer); uden den viser kortet kun samlingen.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, CirclePlay, Clapperboard, Dices, ExternalLink, EyeOff, Film, LibraryBig, Loader2, MonitorPlay, Pause, Play, Search, Sparkles, Square, Star, Tags, Tv, Users, X } from "lucide-react";
import { useLayer } from "./SkyCard";

type Hass = { states: Record<string, any>; callWS: (m: any) => Promise<any> };
type TvCfg = { id: string; name: string; power?: string };
export type JellyfinConfig = { tvs: TvCfg[]; server?: string; clients?: string };
export const JELLYFIN_DEFAULT: JellyfinConfig = { tvs: [] };

type Item = { id: string; type?: string; title: string; year?: number; series?: string; season?: number; episode?: number; runtime?: number; pos?: number; played?: boolean; rating?: number; genres?: string[]; added?: string; img?: string;
  overview?: string; official?: string; back?: string; people?: { name: string; role?: string; type: string }[] };
type Session = { id: string; device?: string; client?: string; user?: string; remote: boolean; now: Item | null; pos: number; paused: boolean; seek?: boolean; method?: string; w?: number; h?: number; vcodec?: string; acodec?: string; bitrate?: number; why?: string[]; container?: string };
type HomeData = { resume: Item[]; nextup: Item[]; counts: { MovieCount?: number; SeriesCount?: number } };

const OFF = ["unavailable", "unknown", "off", "standby"];
const err = (e: any) => String(e?.message || e || "Ukendt fejl");
const clock = (s: number) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? `${h}:${String(m).padStart(2, "0")}` : m) + ":" + String(s % 60).padStart(2, "0"); };
const dur = (s: number) => { const m = Math.max(1, Math.round(s / 60)), h = Math.floor(m / 60); return h ? `${h} t ${m % 60} min` : `${m} min`; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const line = (i: Item) => (i.series ? `S${i.season ?? "?"} A${i.episode ?? "?"} · ${i.title}` : [i.year, i.runtime ? dur(i.runtime) : ""].filter(Boolean).join(" · "));
const name = (i: Item) => i.series || i.title;
const METHOD: Record<string, string> = { DirectPlay: "Afspilles direkte", DirectStream: "Pakkes om", Transcode: "Omkodes" };

async function browse(h: Hass): Promise<Item[]> {   // uden udvidelsen: titler og plakater fra Home Assistants mediebrowser
  const ws = (id: string) => h.callWS({ type: "media_source/browse_media", media_content_id: id });
  const libs = (await ws("media-source://jellyfin")).children || [], all = await Promise.all(libs.filter((l: any) => l.can_expand).map((l: any) => ws(l.media_content_id)));
  return all.flatMap((r) => r.children || []).filter((c: any) => c.can_play).map((c: any) => ({ id: String(c.media_content_id).split("/").pop()!, type: "Movie", title: c.title, img: c.thumbnail }));
}

function Poster({ i, wide }: { i: Item; wide?: boolean }) {
  const [bad, setBad] = useState(false);
  return <span className="po">{i.img && !bad ? <img src={i.img} alt="" loading="lazy" draggable={false} onError={() => setBad(true)} /> : <Film />}{!wide && i.played && <i className="seen">Set</i>}{!wide && !!i.pos && !!i.runtime && <i className="pg"><u style={{ width: `${i.pos / i.runtime * 100}%` }} /></i>}</span>;
}
const Bar = ({ v }: { v: number }) => <div className="pb"><i style={{ width: `${Math.max(0, Math.min(100, v * 100))}%` }} /></div>;

type Pane = "new" | "search" | "all" | "genre" | "unseen";

export function JellyfinApp({ hass, config }: { hass: Hass; config: JellyfinConfig }) {
  const H = useRef(hass); H.current = hass;
  const root = useRef<HTMLDivElement>(null), layer = useLayer(root);
  const [ext, setExt] = useState<boolean | null>(null), [ses, setSes] = useState<{ t: number; l: Session[] }>({ t: 0, l: [] }), [home, setHome] = useState<HomeData | null>(null);
  const [films, setFilms] = useState<Item[] | null>(null), [bad, setBad] = useState(""), [down, setDown] = useState(false);
  const [pane, setPane] = useState<Pane | null>(null), [q, setQ] = useState(""), [genre, setGenre] = useState(""), [lim, setLim] = useState(24);
  const [open, setOpen] = useState<Item | null>(null), [note, setNote] = useState(""), nt = useRef(0), rail = useRef<HTMLDivElement>(null), run = useRef(0);
  const say = useCallback((t: string, keep = false) => { setNote(t); clearTimeout(nt.current); if (t && !keep) nt.current = window.setTimeout(() => setNote(""), 6000); }, []);
  const jf = useCallback((t: string, d: any = {}) => H.current.callWS({ type: "jellyfin_thumbs/" + t, ...d }), []);

  const loadSes = useCallback(async () => { try { const l = await jf("sessions"); setSes({ t: Date.now(), l }); setExt(true); setDown(false); return true; } catch (e: any) { if (e?.code === "unknown_command") { setExt(false); return false; } setExt(true); setDown(true); return true; } }, [jf]);
  const loadHome = useCallback(() => jf("home").then(setHome, () => { /* prøves igen om et minut */ }), [jf]);
  const loadFilms = useCallback(async () => { setBad(""); try { const has = await loadSes(); setFilms(has ? await jf("library") : await browse(H.current)); if (has) loadHome(); } catch (e) { setBad(err(e)); } }, [jf, loadSes, loadHome]);
  useEffect(() => { loadFilms(); }, [loadFilms]);
  useEffect(() => { if (!ext) return; const a = setInterval(() => !document.hidden && loadSes(), 10e3), b = setInterval(() => !document.hidden && loadHome(), 60e3); return () => { clearInterval(a); clearInterval(b); }; }, [ext, loadSes, loadHome]);

  /* ---------- hvad spiller: Jellyfin-klienter og film, der er sendt til et tv fra Home Assistant ---------- */
  const act = ses.l.filter((s) => s.now);
  const tvPlay = config.tvs.map((t) => ({ t, s: hass.states[t.id] })).filter(({ s }) => s && ["playing", "paused", "buffering"].includes(s.state) && /\/videos\/|jellyfin/i.test(String(s.attributes.media_content_id || "")));
  const [, tick] = useState(0); const moving = act.some((s) => !s.paused) || tvPlay.some(({ s }) => s.state === "playing");
  useEffect(() => { if (!moving) return; const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, [moving]);
  const streams = act.length + tvPlay.length, clients = ext ? ses.l.length : hass.states[config.clients || ""]?.state;
  const ctl = (s: Session, command: string) => jf("control", { session_id: s.id, command }).then(() => setTimeout(loadSes, 900), (e: any) => say(`Det virkede ikke: ${err(e)}`));
  const mp = (service: string, id: string, data: any = {}) => H.current.callWS({ type: "call_service", domain: "media_player", service, service_data: { entity_id: id, ...data } });

  /* ---------- afspil ---------- */
  const playSession = async (s: Session, i: Item, position: number) => { try { await jf("play", { session_id: s.id, item_id: i.id, position }); say(`Starter ${i.title} på ${s.device}`); setOpen(null); setTimeout(loadSes, 2500); } catch (e) { say(`Kunne ikke starte: ${err(e)}`); } };
  const playTv = async (t: TvCfg, i: Item, position: number) => {
    const my = ++run.current, st = () => H.current.states[t.id], ready = () => !!st() && !["unavailable", "unknown"].includes(st().state) && !(t.power && st().state === "off"); setOpen(null);
    try {
      if (!ready() && t.power) { say(`Tænder ${t.name} …`, true); await mp("turn_on", t.power); for (let n = 0; n < 60 && !ready(); n++) { await wait(1000); if (run.current !== my) return; } }
      if (!ready()) return say(`${t.name} svarer ikke. Tænd det med fjernbetjeningen, og prøv igen.`);
      say(`Starter ${i.title} på ${t.name} …`, true);
      await mp("play_media", t.id, { media_content_id: `media-source://jellyfin/${i.id}`, media_content_type: "video" });
      if (position > 0) { for (let n = 0; n < 30 && st()?.state !== "playing"; n++) { await wait(1000); if (run.current !== my) return; } if (st()?.state === "playing") await mp("media_seek", t.id, { seek_position: position }); }
      say(`${i.title} er sendt til ${t.name}`);
    } catch (e) { say(`Kunne ikke starte på ${t.name}: ${err(e)}`); }
  };

  /* ---------- samlingen ---------- */
  const list = films || [], movies = list.filter((f) => f.type !== "Series").length, series = list.length - movies;
  const news = useMemo(() => [...list].filter((f) => f.added).sort((a, b) => (a.added! < b.added! ? 1 : -1)).slice(0, 24), [films]);
  const genres = useMemo(() => { const m = new Map<string, number>(); list.forEach((f) => f.genres?.forEach((g) => m.set(g, (m.get(g) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1]).map(([g]) => g).slice(0, 24); }, [films]);
  const p: Pane = pane || (ext ? "new" : "all"), g = genre || genres[0] || "", needle = q.trim().toLocaleLowerCase("da");
  const shown = p === "new" ? news : p === "search" ? (needle ? list.filter((f) => `${f.title} ${f.year || ""}`.toLocaleLowerCase("da").includes(needle)) : []) : p === "genre" ? list.filter((f) => f.genres?.includes(g)) : p === "unseen" ? list.filter((f) => !f.played && !f.pos) : list;
  const go = (x: Pane) => { setPane(x); setLim(24); };
  const lucky = () => { const pool = list.filter((f) => f.type !== "Series" && !f.played), l = pool.length ? pool : list; if (l.length) setOpen(l[Math.floor(Math.random() * l.length)]); };
  const TITLE: Record<Pane, [string, string]> = { new: ["Nyt på Jellyfin", "Senest tilføjet"], search: ["Søg", "Find en film i din samling"], all: [series ? "Film og serier" : "Alle film", `${list.length} titler fra A til Å`], genre: ["Genrer", `${shown.length} titler i ${g}`], unseen: ["Ikke set endnu", `${shown.length} titler venter`] };
  const menu: [Pane | "lucky", string, ReactNode][] = [...(ext ? [["new", "Nyt på Jellyfin", <Sparkles />]] as any : []), ["search", "Søg", <Search />], ["all", "Alle film", <LibraryBig />], ...(ext ? [["genre", "Genrer", <Tags />], ["unseen", "Ikke set", <EyeOff />]] as any : []), ["lucky", "Overrask mig", <Dices />]];
  const card = (i: Item) => <button key={i.id} className="mc" onClick={() => setOpen(i)}><Poster i={i} /><b>{i.title}</b><small>{line(i)}</small></button>;
  const cont = (title: string, l: Item[]) => <section className="box"><h2><CirclePlay />{title}</h2><div className="cw">{l.map((i) => <button key={i.id} onClick={() => setOpen(i)}><Poster i={i} wide /><span><b>{name(i)}</b><small>{line(i)}</small>{!!i.runtime && !!i.pos && <><em><span>{Math.round(i.pos / i.runtime * 100)} % set</span><span>{dur(i.runtime - i.pos)} tilbage</span></em><Bar v={i.pos / i.runtime} /></>}</span></button>)}</div></section>;

  return (
    <div className="jf" data-noglas="" ref={root}>
      <style>{CSS}</style>
      <header><span className="logo"><Clapperboard /></span><div className="ti"><h1>Jellyfin</h1><p>Se hvad der spiller, og find en film</p></div>
        <dl><div><CirclePlay className="g" /><span><dt>Server</dt><dd className={down || bad ? "bad" : "g"}>{down || bad ? "Svarer ikke" : films ? "Forbundet" : "Henter …"}</dd></span></div>
          <div><Users className="v" /><span><dt>Aktive klienter</dt><dd>{clients ?? "–"}</dd></span></div><div><MonitorPlay className="b" /><span><dt>Aktive streams</dt><dd>{streams}</dd></span></div>
          <div><Film className="v" /><span><dt>Bibliotek</dt><dd>{films ? `${movies} film${series ? ` · ${series} serier` : ""}` : "–"}</dd></span></div></dl></header>

      <section className="box"><h2><CirclePlay />Aktive streams ({streams})</h2>
        {!streams && <p className="none">Der spiller ikke noget lige nu. Vælg en film herunder for at starte den på tv'et.</p>}
        {act.map((s) => { const n = s.now!, pos = Math.min(n.runtime || 1e9, s.pos + (s.paused ? 0 : (Date.now() - ses.t) / 1000)), v = n.runtime ? pos / n.runtime : 0;
          return <article key={s.id}><Poster i={n} wide /><div><div className="sr"><b>{name(n)}</b><span className={`st ${s.paused ? "" : "on"}`}>{s.paused ? <Pause /> : <Play />}{s.paused ? "Pause" : "Spiller"}</span></div><small>{line(n)}</small>
            <p className="dev"><Tv />{s.device}<em>{[s.user, s.client].filter(Boolean).join(" · ")}</em></p><div className="sr"><span className="num">{clock(pos)}{n.runtime ? ` / ${clock(n.runtime)} (${Math.round(v * 100)} %)` : ""}</span>{s.method && <span className="tag">{METHOD[s.method] || s.method}</span>}</div><Bar v={v} />
            <div className="sr"><small>{[s.w && s.h ? `${s.w} × ${s.h}` : "", s.vcodec?.toUpperCase(), s.acodec?.toUpperCase(), s.bitrate ? `${(s.bitrate / 1e6).toLocaleString("da-DK", { maximumFractionDigits: 1 })} Mbit/s` : ""].filter(Boolean).join(" · ")}</small>
              {s.remote && <span className="bt"><button aria-label={s.paused ? "Fortsæt" : "Pause"} onClick={() => ctl(s, "PlayPause")}>{s.paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}</button><button aria-label="Stop" onClick={() => ctl(s, "Stop")}><Square fill="currentColor" /></button></span>}</div></div></article>; })}
        {tvPlay.map(({ t, s }) => { const A = s.attributes, on = s.state === "playing", pos = (A.media_position || 0) + (on && A.media_position_updated_at ? (Date.now() - +new Date(A.media_position_updated_at)) / 1000 : 0), d = A.media_duration || 0;
          const m = (x: string) => mp(x, t.id).catch((e) => say(`Det virkede ikke: ${err(e)}`));
          return <article key={t.id}><Poster i={{ id: t.id, title: "", img: A.entity_picture }} wide /><div><div className="sr"><b>{A.media_title || "Film"}</b><span className={`st ${on ? "on" : ""}`}>{on ? <Play /> : <Pause />}{on ? "Spiller" : "Pause"}</span></div><p className="dev"><Tv />{t.name}<em>Startet fra Home Assistant</em></p>
            <span className="num">{clock(pos)}{d ? ` / ${clock(d)}` : ""}</span><Bar v={d ? pos / d : 0} /><span className="bt"><button aria-label={on ? "Pause" : "Fortsæt"} onClick={() => m("media_play_pause")}>{on ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}</button><button aria-label="Stop" onClick={() => m("media_stop")}><Square fill="currentColor" /></button></span></div></article>; })}
      </section>

      {!!home?.resume.length && cont("Fortsæt", home.resume)}
      {!!home?.nextup.length && cont("Næste afsnit", home.nextup)}

      <section className="box br"><nav><small className="ey">Samlingen</small><h2>{series ? "Film og serier" : "Film"}</h2><div className="mn">{menu.map(([k, n, i]) => <button key={k} className={k === p ? "on" : ""} aria-pressed={k === "lucky" ? undefined : k === p} onClick={() => (k === "lucky" ? lucky() : go(k))}>{i}{n}</button>)}</div></nav>
        <div className="pane"><div className="sr"><div><h2>{TITLE[p][0]}</h2><p>{TITLE[p][1]}</p></div>{p === "new" && news.length > 3 && <span className="ar"><button aria-label="Forrige" onClick={() => rail.current?.scrollBy({ left: -rail.current.clientWidth * .85, behavior: "smooth" })}><ChevronLeft /></button><button aria-label="Næste" onClick={() => rail.current?.scrollBy({ left: rail.current.clientWidth * .85, behavior: "smooth" })}><ChevronRight /></button></span>}</div>
          {p === "search" && <label className="q"><Search /><input type="search" autoFocus value={q} placeholder="Titel eller årstal" aria-label="Søg i film" onChange={(e) => { setQ(e.target.value); setLim(24); }} /></label>}
          {p === "genre" && <div className="gn">{genres.map((x) => <button key={x} className={x === g ? "on" : ""} aria-pressed={x === g} onClick={() => { setGenre(x); setLim(24); }}>{x}</button>)}</div>}
          {bad ? <div className="none">Kunne ikke hente film: {bad} <button className="pill" onClick={loadFilms}>Prøv igen</button></div> : !films ? <Loader2 className="spin" /> : p === "search" && needle && !shown.length ? <p className="none">Ingen film matcher “{q}”.</p>
            : p === "new" ? <div className="rail" ref={rail}>{shown.map(card)}</div> : <><div className="gr">{shown.slice(0, lim).map(card)}</div>{shown.length > lim && <button className="pill" onClick={() => setLim(lim + 48)}>Vis flere ({shown.length - lim} tilbage)</button>}</>}
        </div></section>

      {layer && createPortal(<><style>{CSS}</style><AnimatePresence>{open && <Detail key={open.id} base={open} ext={!!ext} jf={jf} tvs={config.tvs} hass={hass} sessions={ses.l.filter((s) => s.remote)} server={config.server} onClose={() => setOpen(null)} onOpen={setOpen} playTv={playTv} playSession={playSession} />}
        {note && <motion.div key="note" className="jf toast" role="status" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{note}</motion.div>}</AnimatePresence></>, layer as unknown as Element)}
    </div>
  );
}

function Detail({ base, ext, jf, tvs, hass, sessions, server, onClose, onOpen, playTv, playSession }: { base: Item; ext: boolean; jf: (t: string, d?: any) => Promise<any>; tvs: TvCfg[]; hass: Hass; sessions: Session[]; server?: string; onClose: () => void; onOpen: (i: Item) => void; playTv: (t: TvCfg, i: Item, p: number) => void; playSession: (s: Session, i: Item, p: number) => void }) {
  const [full, setFull] = useState<Item | null>(null), [eps, setEps] = useState<Item[] | null>(null), [start, setStart] = useState(false), i = { ...base, ...(full || {}) }, isSeries = i.type === "Series";
  useEffect(() => { let on = true; if (ext) { jf("item", { item_id: base.id }).then((x) => on && setFull(x), () => { /* plakat og titel vises stadig */ }); if (base.type === "Series") jf("episodes", { item_id: base.id }).then((x) => on && setEps(x), () => on && setEps([])); } return () => { on = false; }; }, [base.id]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const pos = !start && i.pos ? i.pos : 0, cast = i.people?.filter((x) => x.type === "Actor").map((x) => x.name).slice(0, 5).join(", "), dir = i.people?.filter((x) => x.type === "Director").map((x) => x.name).join(", ");
  return <motion.div className="jf shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
    <motion.div className="dlg" role="dialog" aria-label={i.title} initial={{ y: 50 }} animate={{ y: 0 }} exit={{ y: 50 }} transition={{ type: "spring", damping: 30, stiffness: 320 }} onClick={(e) => e.stopPropagation()}>
      <div className="xw"><button className="x" aria-label="Luk" onClick={onClose}><X /></button></div>
      {i.back && <div className="bk"><img src={i.back} alt="" /></div>}
      <div className={`dt ${i.back ? "up" : ""}`}><Poster i={i} wide /><div><h2>{name(i)}</h2><p>{line(i)}{i.official ? ` · ${i.official}` : ""}</p>{!!i.rating && <p className="ra"><Star fill="currentColor" />{i.rating.toLocaleString("da-DK", { maximumFractionDigits: 1 })}</p>}<p>{i.genres?.join(", ")}</p></div></div>
      {i.overview && <p className="ov">{i.overview}</p>}{(dir || cast) && <p className="pe">{dir && <>Instruktør: {dir}<br /></>}{cast && <>Med: {cast}</>}</p>}
      {isSeries ? <div className="ep">{!eps ? <Loader2 className="spin" /> : eps.map((e) => <button key={e.id} onClick={() => onOpen(e)}><b>S{e.season} A{e.episode} · {e.title}</b><small>{e.played ? "Set" : e.pos ? `${dur((e.runtime || 0) - e.pos)} tilbage` : e.runtime ? dur(e.runtime) : ""}</small></button>)}</div> : <>
        {!!i.pos && <div className="gn"><button className={start ? "" : "on"} aria-pressed={!start} onClick={() => setStart(false)}>Fortsæt fra {clock(i.pos)}</button><button className={start ? "on" : ""} aria-pressed={start} onClick={() => setStart(true)}>Fra starten</button></div>}
        <small className="ey">Afspil på</small>
        <div className="tv">{sessions.map((s) => <button key={s.id} onClick={() => playSession(s, i, pos)}><Play fill="currentColor" /><span><b>{s.device}</b><small>{s.client} er åben</small></span></button>)}
          {tvs.filter((t) => hass.states[t.id]).map((t) => { const off = OFF.includes(hass.states[t.id].state); return <button key={t.id} onClick={() => playTv(t, i, pos)}><Tv /><span><b>{t.name}</b><small>{off ? "Slukket, prøver at tænde det" : "Tændt"}</small></span></button>; })}
          {server && <a href={`${server}/web/#/details?id=${i.id}`} target="_blank" rel="noreferrer"><ExternalLink /><span><b>Denne enhed</b><small>Åbner Jellyfin i browseren</small></span></a>}</div></>}
    </motion.div></motion.div>;
}

const CSS = `
.jf{--v:#a05cf5;--c:#22b8e6;--mu:#a9b0cc;--ln:rgba(150,160,230,.2);container-type:inline-size;color:#fff;font:14px/1.4 -apple-system,"SF Pro Display","Segoe UI",system-ui,sans-serif;text-align:left}.jf *{box-sizing:border-box}
.jf button,.jf a{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:inherit;text-decoration:none}.jf button:focus-visible,.jf a:focus-visible,.jf input:focus-visible{outline:2px solid #fff;outline-offset:2px}.jf svg{width:20px;height:20px;flex:none}
.jf h1,.jf h2,.jf p,.jf dl,.jf dd{margin:0}.jf h1{font-size:30px;font-weight:800;line-height:1.1;letter-spacing:-.02em}.jf h2{font-size:20px;font-weight:700;line-height:1.25}.jf small,.jf p{color:var(--mu)}.jf small{font-size:12.5px;display:block}.jf b{display:block;font-weight:700}
.jf:not(.shade):not(.toast){padding:20px;border-radius:22px;background:radial-gradient(70% 420px at 8% 0,#3c1a76,transparent),radial-gradient(60% 460px at 100% 12%,#0b3a63,transparent),#090b1d}
.jf header{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:18px}.logo{display:flex;align-items:center;justify-content:center;width:52px;height:52px;border-radius:15px;background:linear-gradient(135deg,var(--v),var(--c))}.jf .logo svg{width:28px;height:28px}.ti{margin-right:auto}
.jf dl{display:grid;grid-template-columns:repeat(4,auto);gap:10px}.jf dl>div{display:flex;align-items:center;gap:11px;padding:11px 16px 11px 13px;border:1px solid var(--ln);border-radius:13px;background:rgba(20,24,58,.6)}.jf dt{font-size:12px;color:var(--mu)}.jf dd{font-size:15px;font-weight:700;white-space:nowrap}.jf .g{color:#3ddc97}.jf .v{color:#b98cff}.jf .b{color:#4cc9f0}.jf .bad{color:#ff8a80}
.box{padding:18px;border:1px solid var(--ln);border-radius:18px;background:rgba(13,17,44,.62);margin-top:16px}.box>h2{display:flex;align-items:center;gap:10px;margin-bottom:14px}.box>h2 svg{color:#b98cff}.none{padding:2px 0 4px}
.po{position:relative;display:flex;align-items:center;justify-content:center;aspect-ratio:2/3;overflow:hidden;border-radius:10px;background:#1b2047;color:#5b638f;flex:none}.po img{width:100%;height:100%;object-fit:cover;display:block}.seen{position:absolute;top:7px;right:7px;padding:2px 8px;border-radius:99px;background:rgba(0,0,0,.72);font-size:11px;font-style:normal;font-weight:700;color:#7ff0bd}.pg{position:absolute;inset:auto 0 0;height:5px;background:rgba(0,0,0,.6)}.pg u{display:block;height:100%;background:var(--v)}
article{display:flex;gap:16px;padding:14px;border:1px solid rgba(160,92,245,.65);border-radius:14px;background:rgba(40,22,86,.34)}article+article{margin-top:10px}article>.po{width:96px;align-self:flex-start}article>div{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}article b{font-size:17px}
.sr{display:flex;align-items:center;justify-content:space-between;gap:12px;min-width:0}.st{display:flex;align-items:center;gap:5px;color:#ffc65c;font-size:13px;font-weight:600}.st.on{color:#3ddc97}.jf .st svg{width:15px;height:15px}.dev{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;color:#fff!important;font-weight:600}.jf .dev svg{width:16px;height:16px;color:#4cc9f0}.dev em{font-style:normal;font-weight:400;color:var(--mu)}.num{font-variant-numeric:tabular-nums;font-size:13px}.tag{padding:3px 10px;border-radius:99px;border:1px solid #2c9b6b;background:rgba(40,150,100,.25);color:#8ff0c0;font-size:12px;font-weight:600;white-space:nowrap}
.pb{height:5px;border-radius:9px;background:rgba(255,255,255,.16);overflow:hidden}.pb i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,var(--v),var(--c))}.bt,.ar{display:flex;gap:8px}.jf .bt button,.jf .ar button{display:flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:50%;border:1px solid var(--ln);background:rgba(255,255,255,.1)}.jf .bt svg{width:16px;height:16px}
.cw{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px}.jf .cw button{display:flex;gap:12px;padding:10px;min-width:0;border:1px solid var(--ln);border-radius:13px;background:rgba(24,30,70,.55)}.cw .po{width:62px}.cw button>span:last-child{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:4px}.cw b,.cw small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cw em{display:flex;justify-content:space-between;font-style:normal;font-size:12px;margin-top:4px}
.br{display:grid;grid-template-columns:300px minmax(0,1fr);gap:18px}.ey{color:#7fdcf5!important;font-weight:700}.mn{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:14px}.jf .mn button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:76px;padding:8px;border:1px solid var(--ln);border-radius:13px;background:rgba(24,30,70,.6);font-weight:600;font-size:13px;text-align:center}.jf .mn button.on{border-color:#39b9e8;background:linear-gradient(120deg,#0d7fa8,#5a2fb8)}
.pane{min-width:0;padding:18px;border:1px solid rgba(80,180,220,.35);border-radius:16px;background:rgba(8,30,56,.45)}.pane>.sr{margin-bottom:14px}.rail{display:flex;gap:14px;overflow-x:auto;scrollbar-width:none;margin:0 -18px;padding:0 18px}.rail::-webkit-scrollbar{display:none}.rail .mc{width:150px;flex:none}.gr{display:grid;grid-template-columns:repeat(auto-fill,minmax(126px,1fr));gap:18px 14px}.jf .mc{display:flex;flex-direction:column;justify-content:flex-start;min-width:0}.mc .po{width:100%;margin-bottom:8px}.mc b{overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.25}.mc small{margin-top:3px}
.jf .pill{display:inline-flex;align-items:center;min-height:40px;margin-top:16px;padding:0 18px;border:1px solid var(--ln);border-radius:99px;background:rgba(255,255,255,.1);font-weight:600}.q{display:flex;align-items:center;gap:10px;height:46px;padding:0 15px;margin-bottom:16px;border:1px solid var(--ln);border-radius:13px;background:rgba(4,8,28,.7)}.jf .q input{flex:1;min-width:0;border:0;outline:0;background:none;color:#fff;font:16px inherit;font-family:inherit}.q input::placeholder{color:#98a0c0}
.gn{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}.jf .gn button{min-height:36px;padding:0 14px;border:1px solid var(--ln);border-radius:99px;background:rgba(255,255,255,.07);font-size:13px;font-weight:600}.jf .gn button.on{background:#6b3bd0;border-color:#a77bff}.spin{animation:jspin 1s linear infinite}@keyframes jspin{to{transform:rotate(360deg)}}
.shade{position:fixed;inset:0;z-index:10002;display:flex;align-items:flex-end;justify-content:center;background:rgba(2,3,14,.72)}.dlg{position:relative;width:min(100%,680px);max-height:90dvh;overflow-y:auto;overscroll-behavior:contain;padding:22px 22px calc(24px + env(safe-area-inset-bottom));border:1px solid var(--ln);border-radius:24px 24px 0 0;background:linear-gradient(#1b1248,#0a0d24 420px)}.xw{position:sticky;top:0;z-index:2;height:0;display:flex;justify-content:flex-end}.jf .x{display:flex;align-items:center;justify-content:center;width:42px;height:42px;margin:-8px -8px 0 0;border-radius:50%;background:rgba(0,0,0,.65)}
.bk{height:230px;margin:-22px -22px 0;overflow:hidden}.bk img{width:100%;height:100%;object-fit:cover;object-position:50% 25%;display:block;-webkit-mask:linear-gradient(#000 45%,transparent);mask:linear-gradient(#000 45%,transparent)}.dt{display:flex;gap:18px;align-items:flex-end;padding-right:36px}.dt.up{margin-top:-70px;position:relative;padding-right:0}.dt .po{width:118px;box-shadow:0 12px 34px rgba(0,0,0,.5)}.dt>div{min-width:0}.dt h2{font-size:25px;font-weight:800;overflow-wrap:anywhere;margin-bottom:4px}.ra{display:flex;align-items:center;gap:6px;color:#ffc65c!important;font-weight:700}.jf .ra svg{width:15px;height:15px}.jf .ov{margin-top:16px;color:#dfe3f5;font-size:15px;line-height:1.55}.pe{margin:12px 0 0!important}.dlg>.gn{margin:18px 0 0}.dlg>.ey{margin-top:18px}
.tv{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:9px}.tv>*,.jf .tv>button,.jf .tv>a{display:flex;align-items:center;gap:13px;padding:12px 14px;border:1px solid var(--ln);border-radius:13px;background:rgba(255,255,255,.07)}.jf .tv>:first-child{background:linear-gradient(120deg,#6b3bd0,#1184ad);border-color:transparent}.jf .tv>:first-child small{color:#e8ebff}.tv span{min-width:0}.ep{margin-top:16px}.jf .ep button{display:block;width:100%;padding:11px 4px;border-top:1px solid var(--ln)}
.jf.toast{position:fixed;left:16px;right:16px;bottom:calc(24px + env(safe-area-inset-bottom));z-index:10003;width:fit-content;max-width:calc(100% - 32px);margin:auto;padding:13px 18px;border-radius:13px;background:#fff;color:#14102e;font-weight:600;box-shadow:0 14px 40px rgba(0,0,0,.5);container-type:normal}
@container (max-width:1060px){.jf dl{width:100%;grid-template-columns:repeat(4,1fr)}}@container (max-width:860px){.br{grid-template-columns:1fr}.mn{grid-template-columns:repeat(3,1fr)}}@container (max-width:600px){.jf dl{grid-template-columns:1fr 1fr}.box{padding:14px}.pane{padding:14px;margin:0 -2px}.rail{margin:0 -14px;padding:0 14px}.rail .mc{width:128px}.gr{grid-template-columns:repeat(3,1fr);gap:16px 10px}.mc b{font-size:13px}article{gap:12px;padding:12px}article>.po{width:72px}.bk{height:180px}}
@media(max-width:600px){.jf:not(.shade):not(.toast){padding:14px 12px}}@media(min-width:760px){.shade{align-items:center}.dlg{border-radius:24px}}
`;
