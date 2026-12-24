// Spotify-app til Home Assistant: hjem, søg, bibliotek, playliste/album/kunstner, afspiller og valg af højttaler.
// Alt går gennem Music Assistant (med Spotify som musiktjeneste), så der spilles direkte på husets højttalere.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, ChevronLeft, House, Library, ListPlus, Loader2, Music, Pause, Play, Repeat, Repeat1, Search, Shuffle, SkipBack, SkipForward, Smartphone, Speaker, Volume2, X } from "lucide-react";

type Hass = { states: Record<string, any>; callWS: (m: any) => Promise<any> };
type Player = { id: string; name: string };
export type SpotifyConfig = { players: Player[]; entry_id?: string; height?: string };
export const SPOTIFY_DEFAULT: SpotifyConfig = { players: [] };

type Kind = "playlist" | "album" | "artist" | "track";
type Item = { kind: Kind; uri: string; name: string; sub?: string; img?: string };
const KIND: Record<Kind, string> = { playlist: "Playliste", album: "Album", artist: "Kunstner", track: "Sang" };
const PLURAL: Record<Kind, string> = { playlist: "Playlister", album: "Album", artist: "Kunstnere", track: "Sange" };
const GROUPING = 524288;

const pic = (u?: string | null) => (u && !u.startsWith("http://") ? u : undefined);   // lokale http-billeder blokeres på https
const fromMA = (x: any): Item => ({ kind: x.media_type, uri: x.uri, name: x.name + (x.version ? ` (${x.version})` : ""), sub: (x.artists || []).map((a: any) => a.name).join(", ") || undefined, img: pic(x.image || x.album?.image) });
const fromBrowse = (x: any): Item => {   // "Kunstner - Titel"
  const i = String(x.title).indexOf(" - "), k = x.media_class as Kind;
  return { kind: k, uri: x.media_content_id, name: i > 0 ? x.title.slice(i + 3) : x.title, sub: i > 0 ? x.title.slice(0, i) : undefined, img: pic(x.thumbnail) };
};
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const msg = (e: any) => String(e?.message || e || "Ukendt fejl");
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ok */ } } };

const cache = new Map<string, { t: number; v: Promise<any> }>();
function cached<T>(key: string, ms: number, f: () => Promise<T>): Promise<T> {
  const c = cache.get(key); if (c && Date.now() - c.t < ms) return c.v;
  const v = f(); cache.set(key, { t: Date.now(), v }); v.catch(() => cache.delete(key)); return v;
}
let entry: string | undefined;
async function ma(h: Hass, service: string, data: any) {
  if (!entry) entry = (await h.callWS({ type: "config_entries/get", domain: "music_assistant" }))[0]?.entry_id;
  if (!entry) throw new Error("Music Assistant er ikke sat op");
  return (await h.callWS({ type: "call_service", domain: "music_assistant", service, service_data: { config_entry_id: entry, ...data }, return_response: true })).response;
}
const lib = (h: Hass, kind: Kind, order: string, limit: number) => cached(`l:${kind}:${order}:${limit}`, 5 * 60e3, async () => ((await ma(h, "get_library", { media_type: kind, order_by: order, limit })).items as any[]).map(fromMA));

/** Henter data og holder styr på indlæsning og fejl; et gammelt svar kan aldrig overskrive et nyt. */
function useLoad<T>(f: () => Promise<T>, deps: any[]) {
  const [s, set] = useState<{ v?: T; e?: string }>({}); const [n, again] = useState(0);
  useEffect(() => { let on = true; set({}); f().then((v) => on && set({ v }), (e) => on && set({ e: msg(e) })); return () => { on = false; }; }, [...deps, n]);
  return { ...s, retry: () => again((x) => x + 1) };
}

function Art({ src, kind, className = "" }: { src?: string; kind?: Kind; className?: string }) {
  const [bad, setBad] = useState(false); useEffect(() => setBad(false), [src]);
  return <span className={`art ${kind === "artist" ? "round" : ""} ${className}`}>{src && !bad ? <img src={src} alt="" loading="lazy" draggable={false} onError={() => setBad(true)} /> : <Music />}</span>;
}
const State = ({ e, retry }: { e?: string; retry?: () => void }) => <div className="state">{e ? <><p>Kunne ikke hente musikken: {e}</p><button className="pill" onClick={retry}>Prøv igen</button></> : <Loader2 className="spin" />}</div>;

