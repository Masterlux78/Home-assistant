/* hjem-rute: start og stop sporing af telefonen og se ruten på et kort.
   To kilder flettes: Home Assistants egen historik for telefonen (cirka hvert 5. minut under kørsel, også når appen er lukket)
   og præcis GPS fra telefonen, mens siden er åben. Ture gemmes pr. bruger i Home Assistant. Kort: type: custom:hjem-rute-card */
(() => {
  const VERSION = "1.2.4", R = 6371008.8, D = Math.PI / 180, KEY = "hjem-rute";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (v, n = 0) => (isFinite(v) ? (+v).toFixed(n).replace(".", ",") : "–"), p2 = (n) => String(n).padStart(2, "0");
  const hm = (t) => { const d = new Date(t); return p2(d.getHours()) + ":" + p2(d.getMinutes()); };
  const DAGE = ["søn", "man", "tir", "ons", "tor", "fre", "lør"], MDR = ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
  const dag = (t) => { const d = new Date(t), n = new Date(); if (d.toDateString() === n.toDateString()) return "I dag"; n.setDate(n.getDate() - 1); if (d.toDateString() === n.toDateString()) return "I går"; return `${DAGE[d.getDay()]} ${d.getDate()}. ${MDR[d.getMonth()]}`; };
  const aar = (t) => { const y = new Date(t).getFullYear(); return y === new Date().getFullYear() ? "" : " " + y; };
  const varig = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}:${p2(m)}:${p2(s % 60)}` : `${m}:${p2(s % 60)}`; };
  const km = (m) => (m < 1000 ? `${Math.round(m)} m` : `${num(m / 1000, m < 1e5 ? 1 : 0)} km`);
  const dist = (a, b) => { const x = (b[1] - a[1]) * D * Math.cos((a[0] + b[0]) * D / 2), y = (b[0] - a[0]) * D; return Math.hypot(x, y) * R; };

  /* punkter: [bredde, længde, tid i ms, nøjagtighed i m, fin GPS 1/0] -> en ren rute uden hop og sitren */
  function flet(grov, fin) {
    const F = fin.slice().sort((a, b) => a[2] - b[2]), naer = (t) => { let lo = 0, hi = F.length; while (lo < hi) { const m = (lo + hi) >> 1; if (F[m][2] < t) lo = m + 1; else hi = m; } return Math.min(lo < F.length ? Math.abs(F[lo][2] - t) : 1e12, lo ? Math.abs(F[lo - 1][2] - t) : 1e12); };
    const P = F.filter((p) => p[3] <= 80).concat(grov.filter((p) => p[3] <= 250 && naer(p[2]) > 45000)).sort((a, b) => a[2] - b[2]), ud = [];
    for (const p of P) {
      const s = ud[ud.length - 1]; if (!s) { ud.push(p); continue; }
      const d = dist(s, p), dt = (p[2] - s[2]) / 1000; if (dt <= 0) continue;
      if (d / dt > 330) continue;                                     // hurtigere end et fly: en fejlmåling
      if (d < Math.max(7, Math.min(60, (p[3] + s[3]) * 0.45))) { s[5] = p[2]; continue; }   // står stille
      ud.push(p);
    }
    return ud;
  }
  function tal(P, start, slut) {
    let m = 0, top = 0, koer = 0, j = 0; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], d = dist(a, b), dt = (b[2] - (a[5] || a[2])) / 1000, dt2 = Math.max(1, dt); m += d; const v = d / dt2 * 3.6; while (j < i - 1 && b[2] - P[j + 1][2] >= 12000) j++; const w = (b[2] - (P[j][5] || P[j][2])) / 1000, vt = dist(P[j], b) / w * 3.6; if (w >= 12 && vt > top && vt < 1100) top = vt; if (v > 1.5) koer += dt2; }
    return { m, top, koer: koer * 1000, snit: koer > 20 ? m / koer * 3.6 : 0, tid: slut - start };
  }
  /* Douglas-Peucker, så gemte ture ikke fylder */
  function tynd(P, tol) {
    if (P.length < 3) return P.slice(); const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]], k = Math.cos(P[0][0] * D);
    while (st.length) { const [a, b] = st.pop(); let mx = 0, ix = -1; const ax = P[a][1] * k, ay = P[a][0], bx = P[b][1] * k, by = P[b][0], l = Math.hypot(bx - ax, by - ay) || 1e-12; for (let i = a + 1; i < b; i++) { const d = Math.abs((by - ay) * (P[i][1] * k - ax) - (bx - ax) * (P[i][0] - ay)) / l * D * R; if (d > mx) { mx = d; ix = i; } } if (mx > tol) { keep[ix] = 1; st.push([a, ix], [ix, b]); } }
    return P.filter((_, i) => keep[i]);
  }
  /* ret ruten ind efter veje og stier (OSRM hos routing.openstreetmap.de: gang, cykel og bil) */
  const cache = new Map(), pause = (ms) => new Promise((k) => setTimeout(k, ms)); let sidst = 0;
  async function osrm(sti) {
    if (cache.has(sti)) return cache.get(sti); const v = sidst + 260 - Date.now(); sidst = Math.max(Date.now(), sidst + 260); if (v > 0) await pause(v);
    const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
    try { const q = await fetch("https://routing.openstreetmap.de/" + sti, { signal: c.signal }); if (q.status === 429 || q.status >= 500) throw new Error("optaget"); const j = await q.json(); cache.set(sti, j); if (cache.size > 300) cache.delete(cache.keys().next().value); return j; } finally { clearTimeout(t); }
  }
  const laengde = (G) => { let m = 0; for (let i = 1; i < G.length; i++) m += dist(G[i - 1], G[i]); return m; }, kk = (P) => P.map((p) => p[1].toFixed(5) + "," + p[0].toFixed(5)).join(";"), ll = (c) => [+c[1].toFixed(5), +c[0].toFixed(5)];
  function saml(A, B, maks) {   // sæt to stykker sammen; et lille smut ud ad en sidevej og tilbage er en skæv måling og klippes væk
    if (!A.length) return B.slice(); let n = 0, m = 0; while (n + 1 < A.length && n + 1 < B.length) { const a = A[A.length - 2 - n], b = B[n + 1]; if (dist(a, b) > 2) break; m += dist(A[A.length - 1 - n], a); if (m > maks) break; n++; }
    return A.slice(0, A.length - n).concat(B.slice(n));
  }
  async function langsRute(S, m) {   // spredte punkter: find vejen fra punkt til punkt
    S = S.slice(); for (let o = 0; o < 5; o++) {
      const j = await osrm(`routed-${m}/route/v1/driving/${kk(S)}?overview=false&steps=true&geometries=geojson`); if (j.code !== "Ok") return null; const L = j.routes[0].legs, K = L.map((l, i) => l.distance / (2.2 * dist(S[i], S[i + 1]) + 300)); const v = K.indexOf(Math.max(...K));
      if (K[v] > 1 && o < 4) { const u = [v, v + 1].filter((i) => i > 0 && i < S.length - 1 && S[i][3] > 15).sort((a, b) => S[b][3] - S[a][3])[0]; if (u != null) { S.splice(u, 1); continue; } }
      let G = []; L.forEach((l, i) => { const g = l.distance > 5 * dist(S[i], S[i + 1]) + 1200 ? [S[i], S[i + 1]].map((p) => [p[0], p[1]]) : l.steps.flatMap((x) => x.geometry.coordinates.map(ll)); G = saml(G, g, i ? Math.max(60, S[i][3] * 2) : 0); }); return G;
    }
    return null;
  }
  function fraLinje(p, G) {   // meter fra et punkt til en linje
    const k = Math.cos(p[0] * D), M = D * R; let b = 1e12; for (let i = 1; i < G.length; i++) { const ax = (G[i - 1][1] - p[1]) * k * M, ay = (G[i - 1][0] - p[0]) * M, x = (G[i][1] - G[i - 1][1]) * k * M, y = (G[i][0] - G[i - 1][0]) * M, l = x * x + y * y, t = l ? Math.max(0, Math.min(1, -(ax * x + ay * y) / l)) : 0, d = (ax + x * t) ** 2 + (ay + y * t) ** 2; if (d < b) b = d; } return Math.sqrt(b);
  }
  async function bedsteVej(C, m) {   // find vejen mellem få punkter, og tilføj kun flere, hvor den afviger fra sporet
    const raa = laengde(C), W = new Set(tynd(C, m === "car" ? 90 : 45).map((p) => C.indexOf(p))), ban = new Set(); let G0 = null, bs = 1e12;
    for (let o = 0; o < 8; o++) {
      const V = [...W].sort((a, b) => a - b), G = await langsRute(V.map((x) => C[x]), m); if (!G || G.length < 2) break; const A = C.map((p) => fraLinje(p, G)), T = fyld(G, 25), B = T.map((p) => Math.min(200, fraLinje(p, C))), l = laengde(G), sc = A.reduce((a, b) => a + Math.min(b, 200), 0) / A.length + B.reduce((a, b) => a + b, 0) / B.length + Math.max(0, l / raa - 1.12) * 90; if (sc < bs - 0.5) { bs = sc; G0 = G; }
      const N = A.map((d, x) => [d, x]).filter(([d, x]) => d > Math.max(18, C[x][3] * 1.1) && !W.has(x) && !ban.has(x)).sort((a, b) => b[0] - a[0]), nye = []; for (const [, x] of N) { if (nye.length === 3) break; if ([...W, ...nye].every((y) => dist(C[x], C[y]) > (m === "car" ? 70 : 35))) nye.push(x); else ban.add(x); } if (!nye.length) break; nye.forEach((x) => W.add(x));
    }
    return { G: G0, s: bs };
  }
  async function langsSpor(S, m) {   // tæt GPS
    const T = [S[0]]; for (let i = 1; i < S.length; i++) if (dist(T[T.length - 1], S[i]) >= (m === "car" ? 30 : 12) || i === S.length - 1) T.push(S[i]); if (T.length < 2) return S.map((p) => [p[0], p[1]]); let ud = [];
    for (let i = 0; i < T.length - 1; i += 150) {
      const C = T.slice(i, i + 151), raa = C.map((p) => [p[0], p[1]]); if (laengde(C) < 25) { ud = saml(ud, raa, 0); continue; }
      let b = await bedsteVej(C, m); if (m !== "foot" && b.s > 16) { const f = await bedsteVej(C, "foot"); if (f.s < b.s - 3) b = f; }   // stier og ensrettede veje, hvor cyklen godt måtte køre
      ud = saml(ud, b.G && b.s < 45 ? b.G : raa, 40);
    }
    return ud;
  }
  /* klip sløjfer væk, som vejsøgningen har fundet på: ruten kommer tilbage til samme sted, uden at der er en eneste måling undervejs */
  function fyld(P, m) { const ud = [P[0]]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], n = Math.ceil(dist(a, b) / m); for (let k = 1; k < n; k++) ud.push(a.map((v, x) => (x < 3 ? v + (b[x] - v) * k / n : a[x])).slice(0, 5)); ud.push(b); } return ud; }
  function udenSloejfer(G, P) {
    if (G.length < 4) return G; P = P.reduce((A, p, i) => { const q = P[i - 1]; if (q && q[4] && p[4] && dist(q, p) < 400) A.push(...fyld([q, p], 20).slice(1)); else A.push(p); return A; }, []); const T = [G[0]]; for (let i = 1; i < G.length; i++) { const a = G[i - 1], b = G[i], d = dist(a, b), n = d > 400 ? 1 : Math.ceil(d / 18); for (let k = 1; k <= n; k++) T.push(n === 1 ? b : [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
    const L = [0]; for (let i = 1; i < T.length; i++) L.push(L[i - 1] + dist(T[i - 1], T[i])); const ud = [];
    for (let i = 0; i < T.length; i++) {
      ud.push(T[i]); let hop = 0; for (let j = i + 1; j < T.length && L[j] - L[i] < 3200; j++) if (L[j] - L[i] > 120 && dist(T[i], T[j]) < 16) hop = j;
      if (hop) { const I = []; for (let k = i + 1; k < hop; k++) if (dist(T[k], T[i]) > 55) I.push(T[k]); if (I.length && !P.some((p) => dist(p, T[i]) > 45 && dist(p, T[i]) < 3300 && I.some((q) => dist(p, q) < 50))) i = hop - 1; }
    }
    return tynd(ud, 1.2);
  }
  async function vej(P, fast) {
    const n = P.length; if (n < 2) return P.map((p) => [p[0], p[1]]); if (fast) { const F = fyld(P, 20), Q = await langsSpor(F, fast); return udenSloejfer(Q, F); } const A = [];
    for (let i = 1; i < n; i++) { const a = P[i - 1], b = P[i], d = dist(a, b), dt = (b[2] - (a[5] || a[2])) / 1000, v = dt > 0 ? d / dt * 3.6 : 0; A.push({ k: v > 170 && d > 3000 ? "luft" : (a[4] && b[4] && d < 400) || d < 60 ? "tæt" : "spredt", v }); }
    if (!fast) A.forEach((x, i) => { const F = A.slice(Math.max(0, i - 6), i + 7).filter((y) => y.k === x.k).map((y) => y.v).sort((a, b) => a - b), v = x.k === "tæt" ? F[Math.floor(F.length * 0.7)] : x.v; x.m = v < 7.5 ? "foot" : x.k === "tæt" && v < 21 ? "bike" : "car"; });
    let ud = []; for (let i = 0; i < A.length;) {
      let e = i; while (e + 1 < A.length && A[e + 1].k === A[i].k && (fast || A[e + 1].m === A[i].m) && (A[i].k !== "spredt" || e - i < 40)) e++;
      const S = P.slice(i, e + 2).map((p) => p.slice()), m = fast || A[i].m; if (ud.length) { const l = ud[ud.length - 1]; if (dist(l, S[0]) < 120) { S[0][0] = l[0]; S[0][1] = l[1]; } }
      const G = A[i].k === "luft" ? null : A[i].k === "tæt" ? await langsSpor(S, m) : await langsRute(S, m); ud = saml(ud, G || S.map((p) => [p[0], p[1]]), 60); i = e + 1;
    }
    return udenSloejfer(ud, P);
  }
  const paaVej = (u) => (!u ? null : /e_bike|cycl|bik/.test(u) ? "bike" : /run|walk|hik/.test(u) ? "foot" : /swim|golf|sail|boat|kayak|row|ski/.test(u) ? "nej" : null);
  const TYPE = [[/e_bike|cycl|bik/, "mdi:bike", "Cykeltur"], [/run/, "mdi:run", "Løbetur"], [/walk|hik/, "mdi:walk", "Gåtur"], [/swim/, "mdi:swim", "Svømning"], [/golf/, "mdi:golf", "Golf"], [/sail|boat|kayak|row/, "mdi:sail-boat", "På vandet"]];
  const type = (t) => TYPE.find((x) => x[0].test(t || "")) || [0, "mdi:watch", "Aktivitet"];
  const gpx = (t) => { const X = new DOMParser().parseFromString(t, "text/xml"), T = (e, n) => { const q = e.getElementsByTagNameNS("*", n)[0]; return q ? q.textContent : null; }; return [...X.getElementsByTagNameNS("*", "trkpt")].map((e) => [+e.getAttribute("lat"), +e.getAttribute("lon"), Date.parse(T(e, "time")) || 0, 5, 1]).filter((p) => isFinite(p[0]) && isFinite(p[1]) && (p[0] || p[1])); };

  class Rute extends HTMLElement {
    setConfig(c) { this._c = { tracker: null, person: "person.thomas", garmin: "sensor.last_activities", garmin_rute: "sensor.garmin_connect_last_activity_route", ...c }; this.setAttribute("data-noglas", ""); this.style.cssText = "display:block;position:relative;height:calc(100dvh - var(--header-height,56px) - env(safe-area-inset-top,0px));background:#0b1016;overflow:hidden"; }
    getCardSize() { return 12; }
    set hass(h) {
      this._hass = h; if (!this._go) { this._go = true; this._start().catch((e) => { this._fejl(e.message); }); return; }
      const s = h.states[this._id()], k = s && s.last_updated; if (k !== this._sidst) { this._sidst = k; if (this._klar) this._hent(); }
      const u = h.states[this._c.garmin], q = u && u.last_updated; if (q !== this._gSidst && this._klar) { this._gSidst = q; this._garmin().catch(() => {}); }
    }
    _id() { return this._c.tracker || (this._hass.states[this._c.person] || { attributes: {} }).attributes.source || this._c.person; }
    connectedCallback() { if (this._klar) { this._map.invalidateSize(); this._gps(); this._tik(); } }
    disconnectedCallback() { clearInterval(this._iv); this._iv = null; this._gpsStop(); this._gemLive(true); }
    async _get(k) { return (await this._hass.callWS({ type: "frontend/get_user_data", key: k })).value; }
    _set(k, v) { return this._hass.callWS({ type: "frontend/set_user_data", key: k, value: v }); }
    _fejl(t) { if (this._ui) { this._ui.msg.textContent = t; this._ui.msg.hidden = !t; } else this.textContent = t; }

    async _start() {
      const L = this._L = window.__hjemLeaflet || (window.__hjemLeaflet = await import("https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet-src.esm.js")), r = this.attachShadow({ mode: "open" });
      const css = await (await fetch("https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css")).text();
      r.innerHTML = `<style>${css}</style><style>
        :host{font:500 14px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;-webkit-user-select:none;user-select:none} .map{position:absolute;inset:0;background:#0b1016} .leaflet-container{font:inherit} .leaflet-control-attribution{background:rgba(0,0,0,.45)!important;color:#cfd6dd!important;font-size:9px} .leaflet-control-attribution a{color:#cfd6dd!important}
        .moerk .leaflet-tile-pane{filter:invert(1) hue-rotate(180deg) brightness(.88) contrast(.9) saturate(.75)}
        button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer} .gl{background:rgba(14,20,29,.8);border:1px solid rgba(255,255,255,.13);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);box-shadow:0 10px 34px rgba(0,0,0,.4)}
        .side{position:absolute;z-index:900;top:12px;right:12px;border-radius:18px;padding:4px;display:flex;flex-direction:column} .side button{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;opacity:.8;--mdc-icon-size:23px} .side button.on{background:#3ecf8e;color:#06140d;opacity:1}
        .msg{position:absolute;z-index:900;top:12px;left:12px;right:74px;border-radius:14px;padding:10px 13px;font-size:13px} [hidden]{display:none!important}
        .bund{position:absolute;z-index:900;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom));width:min(470px,calc(100% - 20px));border-radius:22px;padding:14px;box-sizing:border-box} .top{display:flex;align-items:center;gap:9px;font-weight:650;font-size:15px} .top small{margin-left:auto;opacity:.7;font-weight:500;font-size:12.5px;text-align:right}
        .prik{width:10px;height:10px;border-radius:50%;background:#ff4d4f;animation:pu 1.6s infinite} @keyframes pu{0%{box-shadow:0 0 0 0 rgba(255,77,79,.7)}80%,100%{box-shadow:0 0 0 11px rgba(255,77,79,0)}}
        .tal{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:11px 0} .tal div{background:rgba(255,255,255,.07);border-radius:13px;padding:8px 4px;text-align:center;font-weight:700;font-size:16px;font-variant-numeric:tabular-nums;white-space:nowrap} .tal small{display:block;font-size:10.5px;font-weight:500;opacity:.65;margin-bottom:1px}
        .knap{display:flex;gap:8px} .knap button{flex:1;height:50px;border-radius:15px;font-weight:700;font-size:16px;display:flex;align-items:center;justify-content:center;gap:8px;--mdc-icon-size:22px} .start{background:#3ecf8e;color:#06140d} .stop{background:#ff4d4f;color:#fff} .graa{background:rgba(255,255,255,.12)}
        .ture{max-height:min(38dvh,300px);overflow:auto;-webkit-overflow-scrolling:touch;margin:11px 0 0;display:flex;flex-direction:column;gap:6px} .tur{display:flex;align-items:center;gap:11px;width:100%;text-align:left;background:rgba(255,255,255,.07);border-radius:13px;padding:9px 12px;box-sizing:border-box} .tur ha-icon{color:#3ecf8e;--mdc-icon-size:21px} .tur b{display:block} .tur small{opacity:.68;font-size:12.5px} .tur span:last-child{margin-left:auto;text-align:right;font-variant-numeric:tabular-nums}
        .hint{font-size:12px;opacity:.68;margin:9px 2px 0;line-height:1.4} .lidt{display:flex;gap:8px;margin-top:9px} .lidt button{flex:1;height:38px;border-radius:12px;background:rgba(255,255,255,.1);font-weight:600;font-size:13px;display:flex;align-items:center;justify-content:center;gap:6px;--mdc-icon-size:18px} .lidt button.on{background:#3ecf8e;color:#06140d} .lidt .fare{color:#ff9a9b} .lidt .fare.ja{background:#ff4d4f;color:#fff}
        .mig{width:20px;height:20px;border-radius:50%;background:#2f8dff;border:3px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.5);box-sizing:border-box} .mig.live::after{content:"";position:absolute;inset:-3px;border-radius:50%;animation:p2 1.8s infinite} @keyframes p2{0%{box-shadow:0 0 0 0 rgba(47,141,255,.6)}90%,100%{box-shadow:0 0 0 22px rgba(47,141,255,0)}} .a,.b{width:16px;height:16px;border-radius:50%;border:3px solid #fff;box-sizing:border-box;box-shadow:0 2px 8px rgba(0,0,0,.5)} .a{background:#3ecf8e} .b{background:#ff4d4f}
      </style><div class="map"></div><div class="msg gl" hidden></div>
      <div class="side gl"><button data-a="lag" title="Satellit eller kort"><ha-icon icon="mdi:satellite-variant"></ha-icon></button><button data-a="mig" title="Find min telefon"><ha-icon icon="mdi:crosshairs-gps"></ha-icon></button><button data-a="alt" title="Vis hele ruten"><ha-icon icon="mdi:arrow-expand-all"></ha-icon></button></div><div class="bund gl"></div>`;
      const $ = (q) => r.querySelector(q); this._ui = { msg: $(".msg"), bund: $(".bund"), map: $(".map") };
      const map = this._map = L.map(this._ui.map, { zoomControl: false, attributionControl: true, zoomSnap: 0.25 }); map.attributionControl.setPrefix(false);
      this._lag = { kort: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap", referrerPolicy: "strict-origin-when-cross-origin" }), sat: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "© Esri, Maxar" }) };
      let v = "kort"; try { v = localStorage.getItem("hjem-rute-lag") || v; } catch (_) {} this._saetLag(v);
      this._kant = L.polyline([], { color: "#fff", weight: 9, opacity: 0.9, lineJoin: "round", lineCap: "round", interactive: false }).addTo(map); this._line = L.polyline([], { color: "#1f8bff", weight: 5, lineJoin: "round", lineCap: "round", interactive: false }).addTo(map);
      const ic = (c, s) => L.divIcon({ className: "", html: `<div class="${c}"></div>`, iconSize: [s, s] }); this._ic = ic; this._ring = L.circle([0, 0], { radius: 1, color: "#2f8dff", weight: 1, opacity: 0.4, fillOpacity: 0.1, interactive: false });
      r.querySelectorAll(".side button").forEach((b) => (b.onclick = () => this._tryk(b.dataset.a))); map.on("dragstart", () => this._foelg(false)); r.querySelector(".side").addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true }); L.DomEvent.disableClickPropagation(this._ui.bund); L.DomEvent.disableScrollPropagation(this._ui.bund);
      this._ro = new ResizeObserver(() => map.invalidateSize()); this._ro.observe(this);
      const d = (await this._get(KEY)) || {}; this._d = { aktiv: d.aktiv || null, ture: d.ture || [] }; this._fin = []; this._grov = [];
      if (this._d.aktiv) { this._fin = (await this._get(KEY + "-live")) || []; try { const l = JSON.parse(localStorage.getItem(KEY + "-live") || "null"); if (l && l.id === this._d.aktiv.start) l.p.forEach((p) => { if (!this._fin.some((q) => q[2] === p[2])) this._fin.push(p); }); } catch (_) {} }
      this._ur = (await this._get(KEY + "-garmin")) || { ture: [], skjult: [] };
      const s = this._pos(); map.setView(s ? [s[0], s[1]] : [56, 10.5], s ? 15 : 6); this._klar = true; this._sidst = (this._hass.states[this._id()] || {}).last_updated;
      this._visMig(); this._foelg(true); await this._hent(true); this._gps(); this._tik(); this._tegnUi(); this._gSidst = (this._hass.states[this._c.garmin] || {}).last_updated; this._garmin().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (!this.isConnected) return; if (document.hidden) this._gemLive(true); else { this._gps(); this._hent(); } });
    }
    _saetLag(v) { const m = this._map; Object.values(this._lag).forEach((l) => m.removeLayer(l)); this._lag[v].addTo(m).bringToBack(); this._lagNu = v; this._ui.map.classList.toggle("moerk", v === "kort"); this.shadowRoot.querySelector('[data-a="lag"]').classList.toggle("on", v === "sat"); try { localStorage.setItem("hjem-rute-lag", v); } catch (_) {} }
    _foelg(v) { this._fl = v; this.shadowRoot.querySelector('[data-a="mig"]').classList.toggle("on", v); }
    _tryk(a) { if (a === "lag") this._saetLag(this._lagNu === "kort" ? "sat" : "kort"); else if (a === "mig") { this._foelg(true); const p = this._nu(); if (p) this._map.flyTo([p[0], p[1]], Math.max(15, this._map.getZoom()), { duration: 0.8 }); } else this._helRute(); }
    _pos() { const s = this._hass.states[this._id()], a = s && s.attributes; return a && a.latitude != null ? [a.latitude, a.longitude, Date.parse(s.last_updated), a.gps_accuracy || 50, 0] : null; }
    _nu() { const f = this._d && this._d.aktiv && this._fin[this._fin.length - 1], g = this._pos(); return f && (!g || f[2] > g[2]) ? f : g; }
    _visMig() { const p = this._nu(); if (!p) return; const L = this._L, live = !!(this._d && this._d.aktiv); if (!this._mig) { this._mig = L.marker([p[0], p[1]], { icon: this._ic("mig", 20), interactive: false, zIndexOffset: 500 }).addTo(this._map); this._ring.addTo(this._map); } this._mig.setLatLng([p[0], p[1]]); this._ring.setLatLng([p[0], p[1]]).setRadius(p[3]); const e = this._mig.getElement(); if (e) e.firstChild.classList.toggle("live", live); if (this._fl && !this._vist) this._map.panTo([p[0], p[1]], { animate: true }); }

    /* telefonens positioner, som Home Assistant selv har gemt */
    async _historik(fra, til) {
      const id = this._id(), H = await this._hass.callWS({ type: "history/history_during_period", start_time: new Date(fra).toISOString(), ...(til ? { end_time: new Date(til).toISOString() } : {}), entity_ids: [id], minimal_response: false, no_attributes: false, significant_changes_only: false });
      return (H[id] || []).filter((x) => x.a && x.a.latitude != null).map((x) => [x.a.latitude, x.a.longitude, Math.max(fra, x.lu * 1000), x.a.gps_accuracy || 50, 0]);
    }
    async _hent(tilpas) {
      if (!this._d.aktiv) { this._visMig(); return; } const a = this._d.aktiv;
      try { this._grov = await this._historik(a.start); } catch (_) {} if (this._d.aktiv !== a) return; this._tegn(tilpas);
    }
    _rute() { const a = this._d.aktiv, p = a.p0 ? [[...a.p0]] : []; return flet(p.concat(this._grov.map((x) => [...x])), this._fin.map((x) => [...x])); }
    async _tegn(tilpas) {
      this._visMig(); if (this._vist) return; const P = this._P = this._rute(), V = this._V; this._streg(V ? V.G.concat(P.filter((p) => p[2] > V.t)) : P); if (tilpas && P.length > 1) this._helRute(); this._talOpd(); if (P.length > 1) this._ret();
    }
    async _ret() {   // hold den løbende rute på vejen; højst hvert 15. sekund
      if (this._retter || Date.now() - (this._rettet || 0) < 15000) { clearTimeout(this._retT); this._retT = setTimeout(() => this._d.aktiv && !this._vist && this._ret(), 6000); return; } const a = this._d.aktiv, P = this._P, t = P[P.length - 1][2]; if (this._V && this._V.t === t && this._V.n === P.length) return; this._retter = true;
      try { const G = await vej(P); if (this._d.aktiv === a) { this._V = { G, t, n: P.length, m: laengde(G) }; this._vejFejl = false; if (!this._vist) { this._streg(G.concat(this._P.filter((p) => p[2] > t)), P); this._talOpd(); } } } catch (_) { this._vejFejl = true; } finally { this._retter = false; this._rettet = Date.now(); this._status(); }
    }
    _streg(G, P = G) { const L = this._L, X = G.map((p) => [p[0], p[1]]), n = this._nu(); if (this._d.aktiv && !this._vist && n && X.length) X.push([n[0], n[1]]); this._kant.setLatLngs(X); this._line.setLatLngs(X); const s = (k, p, c) => { if (!p) { if (this[k]) { this[k].remove(); this[k] = null; } return; } if (!this[k]) this[k] = L.marker([p[0], p[1]], { icon: this._ic(c, 16), interactive: false }).addTo(this._map); else this[k].setLatLng([p[0], p[1]]); }; s("_mA", P[0], "a"); s("_mB", this._vist && P.length > 1 ? P[P.length - 1] : null, "b"); }
    _helRute() { const b = this._line.getBounds(); if (b.isValid()) { this._foelg(false); const h = this._ui.bund.offsetHeight; this._map.flyToBounds(b, { paddingTopLeft: [30, 40], paddingBottomRight: [70, h + 110], maxZoom: 17, duration: 0.8 }); } else this._tryk("mig"); }

    /* præcis GPS, mens siden er åben på telefonen */
    _erTelefon() { return this._c.gps === true || /iPhone|Android.+Mobile/.test(navigator.userAgent); }
    _gps() {
      if (!this._d || !this._d.aktiv || !this._erTelefon() || this._w != null || !navigator.geolocation || document.hidden) return;
      this._w = navigator.geolocation.watchPosition((p) => { const c = p.coords, q = [+c.latitude.toFixed(6), +c.longitude.toFixed(6), Math.round(p.timestamp), Math.round(c.accuracy), 1]; this._gpsOk = true; this._fart = c.speed != null && c.speed >= 0 ? c.speed * 3.6 : null; const s = this._fin[this._fin.length - 1]; if (q[2] < this._d.aktiv?.start) return; if (s && q[2] - s[2] < 1800) return; this._fin.push(q); this._gemLive(); this._tegn(); this._status(); }, (e) => { this._gpsOk = false; this._gpsFejl = e.code; if (e.code === 1) this._gpsStop(); this._status(); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
      if (navigator.wakeLock) navigator.wakeLock.request("screen").then((l) => { this._lock = l; }).catch(() => {});
    }
    _gpsStop() { if (this._w != null) navigator.geolocation.clearWatch(this._w); this._w = null; if (this._lock) { this._lock.release().catch(() => {}); this._lock = null; } }
    _gemLive(nu) {
      if (!this._d || !this._d.aktiv || !this._erTelefon()) return; try { localStorage.setItem(KEY + "-live", JSON.stringify({ id: this._d.aktiv.start, p: this._fin })); } catch (_) {}
      if (nu || Date.now() - (this._gemt || 0) > 20000) { this._gemt = Date.now(); if (this._fin.length) this._set(KEY + "-live", this._fin.length > 6000 ? tynd(this._fin, 4) : this._fin).catch(() => {}); }
    }

    async _begynd() {
      const p = this._pos(); this._lukTur(true); this._d.aktiv = { start: Date.now(), p0: p ? [p[0], p[1], Date.now(), p[3], 0] : null }; this._fin = []; this._grov = []; this._V = null; this._P = []; this._fart = null; this._gpsOk = null; this._gpsFejl = 0;
      try { localStorage.removeItem(KEY + "-live"); } catch (_) {} this._foelg(true); this._gps(); this._tegnUi(); this._tegn(); if (p) this._map.flyTo([p[0], p[1]], 16, { duration: 0.8 });
      try { await this._set(KEY + "-live", null); await this._set(KEY, this._d); this._fejl(""); } catch (e) { this._fejl("Kunne ikke gemme starten: " + e.message); }
    }
    async _afslut() {
      const a = this._d.aktiv; if (!a) return; this._gpsStop(); const slut = Date.now(); try { this._grov = await this._historik(a.start, slut); } catch (_) {}
      const P = this._rute(), t = tal(P, a.start, slut), id = "t" + a.start; let G = tynd(P, 5); if (G.length > 4000) G = tynd(P, 15); G = G.map((p) => [+p[0].toFixed(5), +p[1].toFixed(5), p[2], Math.round(p[3]), p[4]]);
      const tur = { id, start: a.start, slut, m: Math.round(t.m), top: Math.round(t.top), snit: +t.snit.toFixed(1), koer: Math.round(t.koer) }; let V = null; try { V = await vej(P); if (V.length > 1) { tur.m = Math.round(laengde(V)); if (t.koer > 20000) tur.snit = +(tur.m / t.koer * 3600).toFixed(1); } } catch (_) {}
      try { await this._set(KEY + "-" + id, G); if (V && V.length > 1) await this._set(KEY + "-" + id + "-v", V); const d = { aktiv: null, ture: [tur, ...this._d.ture].slice(0, 200) }; await this._set(KEY, d); this._d = d; await this._set(KEY + "-live", null); try { localStorage.removeItem(KEY + "-live"); } catch (_) {} this._fejl(""); this._visTur(tur, G); }
      catch (e) { this._fejl("Turen kunne ikke gemmes endnu. Prøv at trykke Stop igen."); this._gps(); this._tegnUi(); }
    }
    async _visTur(t, G) {
      this._vist = t; this._liste = false; this._note = ""; this._tegnUi(); const nej = paaVej(t.ur) === "nej"; G = G || (await this._get(KEY + "-" + t.id)) || []; if (this._vist !== t) return; let V = nej ? G : await this._get(KEY + "-" + t.id + "-v"); if (this._vist !== t) return;
      if (V && V.length > 1) { this._streg(V); this._helRute(); this._tegnUi(); this._animer(V); return; }
      this._streg(G); this._helRute(); this._note = "Finder veje og stier …"; this._tegnUi();
      try { V = await vej(G, paaVej(t.ur)); await this._set(KEY + "-" + t.id + "-v", V); if (!t.ur) { t.m = Math.round(laengde(V)); if (t.koer > 20000) t.snit = +(t.m / t.koer * 3600).toFixed(1); await this._set(KEY, this._d); } else { t.vm = Math.round(laengde(V)); await this._set(KEY + "-garmin", this._ur); } this._note = ""; } catch (_) { this._note = "Vejene kunne ikke hentes lige nu, så du ser de rå punkter. Åbn turen igen om lidt."; V = null; }
      if (this._vist !== t) return; this._tegnUi(); if (V) { this._streg(V); this._helRute(); this._animer(V); }
    }
    _animer(G) { const X = G.map((p) => [p[0], p[1]]), n = X.length; if (n < 3) return; const t = this._vist, t0 = performance.now() + 500, f = (now) => { if (this._vist !== t) return; const k = Math.min(1, Math.max(0, (now - t0) / 1600)), e = 1 - (1 - k) ** 2, x = e * (n - 1), i = Math.floor(x), q = X.slice(0, i + 1); if (i < n - 1) q.push([X[i][0] + (X[i + 1][0] - X[i][0]) * (x - i), X[i][1] + (X[i + 1][1] - X[i][1]) * (x - i)]); this._line.setLatLngs(q); this._kant.setLatLngs(q); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
    _lukTur(stille) { this._vist = null; this._slet = false; this._streg([]); this._line.setLatLngs([]); this._kant.setLatLngs([]); if (!stille) { this._foelg(true); this._tegnUi(); if (this._d.aktiv) this._tegn(true); else this._tryk("mig"); } }
    async _sletTur() { const t = this._vist; if (t.ur) { this._ur = { ture: this._ur.ture.filter((x) => x.id !== t.id), skjult: [...this._ur.skjult, t.gid] }; await this._set(KEY + "-garmin", this._ur); await this._set(KEY + "-" + t.id, null); await this._set(KEY + "-" + t.id + "-v", null); this._liste = true; this._lukTur(); return; } const d = { ...this._d, ture: this._d.ture.filter((x) => x.id !== t.id) }; await this._set(KEY, d); await this._set(KEY + "-" + t.id, null); await this._set(KEY + "-" + t.id + "-v", null); this._d = d; this._liste = d.ture.length + this._ur.ture.length > 0; this._lukTur(); }

    /* Garmin-uret: ruterne hentes én gang som GPX i mappen garmin_activities (ikke offentlig) og gemmes som ture */
    async _laes(id) {
      const H = this._hass, W = (e, m) => H.callWS({ type: "supervisor/api", endpoint: e, method: m });
      await H.callWS({ type: "call_service", domain: "garmin_connect", service: "download_activity", service_data: { activity_id: id, file_format: "gpx", overwrite: true }, return_response: true });
      if (!this._ing) { const i = await W("/addons/core_configurator/info", "get"), s = await W("/ingress/session", "post"); document.cookie = `ingress_session=${s.session};path=/api/hassio_ingress/;SameSite=Strict${location.protocol === "https:" ? ";Secure" : ""}`; this._ing = i.ingress_url; }
      const q = await fetch(this._ing + "api/file?filename=" + encodeURIComponent(`/homeassistant/garmin_activities/activity_${id}.gpx`)); if (!q.ok) { this._ing = null; throw new Error("fil " + q.status); } return gpx(await q.text());
    }
    async _garmin(tving) {
      if (this._gKoer) return; const S = this._hass.states, u = S[this._c.garmin]; if (!u) return; this._gKoer = true;
      try {
        if (tving) { this._gTxt = "Henter fra Garmin …"; this._tegnUi(); await this._hass.callService("homeassistant", "update_entity", { entity_id: [this._c.garmin, this._c.garmin_rute] }).catch(() => {}); await new Promise((k) => setTimeout(k, 2500)); }
        const L = ((this._hass.states[this._c.garmin].attributes.last_activities) || []).filter((a) => a.hasPolyline && !this._ur.ture.some((t) => t.gid === a.activityId) && !this._ur.skjult.includes(a.activityId)); let n = 0, fejl = 0;
        for (const a of L) {
          this._gTxt = `Henter ture fra uret (${++n} af ${L.length}) …`; if (!this._vist) this._tegnUi(); let P = [];
          try { P = await this._laes(a.activityId); } catch (e) { const g = S[this._c.garmin_rute], q = g && g.attributes; if (q && q.activity_name === a.activityName && L.filter((x) => x.activityName === a.activityName).length === 1 && Array.isArray(q.polyline)) P = q.polyline.map((p) => [p.lat, p.lon, 0, 5, 1]); }
          if (P.length < 2) { fejl++; continue; }
          const st = Date.parse(a.startTime), id = "g" + a.activityId, G = tynd(P, 3).map((p) => [+p[0].toFixed(5), +p[1].toFixed(5), p[2], p[3], 1]);
          await this._set(KEY + "-" + id, G); this._ur.ture.push({ id, gid: a.activityId, ur: a.activityType || "?", navn: a.activityName, start: st, slut: st + (a.elapsedDuration || a.duration || 0) * 1000, m: Math.round(a.distance || 0), snit: +((a.averageSpeed || 0) * 3.6).toFixed(1), top: Math.round((a.maxSpeed || 0) * 3.6), puls: a.averageHR || null, pmax: a.maxHR || null, op: a.elevationGain == null ? null : Math.round(a.elevationGain), kcal: a.calories || null });
          await this._set(KEY + "-garmin", this._ur);
        }
        this._gTxt = tving ? (L.length - fejl > 0 ? `${L.length - fejl} nye ture fra uret` : fejl ? "Garmin svarede ikke. Prøv igen om lidt." : "Der er ingen nye ture på Garmin") : ""; if (tving) setTimeout(() => { this._gTxt = ""; if (!this._vist) this._tegnUi(); }, 4000);
      } finally { this._gKoer = false; if (!this._vist) this._tegnUi(); }
    }
    _alle() { const f = this._filter, t = (f === "ur" ? [] : this._d.ture).concat(f === "tlf" ? [] : this._ur.ture); return t.sort((a, b) => b.start - a.start); }

    /* panelet i bunden */
    _tik() { clearInterval(this._iv); let n = 0; this._iv = setInterval(() => { if (this._d && this._d.aktiv && !this._vist) { this._talOpd(); if (++n % 60 === 0) this._hent(); } }, 1000); }
    _boks(t) { return `<div class="tal"><div><small>Tid</small><span class="t1">${varig(t.tid)}</span></div><div><small>Afstand</small><span class="t2">${km(t.m)}</span></div><div><small>${t.nu !== undefined ? "Fart nu" : "Snit"}</small><span class="t3">${t.nu !== undefined ? num(t.nu) : num(t.snit, t.snit < 10 ? 1 : 0)} km/t</span></div>${t.puls ? `<div><small>Puls</small>${num(t.puls)}</div>` : `<div><small>Top</small><span class="t4">${num(t.top)} km/t</span></div>`}</div>${t.ur ? `<div class="hint" style="margin:-3px 2px 11px">Top ${num(t.top)} km/t${t.pmax ? ` · højeste puls ${num(t.pmax)}` : ""}${t.op ? ` · ${num(t.op)} m op` : ""}${t.kcal ? ` · ${num(t.kcal)} kcal` : ""}${t.vm && Math.abs(t.vm / t.m - 1) > 0.2 ? `<br>Ruten på kortet er ${km(t.vm)}. Afstand og fart ovenfor er Garmins egne tal.` : ""}</div>` : ""}`; }
    _nuTal(a) { const P = this._P || [], t = tal(P, a.start, Date.now()), V = this._V; if (V && P.length >= V.n) { const R2 = P.filter((p) => p[2] >= V.t); t.m = V.m + laengde(R2); } return t; }
    _nuFart() { const s = this._fin[this._fin.length - 1]; if (this._fart != null && s && Date.now() - s[2] < 15000) return this._fart; const P = this._P || []; if (P.length < 2) return 0; const a = P[P.length - 2], b = P[P.length - 1]; return Date.now() - (b[5] || b[2]) > 42e4 || b[5] ? 0 : dist(a, b) / Math.max(1, (b[2] - (a[5] || a[2])) / 1000) * 3.6; }
    _talOpd() { const B = this._ui.bund, a = this._d.aktiv; if (!a || this._vist || !B.querySelector(".t1")) return; const t = this._nuTal(a), S = (q, v) => { const e = B.querySelector(q); if (e && e.textContent !== v) e.textContent = v; }; S(".t1", varig(t.tid)); S(".t2", km(t.m)); S(".t3", num(this._nuFart()) + " km/t"); S(".t4", num(t.top) + " km/t"); this._status(); }
    _status() {
      const e = this._ui.bund.querySelector(".hint"), a = this._d && this._d.aktiv; if (!e || !a || this._vist) return; const s = this._nu(), al = s ? Math.max(0, Math.round((Date.now() - s[2]) / 1000)) : null, sid = al == null ? "" : al < 60 ? "lige nu" : `for ${Math.round(al / 60)} min siden`;
      const t = this._w != null && this._gpsOk ? `Præcis GPS er på (±${s ? Math.round(s[3]) : "?"} m), mens siden er åben.` : this._erTelefon() && this._gpsFejl === 1 ? "Telefonen gav ikke lov til præcis GPS. Ruten tegnes af positionen, som appen sender cirka hvert 5. minut." : this._erTelefon() && this._w != null ? "Finder præcis GPS …" : `Sidste position: ${sid}. Åbn siden på telefonen for en mere præcis rute.`; const u = t + (this._vejFejl ? " Vejene kunne ikke hentes lige nu; ruten rettes ind, når der er forbindelse." : ""); if (e.textContent !== u) e.textContent = u;
    }
    _tegnUi() {
      const B = this._ui.bund, d = this._d, a = d.aktiv, v = this._vist; let h;
      if (v) h = `<div class="top"><ha-icon icon="${v.ur ? type(v.ur)[1] : "mdi:map-marker-path"}"></ha-icon>${v.ur ? type(v.ur)[2] : esc(dag(v.start))}<small>${v.ur ? esc(dag(v.start)) + (aar(v.start)) + " " : ""}${hm(v.start)}–${hm(v.slut)}</small></div>${this._boks({ ...v, tid: v.slut - v.start })}<div class="knap"><button class="graa" data-k="luk"><ha-icon icon="mdi:arrow-left"></ha-icon>Tilbage</button></div><div class="lidt"><button class="fare ${this._slet ? "ja" : ""}" data-k="slet"><ha-icon icon="mdi:trash-can-outline"></ha-icon>${this._slet ? (v.ur ? "Tryk igen for at skjule" : "Tryk igen for at slette") : v.ur ? "Skjul turen" : "Slet turen"}</button></div>${this._note ? `<div class="hint">${esc(this._note)}</div>` : ""}`;
      else if (a) h = `<div class="top"><i class="prik"></i>Sporer din rute<small>Startet ${esc(dag(a.start)).toLowerCase()} ${hm(a.start)}</small></div>${this._boks({ ...this._nuTal(a), nu: this._nuFart() })}<div class="knap">${this._stop ? `<button class="graa" data-k="nej">Fortsæt</button><button class="stop" data-k="ja"><ha-icon icon="mdi:stop"></ha-icon>Ja, stop</button>` : `<button class="stop" data-k="stop"><ha-icon icon="mdi:stop"></ha-icon>Stop</button>`}</div><div class="hint"></div>`;
      else h = `<div class="knap"><button class="start" data-k="start"><ha-icon icon="mdi:play"></ha-icon>Start tracking</button>${this._liste || d.ture.length + this._ur.ture.length ? `<button class="graa" style="flex:.7" data-k="liste"><ha-icon icon="mdi:history"></ha-icon>Ture (${d.ture.length + this._ur.ture.length})</button>` : ""}</div>${this._gTxt ? `<div class="hint">${esc(this._gTxt)}</div>` : ""}${this._liste ? `<div class="lidt fil">${[["", "Alle"], ["tlf", "Telefon"], ["ur", "Garmin"]].map(([k, n]) => `<button data-f="${k}" class="${(this._filter || "") === k ? "on" : ""}">${n}</button>`).join("")}<button data-k="ny" title="Hent nye ture fra Garmin" style="flex:.45"><ha-icon icon="mdi:refresh"></ha-icon></button></div><div class="ture">${this._alle().map((t) => `<button class="tur" data-t="${t.id}"><ha-icon icon="${t.ur ? type(t.ur)[1] : "mdi:cellphone-marker"}"></ha-icon><span><b>${t.ur ? type(t.ur)[2] : esc(dag(t.start))}</b><small>${t.ur ? esc(dag(t.start)) + aar(t.start) + " · " : ""}${hm(t.start)}–${hm(t.slut)}</small></span><span><b>${km(t.m)}</b><small>${varig(t.slut - t.start)}</small></span></button>`).join("") || `<div class="hint">Ingen ture her endnu.</div>`}</div>` : d.ture.length ? "" : `<div class="hint">Tryk Start, når du tager af sted, og Stop, når du er fremme. Du må gerne lukke appen undervejs.</div>`}`;
      B.innerHTML = h; B.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => this._visTur(this._alle().find((t) => t.id === b.dataset.t)))); B.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { this._filter = b.dataset.f; this._tegnUi(); }));
      const K = { start: () => this._begynd(), stop: () => { this._stop = true; this._tegnUi(); }, nej: () => { this._stop = false; this._tegnUi(); }, ja: (b) => { this._stop = false; b.textContent = "Gemmer …"; b.disabled = true; this._afslut(); }, liste: () => { this._liste = !this._liste; this._tegnUi(); }, ny: () => this._garmin(true).catch((e) => this._fejl(e.message)), luk: () => { this._liste = !this._d.aktiv && this._d.ture.length + this._ur.ture.length > 1; this._lukTur(); }, slet: () => { if (this._slet) this._sletTur().catch((e) => this._fejl(e.message)); else { this._slet = true; this._tegnUi(); } } };
      B.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => K[b.dataset.k](b))); this._status();
    }
  }
  if (!customElements.get("hjem-rute-card")) customElements.define("hjem-rute-card", Rute);
  window.hjemRuteTest = { flet, tal, tynd, vej, laengde };
  (window.customCards = window.customCards || []).push({ type: "hjem-rute-card", name: "Min rute", description: "Start og stop sporing af telefonen" }); console.info("hjem-rute " + VERSION);
})();