function Slider({ value, max, onCommit, label }: { value: number; max: number; onCommit: (v: number) => void; label: string }) {
  const [d, setD] = useState<number | null>(null), v = d ?? value, cur = useRef<number | null>(null);
  const done = () => { if (cur.current !== null) { onCommit(cur.current); cur.current = null; setTimeout(() => setD(null), 1200); } };
  return <input type="range" className="rng" aria-label={label} min={0} max={max || 1} step={max > 1 ? 1 : 0.01} value={Math.min(v, max || 1)} disabled={!max} style={{ "--p": `${max ? Math.min(100, v / max * 100) : 0}%` } as CSSProperties}
    onChange={(e) => { cur.current = +e.target.value; setD(+e.target.value); }} onPointerUp={done} onKeyUp={done} onBlur={done} />;
}

type View = { t: "home" } | { t: "search" } | { t: "library" } | { t: "item"; item: Item };

export function SpotifyApp({ hass, config }: { hass: Hass; config: SpotifyConfig }) {
  const H = useRef(hass); H.current = hass;
  const players = config.players.filter((p) => hass.states[p.id]);
  const usable = (id: string) => !["unavailable", "unknown"].includes(hass.states[id]?.state || "unavailable");
  const [tgt, setTgt] = useState<string>(() => players.find((p) => hass.states[p.id].state === "playing")?.id || players.find((p) => p.id === store.get("hjem-spotify-hoejttaler"))?.id || players[0]?.id || "");
  const [stack, setStack] = useState<View[]>([{ t: "home" }]);
  const [full, setFull] = useState(false), [spk, setSpk] = useState(false), [toast, setToast] = useState(""), [busy, setBusy] = useState("");
  const [q, setQ] = useState(""), [libKind, setLibKind] = useState<Kind>("playlist");
  const view = stack[stack.length - 1], main = useRef<HTMLDivElement>(null), tt = useRef(0);
  const say = useCallback((t: string) => { setToast(t); clearTimeout(tt.current); tt.current = window.setTimeout(() => setToast(""), 3500); }, []);
  useEffect(() => { main.current?.scrollTo(0, 0); }, [stack]);
  const pName = players.find((p) => p.id === tgt)?.name || "Vælg højttaler";

  const svc = (service: string, data: any = {}, id = tgt) => H.current.callWS({ type: "call_service", domain: "media_player", service, service_data: { entity_id: id, ...data } }).catch((e) => say(`Det virkede ikke: ${msg(e)}`));
  const play = async (it: Item, o: { from?: Item; shuffle?: boolean; add?: boolean } = {}) => {
    if (!tgt) return setSpk(true);
    if (!usable(tgt)) { say(`${pName} er slukket eller ikke på nettet. Vælg en anden højttaler.`); return setSpk(true); }
    const box = o.from && o.from.kind !== "artist" ? o.from : undefined;
    setBusy(it.uri);
    try {
      await H.current.callWS({ type: "call_service", domain: "music_assistant", service: "play_media", service_data: { entity_id: tgt, media_id: (box && !o.add ? box : it).uri, media_type: (box && !o.add ? box : it).kind,
        enqueue: o.add ? "add" : "replace", ...(box && !o.add ? { start_item: it.uri } : {}), ...(o.shuffle !== undefined ? { shuffle: o.shuffle } : {}) } });
      say(o.add ? `Lagt i kø: ${it.name}` : `Spiller på ${pName}`);
    } catch (e) { say(`Kunne ikke afspille: ${msg(e)}`); }
    setBusy("");
  };
  const open = (item: Item) => (item.kind === "track" ? play(item) : setStack((s) => [...s, { t: "item", item }]));
  const go = (t: "home" | "search" | "library") => { setStack([{ t }]); setFull(false); };

  /* ---------- hvad spiller ---------- */
  const s = hass.states[tgt], A = s?.attributes || {}, playing = s?.state === "playing", has = !!A.media_title && ["playing", "paused", "buffering"].includes(s?.state);
  const [, tick] = useState(0); useEffect(() => { if (!playing) return; const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, [playing]);
  const dur = A.media_duration || 0, pos = Math.min(dur || 1e9, (A.media_position || 0) + (playing && A.media_position_updated_at ? (Date.now() - +new Date(A.media_position_updated_at)) / 1000 : 0));
  const vol = A.volume_level ?? 0, group: string[] = A.group_members || [];
  const art = A.entity_picture as string | undefined;
  const btn = (label: string, icon: ReactNode, f: () => void, on = false, cls = "") => <button className={`ib ${on ? "on" : ""} ${cls}`} aria-label={label} title={label} aria-pressed={on || undefined} onClick={(e) => { e.stopPropagation(); f(); }}>{icon}</button>;
  const toggle = () => (has ? svc("media_play_pause") : say("Vælg noget musik først."));
  const controls = <div className="ctl">
    {btn("Bland", <Shuffle />, () => svc("shuffle_set", { shuffle: !A.shuffle }), !!A.shuffle)}{btn("Forrige", <SkipBack fill="currentColor" />, () => svc("media_previous_track"))}
    {btn(playing ? "Pause" : "Afspil", playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />, toggle, false, "pp")}{btn("Næste", <SkipForward fill="currentColor" />, () => svc("media_next_track"))}
    {btn("Gentag", A.repeat === "one" ? <Repeat1 /> : <Repeat />, () => svc("repeat_set", { repeat: A.repeat === "off" || !A.repeat ? "all" : A.repeat === "all" ? "one" : "off" }), !!A.repeat && A.repeat !== "off")}</div>;
  const seek = <div className="seek"><span>{time(has ? pos : 0)}</span><Slider label="Spol" value={has ? pos : 0} max={has ? dur : 0} onCommit={(v) => svc("media_seek", { seek_position: v })} /><span>{time(has ? dur : 0)}</span></div>;
  const volume = <div className="vol"><Volume2 /><Slider label="Lydstyrke" value={vol} max={1} onCommit={(v) => svc("volume_set", { volume_level: v })} /><span>{Math.round(vol * 100)}</span></div>;

  const common = { hass: H, open, play, busy, now: has ? String(A.media_title) : "" };
  return (
    <div className="sp" data-noglas="" style={{ "--h": config.height || "calc(100dvh - 190px)" } as CSSProperties}>
      <style>{CSS}</style>
      <nav className="side">
        <div className="brand"><Music /> Spotify</div>
        {([["home", "Hjem", <House />], ["search", "Søg", <Search />], ["library", "Dit bibliotek", <Library />]] as const).map(([t, n, i]) => <button key={t} className={`nav ${stack[0].t === t ? "on" : ""}`} aria-current={stack[0].t === t || undefined} onClick={() => go(t)}>{i}<span>{n}</span></button>)}
        <SideLists {...common} />
      </nav>
      <div className="main" ref={main}>
        {stack.length > 1 && <button className="back" onClick={() => setStack((x) => x.slice(0, -1))}><ChevronLeft /> Tilbage</button>}
        {view.t === "home" ? <Home {...common} /> : view.t === "search" ? <Find {...common} q={q} setQ={setQ} /> : view.t === "library" ? <Lib {...common} kind={libKind} setKind={setLibKind} /> : <Detail key={view.item.uri} {...common} item={view.item} browse={players[0]?.id} />}
      </div>
      <div className="bar">
        <button className="now" onClick={() => setFull(true)} aria-label="Åbn afspilleren"><Art src={has ? art : undefined} /><span className="tx"><b>{has ? A.media_title : "Intet spiller"}</b><small>{has ? A.media_artist || "" : `Klar på ${pName}`}</small></span></button>
        <div className="mid">{controls}{seek}</div>
        <div className="end"><button className="pill spk" onClick={() => setSpk(true)}><Speaker /><span>{pName}{group.length > 1 ? ` +${group.length - 1}` : ""}</span></button>{volume}</div>
        <div className="mini">{btn("Vælg højttaler", <Speaker />, () => setSpk(true))}{btn(playing ? "Pause" : "Afspil", playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />, toggle)}</div>
        <i className="line" style={{ width: `${has && dur ? pos / dur * 100 : 0}%` }} />
      </div>
      <div className="tabs">{([["home", "Hjem", <House />], ["search", "Søg", <Search />], ["library", "Bibliotek", <Library />]] as const).map(([t, n, i]) => <button key={t} className={stack[0].t === t ? "on" : ""} aria-current={stack[0].t === t || undefined} onClick={() => go(t)}>{i}{n}</button>)}</div>

      <AnimatePresence>
        {full && <motion.div key="full" className="full" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 32, stiffness: 320 }}>
          <div className="fh">{btn("Luk afspilleren", <ChevronDown />, () => setFull(false))}<small>Spiller på {pName}</small><span style={{ width: 44 }} /></div>
          <div className="fa"><Art src={has ? art : undefined} /></div>
          <div className="fb"><b className="ft">{has ? A.media_title : "Intet spiller"}</b><p>{has ? [A.media_artist, A.media_album_name].filter(Boolean).join(" · ") : "Find noget musik under Hjem eller Søg"}</p>{seek}{controls}{volume}
            <button className="pill spk" onClick={() => setSpk(true)}><Speaker /><span>{pName}{group.length > 1 ? ` +${group.length - 1}` : ""}</span></button></div>
        </motion.div>}
        {spk && <motion.div key="spk" className="shade" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSpk(false)}>
          <motion.div className="sheet" role="dialog" aria-label="Vælg højttaler" initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }} onClick={(e) => e.stopPropagation()}>
            <div className="sh"><b>Hvor skal der spilles?</b>{btn("Luk", <X />, () => setSpk(false))}</div>
            {players.map((p) => { const st = hass.states[p.id], on = p.id === tgt, ok = usable(p.id), can = on ? false : !!((A.supported_features || 0) & GROUPING) && !!((st.attributes.supported_features || 0) & GROUPING), inG = group.includes(p.id);
              return <div key={p.id} className={`pr ${on ? "on" : ""}`}><button disabled={!ok} onClick={() => { setTgt(p.id); store.set("hjem-spotify-hoejttaler", p.id); setSpk(false); }}><Speaker /><span><b>{p.name}</b><small>{!ok ? "Ikke på nettet" : st.state === "playing" ? `Spiller ${st.attributes.media_title || ""}` : on ? "Valgt" : "Klar"}</small></span>{on && <Check />}</button>
                {can && ok && <button className={`pill ${inG ? "on" : ""}`} aria-pressed={inG} onClick={() => (inG ? svc("unjoin", {}, p.id) : svc("join", { group_members: [...new Set([...group.filter((g) => g !== tgt), p.id])] }))}>{inG ? "Spiller med" : "Spil også her"}</button>}</div>; })}
            <div className="pr"><a href="https://open.spotify.com/" target="_blank" rel="noreferrer"><Smartphone /><span><b>Telefonen</b><small>Åbner Spotify-appen</small></span></a></div>
          </motion.div></motion.div>}
        {toast && <motion.div key="toast" className="toast" role="status" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>{toast}</motion.div>}
      </AnimatePresence>
    </div>
  );
}

type P = { hass: { current: Hass }; open: (i: Item) => void; play: (i: Item, o?: any) => void; busy: string; now: string };

function Row({ title, load, k, ...p }: P & { title: string; k: string; load: () => Promise<Item[]> }) {
  const { v, e, retry } = useLoad(load, [k]);
  if (v && !v.length) return null;
  return <section><h2>{title}</h2>{v ? <div className="hs">{v.map((i) => <Tile key={i.uri} i={i} {...p} />)}</div> : <State e={e} retry={retry} />}</section>;
}
function Tile({ i, open, play, busy }: P & { i: Item }) {
  return <div className="tile"><button className="tb" onClick={() => open(i)}><Art src={i.img} kind={i.kind} /><b>{i.name}</b><small>{i.sub || KIND[i.kind]}</small></button>
    <button className="tp" aria-label={`Afspil ${i.name}`} onClick={() => play(i)}>{busy === i.uri ? <Loader2 className="spin" /> : <Play fill="currentColor" />}</button></div>;
}
function Track({ i, from, open: _o, play, busy, now }: P & { i: Item; from?: Item }) {
  const on = !!now && now === i.name;
  return <div className={`tr ${on ? "on" : ""}`}><button className="tb" onClick={() => play(i, { from })}><Art src={i.img} /><span className="tx"><b>{i.name}</b><small>{i.sub}</small></span>{busy === i.uri && <Loader2 className="spin" />}</button>
    <button className="ib" aria-label={`Læg ${i.name} i kø`} title="Læg i kø" onClick={() => play(i, { add: true })}><ListPlus /></button></div>;
}
function Home(p: P) {
  const h = new Date().getHours(), hi = h < 5 ? "Godnat" : h < 10 ? "Godmorgen" : h < 18 ? "Goddag" : "Godaften";
  const quick = useLoad(async () => { const [a, b] = await Promise.all([lib(p.hass.current, "playlist", "last_played_desc", 25), lib(p.hass.current, "album", "last_played_desc", 25)]); return [...a.slice(0, 5), ...b.slice(0, 3)]; }, []);
  return <><h1>{hi}</h1>
    {quick.v ? <div className="quick">{quick.v.map((i) => <button key={i.uri} onClick={() => p.open(i)}><Art src={i.img} /><b>{i.name}</b></button>)}</div> : <State e={quick.e} retry={quick.retry} />}
    <Row {...p} title="Dine playlister" k="p" load={() => lib(p.hass.current, "playlist", "name", 500)} />
    <Row {...p} title="Nyt i dit bibliotek" k="a" load={() => lib(p.hass.current, "album", "timestamp_added_desc", 25)} />
    <Row {...p} title="Noget tilfældigt" k="r" load={() => lib(p.hass.current, "album", "random", 20)} /></>;
}
function SideLists(p: P) {
  const { v } = useLoad(() => lib(p.hass.current, "playlist", "name", 500), []);
  return <div className="sl">{v?.map((i) => <button key={i.uri} onClick={() => p.open(i)}>{i.name}</button>)}</div>;
}
function Find({ q, setQ, ...p }: P & { q: string; setQ: (s: string) => void }) {
  const [d, setD] = useState(q.trim()); useEffect(() => { const t = setTimeout(() => setD(q.trim()), 400); return () => clearTimeout(t); }, [q]);
  const { v, e, retry } = useLoad(async () => { if (d.length < 2) return null; return cached("s:" + d.toLowerCase(), 5 * 60e3, async () => { const r = await ma(p.hass.current, "search", { name: d, media_type: ["track", "album", "artist", "playlist"], limit: 12 });
    return { track: (r.tracks || []).map(fromMA), album: (r.albums || []).map(fromMA), artist: (r.artists || []).map(fromMA), playlist: (r.playlists || []).map(fromMA) } as Record<Kind, Item[]>; }); }, [d]);
  return <><h1>Søg</h1><label className="find"><Search /><input type="search" value={q} onChange={(x) => setQ(x.target.value)} placeholder="Sange, kunstnere eller playlister" aria-label="Søg i Spotify" enterKeyHint="search" /></label>
    {d.length < 2 ? <div className="state"><p>Skriv mindst to bogstaver.</p></div> : !v ? <State e={e} retry={retry} /> : !Object.values(v).some((x) => x.length) ? <div className="state"><p>Fandt ikke noget med “{d}”.</p></div> : <>
      {!!v.track.length && <section><h2>Sange</h2>{v.track.slice(0, 8).map((i) => <Track key={i.uri} i={i} {...p} />)}</section>}
      {(["artist", "album", "playlist"] as Kind[]).map((k) => !!v[k].length && <section key={k}><h2>{PLURAL[k]}</h2><div className="hs">{v[k].map((i) => <Tile key={i.uri} i={i} {...p} />)}</div></section>)}</>}</>;
}
function Lib({ kind, setKind, ...p }: P & { kind: Kind; setKind: (k: Kind) => void }) {
  const { v, e, retry } = useLoad(() => lib(p.hass.current, kind, kind === "track" ? "timestamp_added_desc" : "name", 500), [kind]);
  return <><h1>Dit bibliotek</h1><div className="chips">{(Object.keys(PLURAL) as Kind[]).map((k) => <button key={k} className={`pill ${k === kind ? "on" : ""}`} aria-pressed={k === kind} onClick={() => setKind(k)}>{PLURAL[k]}</button>)}</div>
    {!v ? <State e={e} retry={retry} /> : !v.length ? <div className="state"><p>Her er ikke noget endnu.</p></div> : kind === "track" ? v.map((i) => <Track key={i.uri} i={i} {...p} />) : <div className="grid">{v.map((i) => <Tile key={i.uri} i={i} {...p} />)}</div>}</>;
}
function Detail({ item, browse, ...p }: P & { item: Item; browse?: string }) {
  const { v, e, retry } = useLoad(() => cached("d:" + item.uri, 5 * 60e3, async () => ((await p.hass.current.callWS({ type: "media_player/browse_media", entity_id: browse, media_content_type: item.kind, media_content_id: item.uri })).children || []).map(fromBrowse) as Item[]), [item.uri]);
  const tracks = v?.filter((x) => x.kind === "track") || [], rest = v?.filter((x) => x.kind !== "track") || [];
  return <><header className="dh"><Art src={item.img} kind={item.kind} /><div><small>{KIND[item.kind]}</small><h1>{item.name}</h1><p>{[item.sub, tracks.length ? `${tracks.length} sange` : ""].filter(Boolean).join(" · ")}</p></div></header>
    <div className="da"><button className="go" aria-label={`Afspil ${item.name}`} onClick={() => p.play(item, { shuffle: false })}>{p.busy === item.uri ? <Loader2 className="spin" /> : <Play fill="currentColor" />}</button><button className="pill" onClick={() => p.play(item, { shuffle: true })}><Shuffle /> Bland</button>{item.kind !== "artist" && <button className="pill" onClick={() => p.play(item, { add: true })}><ListPlus /> Læg i kø</button>}</div>
    {!v ? <State e={e} retry={retry} /> : <>{tracks.map((i, n) => <Track key={i.uri + n} i={i} from={item} {...p} />)}{!!rest.length && <div className="grid">{rest.map((i) => <Tile key={i.uri} i={i} {...p} />)}</div>}{!v.length && <div className="state"><p>Listen er tom.</p></div>}</>}</>;
}

const CSS = `
.sp{--g:#1ed760;--b0:#0b0b0c;--b1:#141416;--b2:#222225;--mu:#a9a9b0;position:relative;container-type:inline-size;display:grid;grid-template:"s m" minmax(0,1fr) "p p" auto / 230px minmax(0,1fr);height:var(--h);min-height:460px;max-height:1000px;overflow:hidden;border-radius:20px;background:var(--b0);color:#fff;font-family:-apple-system,"SF Pro Display","Segoe UI",system-ui,sans-serif;font-size:14px;text-align:left}
.sp *{box-sizing:border-box}.sp button,.sp a{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-decoration:none;text-align:inherit}.sp button:focus-visible,.sp a:focus-visible,.sp input:focus-visible{outline:2px solid #fff;outline-offset:2px}
.sp svg{width:20px;height:20px;flex:none}.sp b,.sp small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sp small{color:var(--mu);font-size:12.5px;margin-top:2px}.sp p{margin:0;color:var(--mu)}
.sp h1{margin:0 0 16px;font-size:28px;font-weight:800;line-height:1.15;letter-spacing:-.02em}.sp h2{margin:0 0 12px;font-size:19px;font-weight:700}.sp section{margin-top:28px}
.side{grid-area:s;display:flex;flex-direction:column;min-height:0;padding:18px 12px 0;background:#000}.brand{display:flex;gap:10px;align-items:center;font-size:18px;font-weight:800;padding:0 10px 14px}.brand svg{color:var(--g)}
.sp .nav{display:flex;gap:14px;align-items:center;padding:11px 10px;border-radius:10px;color:var(--mu);font-weight:600}.sp .nav.on{color:#fff;background:var(--b2)}.sl{overflow-y:auto;margin-top:12px;padding:8px 0 14px;border-top:1px solid var(--b2)}.sp .sl button{display:block;width:100%;padding:7px 10px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sp .sl button:hover{color:#fff}
.main{grid-area:m;overflow-y:auto;overscroll-behavior:contain;padding:22px 22px 28px;background:linear-gradient(#17271d,var(--b1) 260px)}
.sp .back{display:flex;align-items:center;gap:4px;margin:-6px 0 12px -6px;padding:8px 10px 8px 4px;color:var(--mu);font-weight:600}
.art{display:flex;align-items:center;justify-content:center;aspect-ratio:1;overflow:hidden;border-radius:8px;background:var(--b2);color:#5c5c63;flex:none}.art.round{border-radius:50%}.art img{width:100%;height:100%;object-fit:cover;display:block}
.quick{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}.sp .quick button{display:flex;align-items:center;gap:12px;min-width:0;height:56px;padding-right:10px;border-radius:8px;overflow:hidden;background:rgba(255,255,255,.09)}.quick button:hover{background:rgba(255,255,255,.16)}.quick .art{height:56px;border-radius:0}
.hs{display:flex;gap:16px;overflow-x:auto;scrollbar-width:none;margin:0 -22px;padding:0 22px;scroll-padding:22px}.hs::-webkit-scrollbar{display:none}.hs .tile{width:150px;flex:none}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:20px 16px;margin-top:16px}
.tile{position:relative;min-width:0}.tile>.tb{display:block;width:100%}.tile .art{width:100%;margin-bottom:9px}.sp .tp,.sp .go{display:flex;align-items:center;justify-content:center;border-radius:50%;background:var(--g);color:#000}.sp .tp{position:absolute;right:7px;bottom:51px;width:40px;height:40px;box-shadow:0 6px 16px rgba(0,0,0,.5)}.sp .tp:active,.sp .go:active,.sp .pp.ib:active{transform:scale(.94)}
.tr{display:flex;align-items:center;gap:6px;content-visibility:auto;contain-intrinsic-size:auto 60px;border-radius:8px}.tr:hover{background:rgba(255,255,255,.06)}.tr .tb{display:flex;align-items:center;gap:12px;flex:1;min-width:0;padding:7px 6px}.tr .art{width:46px;border-radius:5px}.tx{flex:1;min-width:0}.tr.on b{color:var(--g)}
.sp .ib{display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:50%;color:#d5d5da;flex:none}.sp .ib.on{color:var(--g)}
.sp .pill{display:inline-flex;align-items:center;gap:8px;min-height:38px;padding:0 15px;border-radius:99px;background:var(--b2);font-weight:600;font-size:13px;white-space:nowrap}.sp .pill svg{width:17px;height:17px}.sp .pill.on{background:var(--g);color:#000}.chips{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.find{display:flex;align-items:center;gap:10px;height:48px;padding:0 16px;border-radius:99px;background:#fff;color:#222}.sp .find input{flex:1;min-width:0;border:0;outline:0;background:none;color:#111;font:500 16px inherit;font-family:inherit}
.dh{display:flex;gap:20px;align-items:flex-end}.dh .art{width:170px;box-shadow:0 14px 40px rgba(0,0,0,.5)}.dh>div{min-width:0}.dh h1{margin:4px 0 6px;font-size:32px;overflow-wrap:anywhere}.da{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:20px 0 14px}.sp .go{width:54px;height:54px}.go svg{width:24px;height:24px}
.state{display:flex;flex-direction:column;align-items:center;gap:12px;padding:34px 10px;text-align:center}.spin{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
.bar{grid-area:p;position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) minmax(0,1fr);gap:18px;align-items:center;padding:10px 16px;background:#000}.sp .now{display:flex;align-items:center;gap:12px;min-width:0;width:100%}.now .art{width:56px}.mini,.line,.tabs{display:none}
.ctl{display:flex;align-items:center;justify-content:center;gap:8px}.sp .ib.pp{background:#fff;color:#000}.seek,.vol{display:flex;align-items:center;gap:10px;color:var(--mu);font-size:12px;font-variant-numeric:tabular-nums}.seek span{width:36px;flex:none}.seek span:first-child{text-align:right}.vol span{width:24px}.end{display:flex;align-items:center;justify-content:flex-end;gap:14px;min-width:0}.end .spk{min-width:0}.spk span{overflow:hidden;text-overflow:ellipsis}.end .vol{width:140px;flex:none}
.rng{appearance:none;-webkit-appearance:none;flex:1;min-width:0;width:100%;height:24px;margin:0;background:none;cursor:pointer}.rng::-webkit-slider-runnable-track{height:5px;border-radius:9px;background:linear-gradient(90deg,var(--g) var(--p),#45454b var(--p))}.rng::-moz-range-track{height:5px;border-radius:9px;background:linear-gradient(90deg,var(--g) var(--p),#45454b var(--p))}.rng::-webkit-slider-thumb{-webkit-appearance:none;width:15px;height:15px;margin-top:-5px;border-radius:50%;background:#fff}.rng::-moz-range-thumb{width:15px;height:15px;border:0;border-radius:50%;background:#fff}
.full{position:absolute;inset:0;z-index:3;display:grid;grid-template:"h h" auto "a b" minmax(0,1fr) / 1fr 1fr;gap:10px 40px;padding:14px 30px 28px;background:linear-gradient(#24513a,#0d0f0e 75%);overflow-y:auto}.fh{grid-area:h;display:flex;align-items:center;justify-content:space-between}.fh svg{width:28px;height:28px}.fa{grid-area:a;display:flex;align-items:center;justify-content:center;min-height:0}.fa .art{width:min(100%,420px);border-radius:14px;box-shadow:0 24px 60px rgba(0,0,0,.55)}.fa .art svg{width:70px;height:70px}.fb{grid-area:b;display:flex;flex-direction:column;justify-content:center;gap:14px;min-width:0}.sp .ft{font-size:26px;font-weight:800;white-space:normal}.fb .ctl{justify-content:space-between}.sp .fb .ib.pp{width:66px;height:66px}.fb .ib.pp svg{width:30px;height:30px}.fb .spk{align-self:center}
.shade{position:absolute;inset:0;z-index:5;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.6)}.sheet{width:min(100%,480px);max-height:90%;overflow-y:auto;padding:14px 14px 20px;border-radius:20px 20px 0 0;background:#1d1d20}.sh{display:flex;align-items:center;justify-content:space-between;padding:0 0 6px 8px;font-size:18px}
.pr{display:flex;align-items:center;gap:8px;border-radius:12px}.pr>button:first-child,.pr>a{display:flex;align-items:center;gap:14px;flex:1;min-width:0;padding:11px 10px}.pr span{flex:1;min-width:0}.pr.on b,.pr.on svg{color:var(--g)}.pr button:disabled{opacity:.4;cursor:default}
.toast{position:absolute;left:16px;right:16px;top:14px;z-index:6;pointer-events:none;margin:auto;width:fit-content;max-width:calc(100% - 32px);padding:11px 16px;border-radius:10px;background:#fff;color:#111;font-weight:600;box-shadow:0 10px 30px rgba(0,0,0,.4)}
@container (max-width:760px){.side,.mid,.end{display:none!important}.main{grid-column:1/-1;padding:18px 16px 22px}.hs{margin:0 -16px;padding:0 16px}.hs .tile{width:132px}.quick{grid-template-columns:1fr 1fr}.sp .quick button{height:52px}.quick .art{height:52px}.quick b{font-size:13px;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.bar{grid-column:1/-1;display:flex;gap:4px;margin:0 8px;padding:7px 6px 7px 8px;border-radius:12px;background:#20402d}.now .art{width:42px;border-radius:6px}.mini{display:flex}.line{display:block;position:absolute;left:8px;bottom:0;height:2px;max-width:calc(100% - 16px);background:#fff}.tabs{display:grid;grid-column:1/-1;grid-template-columns:repeat(3,1fr);padding:6px 0 8px}.sp .tabs button{display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px;color:var(--mu);font-size:11.5px;font-weight:600}.sp .tabs button.on{color:#fff}
.grid{grid-template-columns:1fr 1fr}.dh{flex-direction:column;align-items:center;text-align:center;gap:14px}.dh .art{width:180px}.dh h1{font-size:25px}.da{justify-content:center}
.full{display:flex;flex-direction:column;gap:14px;padding:8px 22px 24px}.fa{flex:1 1 220px;min-height:150px}.fa .art{width:auto;height:100%;max-width:100%;max-height:340px}.fb{flex:none}}
@media (prefers-reduced-motion:reduce){.spin{animation-duration:3s}}
`;
