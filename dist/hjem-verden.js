/* hjem-verden: ét billede, hvor man kniber fra stuen ud til huset, vejen, byen og hele landet.
   Bygger videre på husplan-card (3D-huset med lamper, robot, porte og tv) og lægger satellitkort, nabohuse, skyer,
   regnradar, fly, strøm og kameraer omkring det. Kort: type: custom:hjem-verden-card */
(() => {
  const VERSION = "1.4.4", D2R = Math.PI / 180, CIRC = 40075016.686;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
  const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const smoothLog = (a, b, v) => smooth(Math.log(a), Math.log(b), Math.log(v));
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const num = (v, n = 0) => (isFinite(+v) ? (+v).toFixed(n).replace(".", ",") : "–");
  const p2 = (n) => String(n).padStart(2, "0"), hhmm = (d) => p2(d.getHours()) + ":" + p2(d.getMinutes());
  const COND = { "clear-night": "Klart", cloudy: "Overskyet", fog: "Tåge", hail: "Hagl", lightning: "Torden", "lightning-rainy": "Torden og regn", partlycloudy: "Let skyet", pouring: "Skybrud", rainy: "Regn", snowy: "Sne", "snowy-rainy": "Slud", sunny: "Sol", windy: "Blæst", "windy-variant": "Blæst" };
  const CICON = { "clear-night": "weather-night", cloudy: "weather-cloudy", fog: "weather-fog", hail: "weather-hail", lightning: "weather-lightning", "lightning-rainy": "weather-lightning-rainy", partlycloudy: "weather-partly-cloudy", pouring: "weather-pouring", rainy: "weather-rainy", snowy: "weather-snowy", "snowy-rainy": "weather-snowy-rainy", sunny: "weather-sunny", windy: "weather-windy", "windy-variant": "weather-windy" };
  const LEVELS = [["rum", "Rum", 23], ["hus", "Hus", 62], ["vej", "Vej", 270], ["by", "By", 7000], ["land", "Danmark", 620000]];
  const URL_SAT = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  // byer: [navn, bredde, længde, rang] – rang 1 ses længst ude
  const BYER = [["København", 55.676, 12.568, 1], ["Aarhus", 56.157, 10.211, 1], ["Odense", 55.396, 10.388, 1], ["Aalborg", 57.048, 9.922, 1], ["Esbjerg", 55.476, 8.459, 1], ["Rønne", 55.101, 14.707, 1], ["Randers", 56.461, 10.036, 2], ["Kolding", 55.49, 9.472, 2], ["Horsens", 55.861, 9.85, 3], ["Vejle", 55.709, 9.536, 3], ["Roskilde", 55.642, 12.08, 2], ["Herning", 56.139, 8.974, 2], ["Silkeborg", 56.17, 9.545, 3], ["Næstved", 55.23, 11.761, 2], ["Fredericia", 55.566, 9.753, 3], ["Viborg", 56.453, 9.402, 2], ["Køge", 55.458, 12.182, 3], ["Holstebro", 56.36, 8.616, 3], ["Slagelse", 55.403, 11.355, 2], ["Hillerød", 55.927, 12.301, 3], ["Helsingør", 56.036, 12.614, 2], ["Sønderborg", 54.909, 9.792, 2], ["Svendborg", 55.06, 10.607, 3], ["Hjørring", 57.464, 9.982, 2], ["Holbæk", 55.717, 11.713, 3], ["Frederikshavn", 57.441, 10.537, 3], ["Haderslev", 55.249, 9.489, 3], ["Skive", 56.567, 9.027, 3], ["Ringsted", 55.443, 11.79, 3], ["Nykøbing F.", 54.769, 11.874, 2], ["Aabenraa", 55.044, 9.418, 3], ["Kalundborg", 55.68, 11.089, 3], ["Korsør", 55.33, 11.139, 3], ["Nyborg", 55.312, 10.79, 3], ["Middelfart", 55.506, 9.73, 3], ["Thisted", 56.955, 8.694, 2], ["Skagen", 57.721, 10.584, 2], ["Grenaa", 56.416, 10.878, 2], ["Malmø", 55.605, 13.0, 2], ["Göteborg", 57.709, 11.975, 1], ["Hamborg", 53.551, 9.994, 1], ["Kiel", 54.323, 10.123, 1], ["Oslo", 59.914, 10.752, 1], ["Stockholm", 59.329, 18.069, 1], ["Berlin", 52.52, 13.405, 1]];
  const mercX = (lon) => (lon + 180) / 360, mercY = (lat) => (1 - Math.asinh(Math.tan(lat * D2R)) / Math.PI) / 2;
  const mksFirst = (box, el) => box.insertBefore(el, box.firstChild);
  const img = (u) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = no; i.src = u; });

  // solens plads på himlen (grader), nøjagtig nok til skygger
  function sunAt(date, lat, lon) {
    const n = date / 864e5 + 2440587.5 - 2451545, L = (280.46 + 0.9856474 * n) % 360, g = (357.528 + 0.9856003 * n) * D2R;
    const l = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R, e = 23.439 * D2R;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), de = Math.asin(Math.sin(e) * Math.sin(l));
    const H = ((18.697374558 + 24.06570982441908 * n) % 24) * 15 * D2R + lon * D2R - ra, f = lat * D2R;
    const el = Math.asin(Math.sin(f) * Math.sin(de) + Math.cos(f) * Math.cos(de) * Math.cos(H));
    const az = Math.atan2(-Math.sin(H), Math.tan(de) * Math.cos(f) - Math.sin(f) * Math.cos(H));
    return { elevation: el / D2R, azimuth: (az / D2R + 360) % 360 };
  }

  /* fliser i flere zoomtrin oven på hinanden; de grove ligger altid nederst, så der aldrig er huller */
  class Tiles {
    constructor(W, o) { Object.assign(this, { W, o, map: new Map(), q: [], busy: 0, tick: 0 }); this.geo = new W.T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.g = new W.T.Group(); W.map.add(this.g); }
    update(z0, E, S) {
      const { W, o } = this; this.tick++; const want = [];
      o.levels.forEach(([dz, half]) => {
        const z = z0 - dz; if (z < o.min) return; const n = 2 ** z, sz = W.C / n, fx = W.X0 * n + E / sz, fy = W.Y0 * n + S / sz, bx = Math.floor(fx), by = Math.floor(fy);
        for (let i = -half; i <= half; i++) for (let j = -half; j <= half; j++) {
          const x = bx + i, y = by + j; if (y < 0 || y >= n || x < 0 || x >= n) continue;
          want.push([dz * 3 + Math.hypot(x + 0.5 - fx, y + 0.5 - fy) - (dz === o.levels.at(-1)[0] ? 9 : 0), z, x, y]);
        }
      });
      want.sort((a, b) => a[0] - b[0]);
      this.q = [];
      for (const [, z, x, y] of want) {
        const k = z + "/" + x + "/" + y, t = this.map.get(k);
        if (t) { t.use = this.tick; if (t.m) t.m.visible = true; } else this.q.push([k, z, x, y]);
      }
      this.map.forEach((t) => { if (t.m && t.use !== this.tick) t.m.visible = t.z <= z0 && t.z >= z0 - 6 && !o.single; });
      if (this.map.size > 230) [...this.map].filter(([, t]) => t.m && t.use !== this.tick).sort((a, b) => a[1].use - b[1].use).slice(0, this.map.size - 200).forEach(([k, t]) => { this.drop(t); this.map.delete(k); });
      this.pump();
    }
    drop(t) { this.g.remove(t.m); t.m.material.map.dispose(); t.m.material.dispose(); }
    pump() {
      const { W, o } = this, T = W.T;
      while (this.busy < 10 && this.q.length) {
        const [k, z, x, y] = this.q.shift(); if (this.map.has(k)) continue;
        const t = { z, use: this.tick }; this.map.set(k, t); this.busy++;
        img(o.url(z, x, y)).then((im) => {
          if (W.dead) return;
          const tx = new T.Texture(im); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8; tx.needsUpdate = true;
          const m = new T.Mesh(this.geo, new T.MeshBasicMaterial(o.over ? { map: tx, transparent: true, depthTest: false, depthWrite: false, fog: false } : { map: tx, depthFunc: T.AlwaysDepth }));
          if (!o.over) m.material.color = W.tint;
          const s = W.C / 2 ** z; m.scale.set(s, 1, s); m.position.set(((x + 0.5) / 2 ** z - W.X0) * W.C, 0, ((y + 0.5) / 2 ** z - W.Y0) * W.C);
          m.renderOrder = (o.order || -100) + z; t.m = m; this.g.add(m);
        }).catch(() => { t.bad = true; }).finally(() => { this.busy--; if (!W.dead) this.pump(); });
      }
    }
  }

  function defineHouse(Base) {
    class Hus extends Base {
      _loadMode() { return "3d"; }
      _saveMode() {}
      _renderToolbar() { if (this._bar) this._bar.innerHTML = ""; if (this._info) this._info.hidden = true; }
      _req3d() {}
      _roofArm() {}
      _build() {
        super._build();
        const s = document.createElement("style");
        s.textContent = `:host{display:block;height:100%} .card{height:100%;border:0;border-radius:0;background:#05080f} .wrap{height:100%;aspect-ratio:auto!important;overflow:hidden} img.plan,.bar,.info{display:none!important}
          .items .it{transition:opacity .3s}`;
        this.shadowRoot.appendChild(s);
      }
      _applyMode() { super._applyMode(); }
      connectedCallback() { if (super.connectedCallback) super.connectedCallback(); if (this._config && this._wrap && !this._three) this._applyMode(); }
      disconnectedCallback() { super.disconnectedCallback(); this._stop3d(); }
      _stop3d() {
        const V = this._V, t = this._three; if (V) { V.dead = true; cancelAnimationFrame(V.raf); clearInterval(V.iv); V.obs && V.obs.disconnect(); this._V = null; }
        super._stop3d(); if (t) try { t.renderer.forceContextLoss(); } catch (_) {}
      }
      get T() { return this._three.T; }

      /* ---------- opsætning ---------- */
      _envSetup(T, scene, hemi, sun, renderer) {
        const t = this._three, o = this._config.verden, [W, D] = this._config.scene.size, lat = o.lat, lon = o.lon;
        const m = { half: [7.778, 4.192] }, sx = (W / 2 + 0.34) / m.half[0], sz = (D / 2 + 0.34) / m.half[1];
        // vinklen er målt mod UTM-nord; kortet bruger sandt nord
        const conv = (lon - 9) * Math.sin(lat * D2R) * D2R, F = o.angle - conv, c = Math.cos(conv), s = Math.sin(conv), dE = o.dx * c + o.dy * s, dN = o.dy * c - o.dx * s, C = CIRC * Math.cos(lat * D2R);
        const V = this._V = { T, C, F, sx, sz, X0: mercX(lon) + dE / C, Y0: mercY(lat) - dN / C, tint: new T.Color(1, 1, 1), wr: 70, A: 1, wphi: 0.98, wtheta: -0.75, tm: 0, last: performance.now(), planes: new Map(), layers: { strom: true, vejr: false, sol: false, kamera: false }, frame: 0 };
        V.map = new T.Group(); V.map.rotation.y = -F; V.map.position.y = -0.02; V.outer = new T.Group(); V.outer.position.set(W / 2, 0, D / 2); V.outer.scale.set(sx, 1, sz); V.outer.add(V.map); scene.add(V.outer);
        Object.assign(t.cam, { theta: V.wtheta, phi: V.wphi, r: 70 });
        renderer.shadowMap.type = T.PCFSoftShadowMap;
        const st0 = o.start; V.base = !!o.base; if (st0) { V.fit = true; V.wr = t.cam.r = st0.r; V.wtheta = t.cam.theta = st0.theta; V.wphi = t.cam.phi = st0.phi; Object.assign(V.layers, st0.layers); }
        super._envSetup(T, scene, hemi, sun, renderer);
        const R = t.env.roof; if (R) { R.zoom = 1; R.shift = 0; }
        Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: -80, far: 140 }); sun.shadow.camera.updateProjectionMatrix();
        V.sat = new Tiles(V, { url: URL_SAT, levels: [[0, 3], [1, 3], [3, 2], [5, 2]], min: 2 });
        V.so = o.sat || [0, 0]; V.sat.g.position.set(-V.so[0], 0, -V.so[1]);   // satellitbilledet kan ligge nogle meter skævt
        this._clouds(); this._car(); this._flow(); this._windows(); this._rings(); this._emitters(); this._sunArc();
        this._neighbours().catch(() => {}); this._towns().catch(() => {}); this._radar().catch(() => {});
        this._ui(); V.iv = setInterval(() => this._slow(), 2000); V.radT = Date.now();
        const loop = (now) => {
          if (V.dead) return; V.raf = requestAnimationFrame(loop);
          if (document.hidden || now - V.last < 30) return;
          const dt = Math.min(0.1, (now - V.last) / 1000); V.last = now; V.tm += dt;
          V.own = true; try { this._tick(dt); super._draw3d(); this._overlay(); } finally { V.own = false; }
        };
        V.raf = requestAnimationFrame(loop); this._slow();
      }
      _draw3d() {}   // løkken ovenfor tegner; andre skal ikke tegne oveni

      /* lokal øst/syd i meter -> scenens x/z */
      _es(E, S) { const V = this._V, [W, D] = this._config.scene.size, k = V.outer.scale, c = Math.cos(V.F), s = Math.sin(V.F); return [W / 2 + k.x * (E * c - S * s), D / 2 + k.z * (E * s + S * c)]; }
      _inv(x, z) { const V = this._V, [W, D] = this._config.scene.size, k = V.outer.scale, u = (x - W / 2) / k.x, v = (z - D / 2) / k.z, c = Math.cos(V.F), s = Math.sin(V.F); return [u * c + v * s, v * c - u * s]; }
      _ll(lat, lon) { const V = this._V; return this._es((mercX(lon) - V.X0) * V.C, (mercY(lat) - V.Y0) * V.C); }

      /* ---------- hver ramme ---------- */
      _tick(dt) {
        const V = this._V, t = this._three, T = V.T, e = t.env, cam = t.cam, [W, D] = this._config.scene.size;
        if (t.anim) { V.wr = cam.r; if (!t.anim.own) { V.wphi = cam.phi; V.wtheta = cam.theta; } }
        else {
          cam.r = Math.exp(lerp(Math.log(cam.r), Math.log(V.wr), 1 - Math.exp(-dt * 9)));
          if (cam.r < 1500 && t.focus == null) { const k = 1 - Math.exp(-dt * 5); const m = V.cs && V.cs.tur && V.cs.tur.foelg ? V.car.position : null; t.cx += ((m ? clamp(m.x, W / 2 - 4, W / 2 + 14) : W / 2) - t.cx) * k; t.cz += ((m ? m.z - 1 : D / 2) - t.cz) * k; }
        }
        const r = cam.r, far = smoothLog(1200, 14000, r);
        cam.phi = lerp(V.wphi, Math.min(V.wphi, 0.18), far);
        const dth = Math.atan2(Math.sin(-V.F - V.wtheta), Math.cos(-V.F - V.wtheta)); cam.theta = V.wtheta + dth * far;
        const st = lerp(0, 1, smoothLog(300, 2500, r)), mid = Math.sqrt(V.sx * V.sz); V.outer.scale.set(lerp(V.sx, mid, st), 1, lerp(V.sz, mid, st));
        // tag af og på efter afstand; på en smal skærm skal man længere væk for at se hele huset
        const A = V.A = clamp(1.15 / (t.camera.aspect || 1), 1, 1.75); if (!V.fit && this._wrap.clientWidth) { V.fit = true; V.wr = cam.r = 64 * A; }
        if (e.roof && t.focus == null) { if (r < 27 * A && e.rtarget === 1) this._roofTo(0); else if (r > 31 * A && e.rtarget === 0) this._roofTo(1); }
        if (!e.flash && V.hc) { const open = 1 - e.rk; e.hemi.intensity = lerp(e.baseHemi * 1.3, Math.max(1.9, e.baseHemi * 1.3), open); e.hemi.color.copy(V.hc).lerp(V.white, open * 0.8); e.hemi.groundColor.copy(V.hg).lerp(V.white, open * 0.35); }
        const c = t.camera; c.near = Math.max(0.1, r * 0.02); c.far = r * 40 + 400; c.updateProjectionMatrix();
        const sc = e.scene; if (sc.fog) { sc.fog.near = r * 1.15; sc.fog.far = r * 5; }
        if (e.parts) e.parts.obj.visible = r < 170 && !(V.base && e.rk < 0.5);
        if (V.base && !t.anim && e.rk === 1 && r > 33 * A) this._floor("ground", true);   // ude igen: tilbage til hele huset e.clouds.forEach((g) => { g.visible = false; });
        const day = e.day == null ? 1 : e.day, nightMap = lerp(0.3, 0.72, far); V.tint.setRGB(lerp(nightMap * 0.75, 1, day), lerp(nightMap * 0.85, 1, day), lerp(nightMap * 1.15, 1, day));
        // kortfliser
        if ((V.frame++ & 7) === 0) {
          const h = Math.min(1100, this._wrap.clientHeight * Math.min(1.5, devicePixelRatio || 1)), z = clamp(Math.round(Math.log2(V.C / (0.69 * r) * h / 256 - 0) - 0.2), 4, 19), [E, S] = this._inv(t.cx, t.cz);
          V.z = z; V.sat.update(z, E, S);
        }
        if (V.houses) V.houses.visible = r < 2500;
        const sm = t.renderer.shadowMap; sm.autoUpdate = false; if (r < 600 && (V.frame % 6 === 0 || (e.rk !== e.rtarget) || (V.sim && V.sim.play))) sm.needsUpdate = true;
        this._tickClouds(dt, r, day); this._tickCar(r, day); this._tickFlow(dt, r); this._tickFx(dt, r, day); this._tickRadar(dt, r); this._tickPlanes(r);
        if (V.sim && V.sim.play) { V.sim.h = (V.sim.h + dt * 1.6) % 24; this._simApply(); }
      }

      /* ---------- styring ---------- */
      _bindControls() {
        const t = this._three, el = this._threeEl, P = t.pointers; let last = 0, tap = null;
        const setR = (r) => { this._V.wr = clamp(r, 2.5, 1.6e6); };
        el.onpointerdown = (ev) => { el.setPointerCapture(ev.pointerId); P.set(ev.pointerId, [ev.clientX, ev.clientY]); last = 0; tap = P.size === 1 ? { id: ev.pointerId, x: ev.clientX, y: ev.clientY } : null; if (t.anim) { t.anim = null; this._V.wr = t.cam.r; } };
        el.onpointermove = (ev) => {
          if (!P.has(ev.pointerId)) return; const V = this._V;
          if (tap && Math.abs(ev.clientX - tap.x) + Math.abs(ev.clientY - tap.y) > 7) tap = null;
          const prev = P.get(ev.pointerId), dx = ev.clientX - prev[0], dy = ev.clientY - prev[1]; P.set(ev.pointerId, [ev.clientX, ev.clientY]);
          if (P.size === 1) {
            if (t.cam.r > 1500) {   // langt ude: træk kortet
              const k = 0.69 * t.cam.r / this._wrap.clientHeight, th = t.cam.theta, f = k / Math.max(0.5, Math.cos(t.cam.phi));
              t.cx -= Math.cos(th) * dx * k + Math.sin(th) * dy * f; t.cz -= -Math.sin(th) * dx * k + Math.cos(th) * dy * f;
            } else { V.wtheta -= dx * 0.008; V.wphi = clamp(V.wphi - dy * 0.006, 0.12, 1.4); }
          } else if (P.size === 2) {
            const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
            if (last) setR(V.wr * Math.pow(last / d, V.wr > 90 ? 2.1 : 1.3)); last = d;
          }
        };
        const up = (ev) => {
          const was = tap && tap.id === ev.pointerId && ev.type === "pointerup"; P.delete(ev.pointerId); last = 0; tap = null;
          if (!was) return; const r = t.cam.r;
          if (r > 900) { const q = this._floorAt(ev); if (q) this._go(r / 4, r / 4 > 1500 ? [q.x, q.z] : null); }
          else if (this._roofShut()) this._go(23 * this._V.A); else this._focusRoom(this._roomAt(ev));
        };
        el.onpointerup = up; el.onpointercancel = up;
        el.onwheel = (ev) => { ev.preventDefault(); if (t.anim) { t.anim = null; this._V.wr = t.cam.r; } setR(this._V.wr * Math.exp(clamp(ev.deltaY, -120, 120) * (this._V.wr > 90 ? 0.0035 : 0.0016))); };
      }
      _go(r, c) {   // flyv til en afstand; logaritmisk, så turen føles jævn hele vejen
        const V = this._V, t = this._three, [W, D] = this._config.scene.size; if (!t) return;
        if (t.focus != null) { t.focus = null; this._roomFx(null, true); t.fxk = 0; this._roomBack(); }
        const a = { l: Math.log(t.cam.r), x: t.cx, z: t.cz, p: V.wphi }, b = { l: Math.log(r), x: c ? c[0] : W / 2, z: c ? c[1] : D / 2, p: r < 30 * (V.A || 1) ? 0.8 : r < 130 ? 0.98 : 0.85 };
        const dur = 700 + 330 * Math.abs(b.l - a.l), t0 = performance.now(), tok = t.anim = { own: 1 };
        const step = (now) => {
          if (V.dead || t.anim !== tok) return; const k = clamp((now - t0) / dur, 0, 1), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, l = lerp(a.l, b.l, e);
          t.cam.r = Math.exp(l); V.wphi = lerp(a.p, b.p, e); const u = Math.abs(b.l - a.l) > 0.05 ? (Math.exp(l) - Math.exp(a.l)) / (Math.exp(b.l) - Math.exp(a.l)) : e; t.cx = lerp(a.x, b.x, u); t.cz = lerp(a.z, b.z, u);
          if (k < 1) requestAnimationFrame(step); else { t.anim = null; V.wr = r; }
        };
        requestAnimationFrame(step);
      }

      /* ---------- nabohuse fra OpenStreetMap med taget fra satellitbilledet ---------- */
      async _neighbours() {
        const V = this._V, o = this._config.verden, T = V.T, key = "hjem-verden-huse";
        let L = null; try { const j = JSON.parse(localStorage.getItem(key)); if (j && Date.now() - j.t < 30 * 864e5) L = j.L; } catch (_) {}
        if (!L) {
          const r = await fetch("https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(`[out:json][timeout:20];way[building](around:165,${o.lat.toFixed(4)},${o.lon.toFixed(4)});out geom;`));
          L = (await r.json()).elements.map((w) => ({ g: w.geometry.map((p) => [+p.lat.toFixed(6), +p.lon.toFixed(6)]), l: +(w.tags || {})["building:levels"] || 0 }));
          try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), L })); } catch (_) {}
        }
        const z = 19, n = 2 ** z, N = 8, x0 = Math.round(V.X0 * n) - N / 2, y0 = Math.round(V.Y0 * n) - N / 2, cv = document.createElement("canvas"); cv.width = cv.height = N * 256; const q = cv.getContext("2d");
        const jobs = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) jobs.push(img(URL_SAT(z, x0 + i, y0 + j)).then((im) => q.drawImage(im, i * 256, j * 256)).catch(() => {}));
        await Promise.all(jobs); if (V.dead) return;
        const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8; const s = V.C / n, ex = (x0 / n - V.X0) * V.C, ey = (y0 / n - V.Y0) * V.C;
        const roof = new T.MeshStandardMaterial({ map: tx, roughness: 0.95, side: T.DoubleSide, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.28 });
        const walls = ["#c9bda6", "#a9745c", "#d9d4c8", "#b98f6d", "#9c9a94"].map((c) => new T.MeshStandardMaterial({ color: c, roughness: 0.95, side: T.DoubleSide }));
        const G = V.houses = new T.Group(); V.map.add(G);
        const acc = new Map(), tri = (a, m) => { const l = acc.get(m) || []; for (const x of a) l.push(x); acc.set(m, l); }, flush = (a, m) => { const g = new T.BufferGeometry(), uv = []; for (let i = 0; i < a.length; i += 3) uv.push((a[i] + V.so[0] - ex) / (N * s), 1 - (a[i + 2] + V.so[1] - ey) / (N * s)); g.setAttribute("position", new T.Float32BufferAttribute(a, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); const h = new T.Mesh(g, m); h.castShadow = h.receiveShadow = true; G.add(h); };
        const plot = this._config.roof.plot && this._config.roof.plot.rect, c = Math.cos(V.F), sn = Math.sin(V.F);
        L.forEach((b, bi) => {
          let P = b.g.slice(0, -1).map(([la, lo]) => [(mercX(lo) - V.X0) * V.C, (mercY(la) - V.Y0) * V.C]);
          P = P.filter((p, i) => { const a = P[(i + P.length - 1) % P.length], d = P[(i + 1) % P.length], cr = Math.abs((p[0] - a[0]) * (d[1] - p[1]) - (p[1] - a[1]) * (d[0] - p[0])); return cr > 0.03 * Math.hypot(p[0] - a[0], p[1] - a[1]) * Math.hypot(d[0] - p[0], d[1] - p[1]); });
          if (P.length < 3) return;
          const mx = P.reduce((k, p) => k + p[0], 0) / P.length, my = P.reduce((k, p) => k + p[1], 0) / P.length, u = mx * c - my * sn, v = mx * sn + my * c;
          if (plot && u > plot[0] + 1.5 && u < plot[2] - 1.5 && v > plot[1] && v < plot[3]) return;   // egne bygninger er allerede med
          if (Math.max(Math.abs(mx), Math.abs(my)) > 165) return;
          let ar = 0; P.forEach((p, i) => { const d = P[(i + 1) % P.length]; ar += p[0] * d[1] - d[0] * p[1]; }); ar = Math.abs(ar / 2);
          const h = b.l > 1 ? 2.7 * b.l : ar < 32 ? 2.2 : 2.7, wm = walls[(bi * 7 + P.length) % walls.length], w = [], rf = [];
          P.forEach((p, i) => { const d = P[(i + 1) % P.length]; w.push(p[0], 0, p[1], d[0], 0, d[1], d[0], h, d[1], p[0], 0, p[1], d[0], h, d[1], p[0], h, p[1]); });
          const len = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]);
          if (P.length === 4 && ar > 32) {   // sadeltag langs den lange side
            const q4 = len(0, 1) >= len(1, 2) ? P : [P[1], P[2], P[3], P[0]], md = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], a = md(q4[0], q4[3]), d = md(q4[1], q4[2]), y = h + Math.min(3.2, Math.min(len(0, 1), len(1, 2)) * 0.25);
            const A = [a[0], y, a[1]], B = [d[0], y, d[1]], p = (i) => [q4[i][0], h, q4[i][1]];
            rf.push(...p(0), ...p(1), ...B, ...p(0), ...B, ...A, ...p(3), ...A, ...B, ...p(3), ...B, ...p(2)); w.push(...p(0), ...A, ...p(3), ...p(1), ...p(2), ...B);
          } else T.ShapeUtils.triangulateShape(P.map((p) => new T.Vector2(p[0], p[1])), []).forEach((f) => f.forEach((i) => rf.push(P[i][0], h, P[i][1])));
          tri(w, wm); tri(rf, roof);
        });
        acc.forEach((a, m) => flush(a, m));   // alle huse samles i få stykker, så telefonen har mindre at tegne
      }

      /* navne på byerne omkring huset (OpenStreetMap) ud over den faste liste */
      async _towns() {
        const V = this._V, o = this._config.verden, key = "hjem-verden-byer"; V.towns = BYER.map((b) => ({ n: b[0], la: b[1], lo: b[2], k: b[3] })); let L = null;
        try { const j = JSON.parse(localStorage.getItem(key)); if (j && Date.now() - j.t < 90 * 864e5) L = j.L; } catch (_) {}
        if (!L) {
          await new Promise((ok) => setTimeout(ok, 4000));
          const r = await fetch("https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(`[out:json][timeout:20];node[place~"^(town|village|hamlet)$"](around:26000,${o.lat.toFixed(2)},${o.lon.toFixed(2)});out;`));
          L = (await r.json()).elements.filter((e) => e.tags && e.tags.name).map((e) => ({ n: e.tags.name, la: +e.lat.toFixed(4), lo: +e.lon.toFixed(4), k: e.tags.place === "town" ? 4 : e.tags.place === "village" ? 5 : 6 }));
          try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), L })); } catch (_) {}
        }
        if (V.dead) return; const has = new Set(V.towns.map((b) => b.n)); V.towns = V.towns.concat(L.filter((b) => !has.has(b.n))).sort((a, b) => a.k - b.k);
      }

      /* ---------- bilen: holder i carporten, kører ud på vejen og bakker ind igen ---------- */
      _car() {
        const V = this._V, T = V.T, [W, D] = this._config.scene.size, g = new T.Group(), P = (x, y) => new T.Vector2(x, y);
        const M = (o) => new T.MeshStandardMaterial(o), lak = M({ color: 0x2a2e36, roughness: 0.3, metalness: 0.05, emissive: 0x0b0d11 }), rude = M({ color: 0x6d8296, roughness: 0.1, metalness: 0.05, emissive: 0x10161c }), sort = M({ color: 0x0b0b0c, roughness: 0.9 }), faelg = M({ color: 0xc4c8ce, roughness: 0.4 });
        const pro = (pts, w, m) => { const q = new T.ExtrudeGeometry(new T.Shape(pts), { depth: w - 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 }); q.translate(0, 0, -(w - 0.12) / 2); q.rotateY(-Math.PI / 2); const k = new T.Mesh(q, m); k.castShadow = k.receiveShadow = true; g.add(k); return k; };
        // mål i meter fra databladet: 4,355 lang, 1,805 bred, 1,545 høj, 2,70 mellem hjulene, 0,16 fri af jorden
        const boks = (m, w, h, l, x, y, z) => { const k = new T.Mesh(new T.BoxGeometry(w, h, l), m); k.position.set(x, y, z); k.castShadow = true; g.add(k); return k; };
        const plast = M({ color: 0x17181a, roughness: 0.85 }), krom = M({ color: 0xc9ced4, roughness: 0.3 });
        pro([P(-2.0, 0.24), P(-2.1, 0.42), P(-2.12, 0.78), P(-2.02, 0.98), P(-1.2, 1.0), P(0.95, 0.99), P(1.45, 0.93), P(1.85, 0.83), P(2.08, 0.68), P(2.12, 0.45), P(2.02, 0.24)], 1.76, lak);
        pro([P(-1.98, 0.99), P(-1.72, 1.36), P(-1.42, 1.44), P(-0.5, 1.46), P(0.08, 1.42), P(0.98, 0.98)], 1.46, rude);
        pro([P(-1.86, 1.42), P(-1.6, 1.47), P(-0.55, 1.49), P(0.1, 1.45), P(-0.1, 1.41), P(-1.6, 1.4)], 1.36, lak);
        boks(plast, 1.8, 0.13, 2.0, 0, 0.27, -0.04);
        [-1, 1].forEach((q) => { boks(krom, 0.04, 0.035, 1.75, q * 0.62, 1.545, -0.75); boks(lak, 0.2, 0.13, 0.12, q * 0.95, 1.04, 0.72); boks(plast, 0.02, 0.4, 0.07, q * 0.775, 1.2, -0.38); boks(plast, 0.02, 0.012, 1.9, q * 0.9, 0.72, -0.05); });
        V.wheels = []; [[-0.8, 1.31], [0.8, 1.31], [-0.8, -1.39], [0.8, -1.39]].forEach(([x, z]) => { const ark = new T.Mesh(new T.CylinderGeometry(0.4, 0.4, 0.03, 26).rotateZ(Math.PI / 2), plast); ark.position.set(Math.sign(x) * 0.892, 0.36, z); g.add(ark); const h = new T.Group(); h.position.set(x, 0.327, z); const a = new T.Mesh(new T.CylinderGeometry(0.327, 0.327, 0.23, 24).rotateZ(Math.PI / 2), sort), b = new T.Mesh(new T.CylinderGeometry(0.205, 0.205, 0.25, 5).rotateZ(Math.PI / 2), faelg); a.castShadow = true; h.add(a, b); g.add(h); V.wheels.push(h); });
        const lys = (x, y, z, w, h, c) => { const m = new T.Mesh(new T.BoxGeometry(w, h, 0.05), new T.MeshBasicMaterial({ color: c, transparent: true })); m.position.set(x, y, z); g.add(m); return m; };
        V.carL = { for: [lys(-0.64, 0.74, 2.13, 0.38, 0.11, 0xfff6dc), lys(0.64, 0.74, 2.13, 0.38, 0.11, 0xfff6dc)], bag: [lys(-0.66, 0.84, -2.17, 0.36, 0.15, 0xff2a1c), lys(0.66, 0.84, -2.17, 0.36, 0.15, 0xff2a1c)], bak: [lys(-0.42, 0.6, -2.18, 0.16, 0.08, 0xffffff), lys(0.42, 0.6, -2.18, 0.16, 0.08, 0xffffff)] };
        const cv = document.createElement("canvas"); cv.width = 64; cv.height = 128; const q = cv.getContext("2d"), gr = q.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, "rgba(255,240,200,.75)"); gr.addColorStop(1, "rgba(255,240,200,0)"); q.fillStyle = gr; q.beginPath(); q.moveTo(22, 128); q.lineTo(42, 128); q.lineTo(64, 0); q.lineTo(0, 0); q.fill();
        V.beam = new T.Mesh(new T.PlaneGeometry(5, 9).rotateX(-Math.PI / 2).rotateY(Math.PI), new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false })); V.beam.position.set(0, 0.08, 6.6); g.add(V.beam);
        const sk = new T.Mesh(new T.PlaneGeometry(2.1, 4.6).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false })); sk.position.y = 0.02; g.add(sk);
        g.scale.setScalar(1.06); this._three.scene.add(g); V.car = g;
        const c = (L) => new T.CatmullRomCurve3(L.map(([u, v]) => new T.Vector3(W / 2 + u * V.sx, 0, D / 2 + v * V.sz)), false, "centripetal"), o = this._config.verden.car || {};
        V.cw = { ud: c(o.ud || [[4.9, 7.4], [4.75, 10], [4.2, 14], [4.1, 20], [4.3, 24.6], [6.8, 28.6], [12, 29.6], [36, 29.8]]), forbi: c([[36, 28.2], [12, 28.1], [2, 28.2], [-5.5, 28.6]]), bak: c([[-5.5, 28.6], [0.4, 28.2], [3.4, 26], [4.1, 21.5], [4.2, 14], [4.75, 10], [4.9, 7.4]]) };
        V.cs = { hjemme: true, tur: null };
      }
      _carPut(k, u, bak) {
        const V = this._V, C = V.cw[k], e = clamp(u, 0, 1), p = C.getPointAt(e), t = C.getTangentAt(e); V.car.position.set(p.x, 0, p.z); V.car.rotation.y = Math.atan2(t.x, t.z) + (bak ? Math.PI : 0);
        const d = e * C.getLength() * (bak ? -1 : 1); V.wheels.forEach((w) => { w.rotation.x = d / 0.347; });
      }
      _tickCar(r, day) {
        const V = this._V, c = V.cs, near = r < 500; let bak = false, on = false, br = false;
        if (c.tur) {
          const t = V.tm - c.tur.t0; on = true;
          if (c.tur.k === "ud") { const n = 9; if (t < 1) { this._carPut("ud", 0); br = t > 0; } else { const x = Math.min(1, (t - 1) / n); this._carPut("ud", x * x * (1.6 - 0.6 * x)); } if (t > n + 1) { c.tur = null; } }
          else { if (t < 4.5) { const x = clamp(t / 4.5, 0, 1); this._carPut("forbi", 1 - (1 - x) ** 2); br = x > 0.6; } else if (t < 5.2) { this._carPut("bak", 0, true); bak = true; } else { const x = Math.min(1, (t - 5.2) / 7); bak = true; this._carPut("bak", smooth(0, 1, x), true); br = x > 0.85; if (x >= 1 && t > 13) c.tur = null; } }
          if (!c.tur && c.foer) { const f = c.foer; c.foer = null; c.tilb = setTimeout(() => { if (!V.dead && !c.tur) { V.wr = f.r; V.wtheta = f.theta; V.wphi = f.phi; } }, 1500); }
          if (!c.tur && c.efter) { const f = c.efter; c.efter = null; f(); }
        } else if (c.hjemme) this._carPut("ud", 0);
        V.car.visible = near && (!!c.tur || c.hjemme); if (!V.car.visible) return;
        const nat = 1 - smooth(0.2, 0.7, day); V.carL.for.forEach((m) => { m.material.opacity = on ? 1 : 0.25; }); V.carL.bag.forEach((m) => { m.material.opacity = br ? 1 : on ? 0.75 : 0.4; }); V.carL.bak.forEach((m) => { m.visible = bak; }); V.beam.visible = on; V.beam.material.opacity = 0.12 + nat * 0.75;
      }
      /* hold øje med sensoren; ture, der skete, mens siden var lukket, vises én gang, når man kommer ind */
      _carWatch() {
        const V = this._V, s = this._hass.states[this._config.verden.car_sensor || "binary_sensor.bil_i_carporten"], c = V.cs; if (!s || !/^(on|off)$/.test(s.state)) return;
        const a = s.attributes, k = a.seneste, ts = k && a["sidst_" + k] ? Date.parse(a["sidst_" + k]) : 0; if (!c.tur) c.hjemme = s.state === "on"; if (!ts) return;
        let set = 0; try { set = +localStorage.getItem("hjem-verden-bil") || 0; } catch (_) {}
        if (ts <= set || c.vist === ts) return; c.vist = ts; try { localStorage.setItem("hjem-verden-bil", ts); } catch (_) {}
        if (Date.now() - ts < 864e5 && !V.base) setTimeout(() => { if (!V.dead) this._carShow(k, ts); }, 1200);
      }
      _carShow(k, ts) {   // kør turen i 3D og vis filmen fra kameraet ved siden af
        const V = this._V, c = V.cs, s = this._hass.states[this._config.verden.car_sensor || "binary_sensor.bil_i_carporten"]; if (V.base) return;
        const t = this._three; if (t.focus != null) this._focusRoom(-1); t.anim = null; t.focus = null;
        if (!c.foer) c.foer = { r: this._roofShut() && t.cam.r < 400 ? V.wr : 64 * V.A, theta: V.wtheta, phi: V.wphi };
        V.wr = 36 * V.A; V.wtheta = 0.42; V.wphi = 0.98; clearTimeout(c.tilb);
        c.hjemme = true; c.tur = { k, t0: V.tm + 1.2, foelg: true }; if (k === "ud") c.efter = () => { c.hjemme = false; setTimeout(() => { c.hjemme = !s || s.state !== "off"; }, 4000); }; this._carPop(k, ts);
      }
      _carPop(k, ts) {
        const U = this._V.ui, d = ts ? new Date(ts - this._homeOffset()) : null, n = this._homeNow(), dag = d && d.toDateString() !== n.toDateString() ? ` ${d.getDate()}/${d.getMonth() + 1}` : "";
        U.pop.hidden = false; U.pop.innerHTML = `<div class="vf"><video muted playsinline autoplay></video><span>${ts ? "Henter filmen…" : "Sådan ser det ud, når bilen kører " + k}</span></div><div class="pt"><ha-icon icon="mdi:car-side"></ha-icon><b>Bilen kører ${k}</b><small>${d ? hhmm(d) + dag : "prøve"}</small><button title="Luk"><ha-icon icon="mdi:close"></ha-icon></button></div>`;
        const v = U.pop.querySelector("video"), m = U.pop.querySelector("span"), luk = () => { clearTimeout(U.popT); v.pause(); v.removeAttribute("src"); v.load(); U.pop.hidden = true; }; U.pop.querySelector("button").onclick = luk; clearTimeout(U.popT); U.popT = setTimeout(luk, 60000);
        v.onclick = () => { if (v.requestFullscreen) v.requestFullscreen(); else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); };
        if (!ts) { v.remove(); return; }
        this._carClip(ts).then(({ url, at }) => { v.src = url; v.onloadedmetadata = () => { v.currentTime = Math.max(0, at); v.play().catch(() => {}); }; v.onseeked = () => { m.textContent = ""; }; v.onerror = () => { m.textContent = "Filmen kunne ikke afspilles her"; }; }).catch((e) => { m.textContent = e.message; });
      }
      async _carClip(ts) {   // find det rigtige klip i kameraets egne optagelser på Reolink-hubben
        const H = this._hass, B = (id) => H.callWS({ type: "media_source/browse_media", media_content_id: id }), nm = (this._config.verden.car_camera || "Carport").toLowerCase(), t = new Date(ts - this._homeOffset());
        const cam = (await B("media-source://reolink")).children.find((c) => c.title.toLowerCase() === nm); if (!cam) throw new Error("Fandt ikke kameraet");
        const res = (await B(cam.media_content_id)).children[0], days = await B(res.media_content_id), day = days.children.find((c) => { const [y, m, d] = c.title.split("/").map(Number); return y === t.getFullYear() && m === t.getMonth() + 1 && d === t.getDate(); }); if (!day) throw new Error("Ingen optagelse fra den dag");
        const sec = t.getHours() * 3600 + t.getMinutes() * 60 + t.getSeconds(), L = (await B(day.media_content_id)).children.filter((c) => c.can_play).map((c) => { const m = c.title.match(/^(\d+):(\d+):(\d+)\s+(\d+):(\d+):(\d+)/); return m && { c, a: +m[1] * 3600 + +m[2] * 60 + +m[3], l: +m[4] * 3600 + +m[5] * 60 + +m[6] }; }).filter(Boolean);
        const start = sec - 14, hit = L.find((x) => start >= x.a && start < x.a + x.l) || L.find((x) => sec >= x.a - 2 && sec <= x.a + x.l + 2); if (!hit) throw new Error("Optagelsen er ikke klar endnu");
        const u = await H.callWS({ type: "media_source/resolve_media", media_content_id: hit.c.media_content_id }); return { url: H.hassUrl(u.url), at: start - hit.a };
      }

      /* ---------- skyer, man flyver igennem ---------- */
      _clouds() {
        const V = this._V, T = V.T, cv = document.createElement("canvas"); cv.width = cv.height = 256; const q = cv.getContext("2d");
        for (let i = 0; i < 46; i++) { const a = Math.random() * 6.28, d = Math.random() ** 0.7 * 78, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d * 0.7, r = 18 + Math.random() * 36, g = q.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(255,255,255,.3)"); g.addColorStop(1, "rgba(255,255,255,0)"); q.fillStyle = g; q.fillRect(0, 0, 256, 256); }
        const tx = new T.CanvasTexture(cv); V.cl = [];
        for (let i = 0; i < 44; i++) {
          const s = new T.Sprite(new T.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, depthTest: false, fog: false, rotation: Math.random() * 6.28 })), y = 320 + Math.random() ** 1.4 * 2300, w = 500 + y * 0.55 + Math.random() * 500;
          s.scale.set(w * 1.5, w, 1); s.position.set((Math.random() - 0.5) * (1800 + y * 3), y, (Math.random() - 0.5) * (1800 + y * 3)); s.renderOrder = 70; s.userData.k = 0.55 + Math.random() * 0.45; this._three.scene.add(s); V.cl.push(s);
        }
      }
      _tickClouds(dt, r, day) {
        const V = this._V, w = this._wx(), a = w ? w.attributes : {}, cover = clamp((a.cloud_coverage ?? 50) / 100, 0.12, 1), k = smoothLog(260, 900, r) * (1 - smoothLog(2200, 9500, r)) * (0.35 + 0.65 * cover), v = (+a.wind_speed || 10) / 3.6 * 3, b = ((+a.wind_bearing || 0) + 180) * D2R;
        const yc = r * Math.cos(this._three.cam.phi), l = lerp(0.32, 1, day);
        V.cl.forEach((s) => { s.visible = k > 0.01; if (!s.visible) return; s.position.x += Math.sin(b) * v * dt; s.position.z -= Math.cos(b) * v * dt; if (Math.abs(s.position.x) > 5000) s.position.x *= -0.98; if (Math.abs(s.position.z) > 5000) s.position.z *= -0.98; s.material.opacity = k * s.userData.k * smooth(0, 260, Math.abs(yc - s.position.y)) * (s.position.y < yc ? 1 : 0); s.material.color.setRGB(l, l, l * 1.03); });
      }

      /* ---------- strøm: en ledning fra vejen til huset med prikker, der løber efter forbruget ---------- */
      _flow() {
        const V = this._V, T = V.T, [W, D] = this._config.scene.size, X = (u) => W / 2 + u * V.sx, Z = (v) => D / 2 + v * V.sz, g = V.flow = new T.Group();
        // stikledning: [u,v] på grunden fra vejen til måleren, derfra ind gennem væggen til gruppetavlen (scenens x,y,z)
        const F = (V.base ? this._config.verden.flow_base : this._config.verden.flow) || { path: [[0, 26], [0, 4.6]], meter: [W / 2, 1.2, D + 0.4], board: [W / 2, 1.2, D / 2] };
        const pts = F.path.map(([u, v]) => new T.Vector3(X(u), 0.22, Z(v))), M = new T.Vector3(...F.meter), B = new T.Vector3(...F.board); pts.push(new T.Vector3(M.x, 0.22, M.z), M);
        const line = (P, rad) => { const c = new T.CurvePath(); let a = P[0]; for (let i = 1; i < P.length - 1; i++) { const p = P[i], q = P[i + 1], l = Math.min(rad, a.distanceTo(p) * 0.45, p.distanceTo(q) * 0.45), e = p.clone().lerp(a, l / a.distanceTo(p)), f = p.clone().lerp(q, l / p.distanceTo(q)); c.add(new T.LineCurve3(a, e)); c.add(new T.QuadraticBezierCurve3(e, p, f)); a = f; } c.add(new T.LineCurve3(a, P[P.length - 1])); return c; };
        const cu = V.curve = line(pts, 1.4), ci = V.curveIn = line([M, new T.Vector3(B.x, M.y, M.z), B], 0.3); V.flowLen = [cu.getLength(), ci.getLength()]; V.meter = M; V.board = B;
        V.xm = new T.MeshBasicMaterial({ color: 0x5df2b8, transparent: true, opacity: 0.55, fog: false, depthTest: false, depthWrite: false });   // inde i huset ses ledningen gennem taget
        const inner = new T.Mesh(new T.TubeGeometry(ci, 60, 0.07, 6), V.xm); inner.renderOrder = 80; g.add(inner);
        const ghost = new T.Mesh(new T.TubeGeometry(cu, 200, 0.06, 6), V.gm = V.xm.clone()); V.gm.opacity = 0.16; ghost.renderOrder = 79; g.add(ghost);
        V.fm = new T.MeshBasicMaterial({ color: 0x5df2b8, transparent: true, opacity: 0.5, fog: false }); g.add(new T.Mesh(new T.TubeGeometry(cu, 200, 0.09, 6), V.fm));
        V.fd = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, fog: false, depthTest: false }); V.dots = Array.from({ length: 16 }, (_, i) => { const m = new T.Mesh(new T.SphereGeometry(0.2, 10, 8), V.fd); m.userData.p = i / 16; m.renderOrder = 81; g.add(m); return m; });
        this._three.scene.add(g);
      }
      _tickFlow(dt, r) {
        const V = this._V, rk = this._three.env.rk, on = V.layers.strom && !(V.cs && V.cs.tur) && ((r > 29 * (V.A || 1) && r < 260 && rk > 0.6) || (V.base && rk < 0.4)); V.flow.visible = on; if (!on) return;
        const kw = V.kw || 0; V.dots.forEach((m) => { m.userData.p = (m.userData.p + dt * (1.2 + Math.min(kw, 8) * 1.7) / (V.flowLen[0] + V.flowLen[1])) % 1; const d = m.userData.p * (V.flowLen[0] + V.flowLen[1]); if (d < V.flowLen[0]) V.curve.getPointAt(d / V.flowLen[0], m.position); else V.curveIn.getPointAt(Math.min(1, (d - V.flowLen[0]) / V.flowLen[1]), m.position); m.scale.setScalar(0.8 + 0.25 * Math.sin(V.tm * 5 + m.userData.p * 9)); });
      }

      /* ---------- lys i vinduerne, når der er tændt i rummet ---------- */
      _windows() {
        const V = this._V, T = V.T, [W, D] = this._config.scene.size, S = this._config.scene; V.win = [];
        const cv = document.createElement("canvas"); cv.width = 64; cv.height = 48; const q = cv.getContext("2d"), g = q.createLinearGradient(0, 0, 0, 48); g.addColorStop(0, "#fff0c8"); g.addColorStop(1, "#ffa94a"); q.fillStyle = g; q.fillRect(0, 0, 64, 48); q.strokeStyle = "rgba(60,30,10,.55)"; q.lineWidth = 3; q.strokeRect(1, 1, 62, 46); const tx = new T.CanvasTexture(cv);
        (S.ports || []).filter((p) => p[8] === "blind").forEach(([x0, y0, x1, y1, h, , ent]) => {
          const south = (y0 + y1) / 2 > D / 2, mx = (x0 + x1) / 2, fl = S.floors.findIndex((f) => this._inPoly(mx, south ? y0 - 0.8 : y1 + 0.8, f.pts));
          const [wy, wh] = this._config.verden.window || [1.95, 0.95], m = new T.Mesh(new T.PlaneGeometry(x1 - x0, wh), new T.MeshBasicMaterial({ map: tx, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide, fog: false }));
          m.position.set(mx, wy, south ? D + 0.37 : -0.37); this._three.scene.add(m); V.win.push({ m, fl, ent, k: 0 });
        });
        V.warm = new T.PointLight(0xffb060, 0, 14, 1.6); V.warm.position.set(W * 0.2, 1.6, D + 2.2); this._three.scene.add(V.warm);
      }
      /* ringe omkring udekameraerne; de slår ud, når kameraet ser noget */
      _rings() {
        const V = this._V, T = V.T; V.rings = [];
        this._items.forEach((it, i) => { if (!/^camera\.(have|carport|ude)/.test(it.entity)) return; const [x, z] = this._toWorld(it), m = new T.Mesh(new T.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffa62b, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false })), base = it.entity.replace(/^camera\./, "").replace(/_(sub|main|fluent|clear)$/, ""); m.position.set(x, 0.06, z); this._three.scene.add(m); V.rings.push({ m, x, z, it, base }); });
        const id = this._config.verden.car_camera_entity || "camera.carport_sub"; if (this._hass.states[id] && !V.rings.some((R) => R.it.entity === id)) { const [W, D] = this._config.scene.size, x = W / 2 + 6.4 * V.sx, z = D / 2 + 4.9 * V.sz, m = new T.Mesh(new T.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffa62b, transparent: true, depthWrite: false, side: T.DoubleSide, fog: false })); m.position.set(x, 0.06, z); this._three.scene.add(m); V.rings.push({ m, x, z, it: { entity: id }, base: "carport" }); }
      }
      /* noder fra højttalere, varme fra varmepumpen */
      _emitters() {
        const V = this._V, T = V.T, mk = (f) => { const c = document.createElement("canvas"); c.width = c.height = 64; f(c.getContext("2d")); return new T.CanvasTexture(c); };
        const note = mk((q) => { q.fillStyle = "#7dffcf"; q.font = "bold 52px system-ui,sans-serif"; q.textAlign = "center"; q.shadowColor = "#1ed760"; q.shadowBlur = 10; q.fillText("♪", 32, 50); });
        const puff = mk((q) => { const g = q.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,.9)"); g.addColorStop(1, "rgba(255,255,255,0)"); q.fillStyle = g; q.fillRect(0, 0, 64, 64); });
        V.em = []; const seen = new Set();
        this._items.forEach((it) => {
          const d = it.entity.split(".")[0]; if ((d !== "media_player" && d !== "climate") || seen.has(it.entity)) return; seen.add(it.entity);
          const [x, z] = this._toWorld(it), g = new T.Group(); g.position.set(x, (typeof it.z === "number" ? it.z : 1) + 0.1, z);
          const n = d === "climate" ? 12 : 4, P = Array.from({ length: n }, (_, i) => { const s = new T.Sprite(new T.SpriteMaterial({ map: d === "climate" ? puff : note, transparent: true, depthWrite: false })); s.userData.p = i / n; s.userData.a = Math.random() * 6.28; g.add(s); return s; });
          g.visible = false; this._three.scene.add(g); V.em.push({ g, P, d, id: it.entity });
        });
      }
      _tickFx(dt, r, day) {
        const V = this._V, H = this._hass, S = H.states, t = this._three, rk = t.env.rk, night = 1 - smooth(0.15, 0.6, day), near = r < 420;
        let lit = 0;
        V.win.forEach((w) => { const on = V.litRooms && V.litRooms.has(w.fl) && !(S[w.ent] && S[w.ent].state === "closed") ? 1 : 0; w.k += (on - w.k) * Math.min(1, dt * 3); lit += w.k; w.m.material.opacity = w.k * night * 0.85 * rk; w.m.visible = near && w.m.material.opacity > 0.01; });
        V.warm.intensity = night * rk * Math.min(1, lit / 2) * 9;
        const cam = r < 420 && rk > 0.5;
        V.rings.forEach((R, i) => { const hot = R.hot; R.m.visible = cam && (V.layers.kamera || !!hot); if (!R.m.visible) return; const p = (V.tm * (hot ? 0.9 : 0.35) + i * 0.3) % 1; R.m.scale.setScalar(0.6 + p * (hot ? 5 : 3)); R.m.material.color.set(hot ? 0xff5a3c : 0xffa62b); R.m.material.opacity = (1 - p) * 0.8; });
        V.em.forEach((E) => {
          const s = S[E.id]; let on = false, col = 0xffffff;
          if (s && E.d === "media_player") on = s.state === "playing";
          else if (s) { const a = s.attributes.hvac_action; on = a ? /heat|cool|dry|fan/.test(a) : /^(heat|cool|dry|fan_only)$/.test(s.state); col = /cool|dry/.test(a || s.state) ? 0x6fc6ff : 0xff9a4a; }
          E.g.visible = on && rk < 0.5; if (!E.g.visible) return;
          E.P.forEach((q) => { const u = q.userData; u.p += dt * (E.d === "climate" ? 0.45 : 0.32); if (u.p > 1) { u.p -= 1; u.a = Math.random() * 6.28; } const f = u.p;
            if (E.d === "climate") { q.position.set(Math.cos(u.a) * f * 1.3, -f * 0.7, Math.abs(Math.sin(u.a)) * f * 1.6); q.scale.setScalar(0.18 + f * 0.5); q.material.color.set(col); q.material.opacity = Math.sin(f * Math.PI) * 0.35; }
            else { q.position.set(Math.sin(u.a + f * 5) * 0.28, f * 1.5, Math.cos(u.a) * 0.2); q.scale.setScalar(0.34); q.material.opacity = Math.sin(f * Math.PI); } });
        });
        V.arc.visible = !!V.sim && rk > 0.5 && r < 420;
      }

      /* ---------- solens bane og en dag i hurtig gengivelse ---------- */
      _dir(az, el) { const V = this._V, E = Math.sin(az * D2R) * Math.cos(el * D2R), N = Math.cos(az * D2R) * Math.cos(el * D2R), c = Math.cos(V.F), s = Math.sin(V.F); return [E * c + N * s, Math.sin(el * D2R), E * s - N * c]; }
      _sunArc() {
        const V = this._V, T = V.T; V.arc = new T.Group(); V.arc.visible = false; V.line = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({ color: 0xffb52e, dashSize: 1.2, gapSize: 0.8, transparent: true, opacity: 0.8, fog: false })); V.ball = new T.Mesh(new T.SphereGeometry(1.1, 20, 14), new T.MeshBasicMaterial({ color: 0xffc64d, fog: false })); V.arc.add(V.line, V.ball); this._three.scene.add(V.arc);
      }
      _simDate(h) { const d = new Date(); d.setHours(0, 0, 0, 0); const o = this._homeOffset(); return d.getTime() + o + h * 36e5; }
      _homeOffset() {   // forskel mellem husets tidszone og enhedens, så kurven passer, når man er ude at rejse
        const tz = this._hass.config && this._hass.config.time_zone; if (!tz) return 0; const n = new Date(); n.setMilliseconds(0);
        const f = new Date(n.toLocaleString("en-US", { timeZone: tz })), g = new Date(n.toLocaleString("en-US")); return Math.round((g - f) / 6e4) * 6e4;
      }
      _homeNow() { return new Date(Date.now() - this._homeOffset()); }
      _simApply() {
        const V = this._V, o = this._config.verden, [W, D] = this._config.scene.size; if (!V.sim) return;
        const s = sunAt(this._simDate(V.sim.h), o.lat, o.lon); V.sim.sun = s; this._envUpdate();
        const pts = []; for (let h = 0; h <= 24; h += 0.25) { const a = sunAt(this._simDate(h), o.lat, o.lon); if (a.elevation > -1) { const d = this._dir(a.azimuth, Math.max(0, a.elevation)); pts.push(new V.T.Vector3(W / 2 + d[0] * 36, d[1] * 36 + 0.5, D / 2 + d[2] * 36)); } }
        V.line.geometry.dispose(); V.line.geometry = new V.T.BufferGeometry().setFromPoints(pts); V.line.computeLineDistances(); const d = this._dir(s.azimuth, s.elevation); V.ball.visible = s.elevation > -1; V.ball.position.set(W / 2 + d[0] * 36, d[1] * 36 + 0.5, D / 2 + d[2] * 36);
        const U = V.ui; U.range.value = V.sim.h; U.time.textContent = p2(Math.floor(V.sim.h)) + ":" + p2(Math.floor(V.sim.h % 1 * 60)); U.play.setAttribute("icon", V.sim.play ? "mdi:pause" : "mdi:play");
      }
      _envUpdate() {
        const V = this._V, H = this._hass, e = this._three && this._three.env; if (!V || !H || !e) return super._envUpdate();
        const key = this._config.sun_entity || "sun.sun", s = V.sim && V.sim.sun ? V.sim.sun : H.states[key] && H.states[key].attributes;
        if (V.sim && V.sim.sun) { const st = Object.create(H.states, { [key]: { value: { state: "x", attributes: V.sim.sun } } }); this._hass = Object.create(H, { states: { value: st } }); }
        try { super._envUpdate(); } finally { this._hass = H; } V.hc = e.hemi.color.clone(); V.hg = e.hemi.groundColor.clone(); V.white = V.white || new V.T.Color(0xfff3e2);
        if (s && +s.elevation > -1) { const [W, D] = this._config.scene.size, d = this._dir(+s.azimuth, Math.max(4, +s.elevation)); e.sun.position.set(W / 2 + d[0] * 60, d[1] * 60, D / 2 + d[2] * 60); }
      }

      /* ---------- regnradar (RainViewer) ---------- */
      async _radar() {
        const V = this._V, T = V.T, j = await (await fetch("https://api.rainviewer.com/public/weather-maps.json")).json(); if (V.dead) return;
        const past = j.radar.past.filter((_, i, a) => (a.length - 1 - i) % 2 === 0), z = 7, n = 2 ** z, N = 4, x0 = Math.round(V.X0 * n) - 2, y0 = Math.round(V.Y0 * n) - 2;
        if (!V.rad) { const s = V.C / n * N, m = V.radM = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false })); m.scale.set(s, 1, s); m.position.set(((x0 + N / 2) / n - V.X0) * V.C, 0, ((y0 + N / 2) / n - V.Y0) * V.C); m.renderOrder = 30; m.visible = false; V.map.add(m); }
        const old = V.rad || []; V.rad = past.map((f) => old.find((o) => o.t === f.time) || { t: f.time, u: (i, k) => `${j.host}${f.path}/256/${z}/${x0 + i}/${y0 + k}/2/1_1.png` }); old.filter((o) => !V.rad.includes(o)).forEach((o) => o.tx && o.tx.dispose());
        V.ri = V.rad.length - 1; V.rt = 0; V.rplay = V.rplay ?? true; V.radT = Date.now(); V.radLoad = async () => { for (const f of [...V.rad].reverse()) { if (f.tx || f.busy) continue; f.busy = true; const c = document.createElement("canvas"); c.width = c.height = N * 256; const q = c.getContext("2d"), J = []; for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) J.push(img(f.u(i, k)).then((im) => q.drawImage(im, i * 256, k * 256)).catch(() => {})); await Promise.all(J); if (V.dead) return; f.tx = new T.CanvasTexture(c); f.tx.colorSpace = T.SRGBColorSpace; f.busy = false; } };
      }
      _tickRadar(dt, r) {
        const V = this._V; if (!V.rad) return; const k = smoothLog(9000, 30000, r); V.radM.visible = k > 0.01; if (!V.radM.visible) return;
        if (!V.rad.at(-1).tx) V.radLoad();
        if (V.rplay) { V.rt += dt; if (V.rt > (V.ri === V.rad.length - 1 ? 2.2 : 0.55)) { V.rt = 0; let i = V.ri; for (let n = 0; n < V.rad.length; n++) { i = (i + 1) % V.rad.length; if (V.rad[i].tx) break; } V.ri = i; } }
        const f = V.rad[V.ri]; if (f.tx && V.radM.material.map !== f.tx) { V.radM.material.map = f.tx; V.radM.material.needsUpdate = true; } V.radM.material.opacity = f.tx || V.radM.material.map ? 0.72 * k : 0;
      }

      /* ---------- fly ---------- */
      _planeData() {
        const V = this._V, S = this._hass.states, now = Date.now(), add = (a, at) => {
          if (!a || a.lat == null || !a.hex) return; const o = this._config.verden, la = (a.lat - o.lat) * 111, lo = (a.lon - o.lon) * 63; if (Math.hypot(la, lo) > 600) return;
          const old = V.planes.get(a.hex), t = at - (+a.seen_pos || 0) * 1000; if (old && old.t >= t) return;
          V.planes.set(a.hex, { ...(old || {}), a, t });
        };
        const L = S["sensor.fly_i_luften"], O = S["sensor.fly_over_huset"], H = S["sensor.fly_omkring_huset"];
        [L, H].forEach((q) => { if (q && q.attributes.aircraft) q.attributes.aircraft.forEach((a) => add(a, Date.parse(q.last_updated))); }); if (O) add(O.attributes, Date.parse(O.last_updated));
        V.planes.forEach((p, k) => { if (now - p.t > 6e5) { if (p.m) p.m.parent.remove(p.m); if (p.el) p.el.remove(); V.planes.delete(k); } });
      }
      _tickPlanes(r) {
        const V = this._V, T = V.T, now = Date.now(), vis = r > 2500 && r < 900000;
        if (!V.pg) { const s = new T.Shape(), pts = [[0, 1], [0.12, 0.7], [0.12, 0.25], [1, -0.25], [1, -0.42], [0.12, -0.15], [0.09, -0.65], [0.36, -0.86], [0.36, -1], [0, -0.88]]; s.moveTo(0, 1); pts.slice(1).forEach((p) => s.lineTo(...p)); pts.slice(1, -1).reverse().forEach((p) => s.lineTo(-p[0], p[1])); V.pg = new T.ShapeGeometry(s).rotateX(-Math.PI / 2); V.pm = new T.MeshBasicMaterial({ color: 0xffe08a, depthTest: false, transparent: true, side: T.DoubleSide, fog: false }); }
        V.planes.forEach((p) => {
          if (!p.m) { p.m = new T.Mesh(V.pg, V.pm); p.m.renderOrder = 90; V.map.add(p.m); }
          p.m.visible = vis; if (!vis) return; const a = p.a, dt = Math.min(400, (now - p.t) / 1000), d = (+a.gs || 0) * 0.5144 * dt, tr = (+a.track || +a.true_heading || 0) * D2R;
          p.m.position.set((mercX(a.lon) - V.X0) * V.C + Math.sin(tr) * d, r < 60000 ? Math.min(r * 0.4, (+a.alt_baro || 0) * 0.3048) : 0, (mercY(a.lat) - V.Y0) * V.C - Math.cos(tr) * d); p.m.rotation.y = -tr; p.m.scale.setScalar(r * 0.019);
        });
      }

      /* ---------- det, der ikke haster ---------- */
      _wx() { return this._hass.states[this._config.weather || "weather.forecast_hjem"]; }
      _slow() {
        const V = this._V, S = this._hass && this._hass.states; if (!V || !S || !V.ui) return; const o = this._config.verden, U = V.ui;
        const p = S[o.power], w = p ? parseFloat(p.state) : NaN; V.kw = isFinite(w) ? (p.attributes.unit_of_measurement === "kW" ? w : w / 1000) : 0;
        const pr = S[o.price] ? parseFloat(S[o.price].state) : NaN; V.price = pr; const col = !isFinite(pr) || pr < 1.5 ? 0x5df2b8 : pr < 2.6 ? 0xffc64d : 0xff6b5a; V.fm.color.set(col); V.xm.color.set(col); V.gm.color.set(col); V.fd.color.set(col).lerp(new V.T.Color(1, 1, 1), 0.55); V.flowCol = "#" + col.toString(16).padStart(6, "0");
        U.pw.innerHTML = `<b>${num(V.kw, 1)}</b> kW hus<small>${isFinite(pr) ? num(pr, 2) + " kr./kWh" : ""}</small>`; U.pw.style.setProperty("--c", V.flowCol); U.met.lastChild.textContent = `Måler ${num(V.kw, 1)} kW`;
        V.litRooms = new Set(); let lights = 0; this._items.forEach((it) => { if (it.entity.startsWith("light.") && S[it.entity] && S[it.entity].state === "on") { lights++; const [x, z] = this._toWorld(it); this._config.scene.floors.forEach((f, i) => { if (this._inPoly(x, z, f.pts)) V.litRooms.add(i); }); } }); V.lights = lights;
        if (!V.set1) {   // kun rigtige meldinger tæller; en genstart sætter også sensorerne til "off"
          V.set1 = {}; const ids = V.rings.flatMap((R) => ["person", "vehicle", "animal"].map((k) => `binary_sensor.${R.base}_${k}`)).filter((k) => S[k]);
          if (ids.length) this._hass.callWS({ type: "history/history_during_period", start_time: new Date(Date.now() - 3e5).toISOString(), entity_ids: ids, minimal_response: true, no_attributes: true }).then((H) => Object.entries(H).forEach(([k, l]) => { const x = l.filter((q) => q.s === "on").at(-1); if (x) V.set1[k] = Math.max(V.set1[k] || 0, x.lu * 1000); })).catch(() => {});
        }
        const KIND = [["person", "Person", "mdi:walk"], ["vehicle", "Bil", "mdi:car"], ["animal", "Dyr", "mdi:paw"]];
        V.rings.forEach((R) => {   // hvad kameraet ser lige nu, eller har set de sidste 5 minutter
          let best = null; KIND.forEach(([k, n, ic]) => { if (R.base === "carport" && k === "vehicle") return; const s = S[`binary_sensor.${R.base}_${k}`]; if (!s) return; const on = s.state === "on"; if (on) V.set1[s.entity_id] = Date.now(); const at = on ? Date.parse(s.last_changed) : V.set1[s.entity_id] || 0; if (on || Date.now() - at < 3e5) if (!best || on > best.on || at > best.at) best = { n, ic, on, at }; });
          R.hot = best && best.on ? best : null; R.seen = best;
        });
        this._carWatch(); this._planeData(); if (Date.now() - V.radT > 6e5) { V.radT = Date.now(); this._radar().catch(() => {}); }
        if (V.layers.vejr) this._panel("vejr"); else if (V.layers.kamera) this._panel("kamera"); else if (V.layers.stromp) this._panel("stromp");
      }

      /* ---------- knapper, paneler og mærker ---------- */
      _ui() {
        const V = this._V; this.shadowRoot.querySelectorAll(".vui").forEach((n) => n.remove());
        const d = document.createElement("div"); d.className = "vui"; d.innerHTML = `<style>
          .vui{position:absolute;inset:0;pointer-events:none;line-height:1.25;font:500 13px system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;z-index:12;overflow:hidden;-webkit-user-select:none;user-select:none}
          .vui button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer;pointer-events:auto}
          .gl{background:rgba(12,18,28,.66);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(16px) saturate(1.4);-webkit-backdrop-filter:blur(16px) saturate(1.4);box-shadow:0 8px 30px rgba(0,0,0,.35)}
          .bot{position:absolute;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:9px;width:min(560px,calc(100% - 20px))}
          .lv[hidden]{display:none!important} .lv{display:flex;border-radius:999px;padding:4px;max-width:100%} .lv button{padding:9px 14px;border-radius:999px;font-weight:600;opacity:.72;white-space:nowrap;transition:background .25s,color .25s} .lv button.on{background:#fff;color:#0d1420;opacity:1}
          .tl{display:flex;align-items:center;gap:10px;border-radius:16px;padding:8px 14px;width:100%;box-sizing:border-box;pointer-events:auto} .tl[hidden]{display:none} .tl ha-icon{--mdc-icon-size:22px} .tl input{flex:1;min-width:0;accent-color:#ffb52e;height:26px} .tl b{font-variant-numeric:tabular-nums;min-width:42px;text-align:right} .tl .now{padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.14);font-weight:600}
          .side{position:absolute;top:12px;right:12px;display:flex;flex-direction:column;gap:8px;align-items:flex-end} .sb{display:flex;flex-direction:column;border-radius:18px;padding:4px} .sb button{width:42px;height:42px;border-radius:14px;display:grid;place-items:center;opacity:.75} .sb button.on{background:#ffb52e;color:#17120a;opacity:1} .sb ha-icon{--mdc-icon-size:22px}
          .pn{position:absolute;top:12px;right:72px;width:min(236px,calc(100% - 96px));border-radius:18px;padding:13px 14px;pointer-events:auto} .pn[hidden]{display:none} .pn h4{margin:0 0 9px;font-size:14px;display:flex;justify-content:space-between} .big{display:flex;align-items:center;gap:10px;font-size:28px;font-weight:700;margin-bottom:10px} .big small{font-size:13px;font-weight:500;opacity:.75} .big ha-icon{--mdc-icon-size:34px;color:#ffcf6b}
          .gr{display:grid;grid-template-columns:1fr 1fr;gap:7px} .gr .tur{text-align:left;background:rgba(255,181,46,.16)!important;border-radius:11px;padding:7px 10px!important;font-weight:700;font-size:14px} .gr .tur small{display:block;font-size:11px;font-weight:500;opacity:.7} .pop{position:absolute;top:12px;left:12px;width:min(300px,calc(100% - 92px));border-radius:18px;overflow:hidden;pointer-events:auto} .pop[hidden]{display:none} .vf{position:relative;aspect-ratio:16/9;background:#05080f;display:grid;place-items:center;text-align:center} .vf video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover} .vf span{position:relative;opacity:.8;padding:0 14px} .pt{display:flex;align-items:center;gap:8px;padding:10px 13px;--mdc-icon-size:21px} .pt small{opacity:.7} .pt button{margin-left:auto}
          .gr div{background:rgba(255,255,255,.08);border-radius:11px;padding:7px 10px;font-weight:700;font-size:15px} .gr small{display:block;font-size:11px;font-weight:500;opacity:.65}
          .cm{display:flex;align-items:center;gap:9px;width:100%;text-align:left;padding:9px 10px!important;border-radius:11px;background:rgba(255,181,46,.13)!important;margin-top:6px} .cm small{margin-left:auto;opacity:.7}
          .mk{position:absolute;left:0;top:0;will-change:transform;white-space:nowrap;display:none} .tx{font-size:12px;font-weight:600;text-shadow:0 1px 3px #000,0 0 9px rgba(0,0,0,.85)} .t1{font-size:15px} .t2{font-size:13.5px} .t5,.t6{font-size:11.5px;opacity:.88}
          .home i{position:absolute;width:14px;height:14px;margin:-7px;border-radius:50%;background:#ffb52e;border:2px solid #fff;box-shadow:0 0 0 0 rgba(255,181,46,.7);animation:pu 2.2s infinite} .home b{position:absolute;transform:translate(-50%,-30px);text-shadow:0 1px 5px #000;font-size:14px;color:#ffd27a} @keyframes pu{70%{box-shadow:0 0 0 20px rgba(255,181,46,0)}100%{box-shadow:0 0 0 0 rgba(255,181,46,0)}}
          .pw span{position:absolute;transform:translate(10px,-50%);border-left:3px solid var(--c,#5df2b8);padding-left:8px;text-shadow:0 1px 5px #000,0 0 14px #000;font-size:14px} .pw.fl span{transform:translate(calc(-100% - 10px),-50%);border-left:0;border-right:3px solid var(--c,#5df2b8);padding:0 8px 0 0;text-align:right} .cam.fl span{left:auto;right:24px} .el i{position:absolute;transform:translate(-50%,-50%);width:26px;height:26px;border-radius:8px;background:rgba(12,18,28,.85);border:1.5px solid #5df2b8;color:#5df2b8;display:grid;place-items:center;--mdc-icon-size:16px} .el b{position:absolute;transform:translate(-50%,-32px);font-size:11.5px;text-shadow:0 1px 3px #000,0 0 8px #000} .el.un b{transform:translate(-50%,16px)} .pw b{font-size:21px} .pw small{display:block;opacity:.85;font-size:12px}
          .cam button{position:absolute;transform:translate(-50%,-50%);width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:rgba(12,18,28,.8);border:2px solid #ffa62b;color:#ffc46b;--mdc-icon-size:19px} .cam span{position:absolute;left:24px;top:-15px;padding:6px 11px;border-radius:10px;background:rgba(12,18,28,.85);display:flex;gap:7px;align-items:center;--mdc-icon-size:18px;font-weight:600} .cam span:empty{display:none} .cam span small{opacity:.7;font-weight:500} .cam span ha-icon{color:#ffa62b}
          .fly span{position:absolute;left:13px;top:-8px;font-size:11px;font-weight:600;text-shadow:0 1px 3px #000,0 0 8px #000;color:#ffe9b0} .per i{position:absolute;transform:translate(-50%,-50%);width:34px;height:34px;border-radius:50%;border:2px solid #7dffcf;background:#123 center/cover;display:grid;place-items:center;font-style:normal;font-weight:700}
          .at{position:absolute;left:8px;bottom:3px;font-size:9px;opacity:.5;text-shadow:0 1px 2px #000}
          @media (max-width:600px){.lv button{padding:9px 11px;font-size:12.5px} .at{bottom:2px;font-size:8px;max-width:96%}}
        </style>
        <div class="mks"></div>
        <div class="side"><div class="sb gl"><button data-l="vejr" title="Vejr"><ha-icon icon="mdi:weather-partly-cloudy"></ha-icon></button><button data-l="sol" title="Sol og skygger"><ha-icon icon="mdi:white-balance-sunny"></ha-icon></button><button data-l="strom" title="Strøm" class="on"><ha-icon icon="mdi:lightning-bolt"></ha-icon></button><button data-l="kamera" title="Kameraer"><ha-icon icon="mdi:cctv"></ha-icon></button></div></div>
        <div class="pn gl" hidden></div><div class="pop gl" hidden></div>
        <div class="bot"><div class="tl gl sun" hidden><button class="play"><ha-icon icon="mdi:play"></ha-icon></button><input type="range" min="0" max="23.98" step="0.02"><b class="time"></b><button class="now">Nu</button></div>
          <div class="tl gl rad" hidden><button class="rplay"><ha-icon icon="mdi:pause"></ha-icon></button><input type="range" min="0" max="6" step="1"><b class="rtime"></b></div>
          <div class="lv gl fl0" hidden><button data-f="ground">Stueetage</button><button data-f="base">Kælder</button></div>
          <div class="lv gl">${LEVELS.map(([k, n]) => `<button data-k="${k}">${n}</button>`).join("")}</div></div>
        <div class="at">Kort © Esri, Maxar · Huse og navne © OpenStreetMap · Radar: RainViewer</div>`;
        this._wrap.appendChild(d); const $ = (q) => d.querySelector(q), mks = $(".mks"), U = V.ui = { d, mks, pn: $(".pn"), pop: $(".pop"), sun: $(".sun"), range: $(".sun input"), time: $(".time"), play: $(".play ha-icon"), rad: $(".rad"), rr: $(".rad input"), rtime: $(".rtime"), rp: $(".rplay ha-icon"), lv: [...d.querySelectorAll(".lv button[data-k]")], fl: $(".fl0"), fb: [...d.querySelectorAll(".fl0 button")], sb: [...d.querySelectorAll(".sb button")] };
        const mk = (cls, h) => { const e = document.createElement("div"); e.className = "mk " + cls; e.innerHTML = h; mks.appendChild(e); return e; }; U.mk = mk;
        U.home = mk("home", "<i></i><b>Hjem</b>"); const pw = mk("pw", "<span></span>"); U.pwm = pw; U.pw = pw.firstChild; U.met = mk("el", `<i><ha-icon icon="mdi:meter-electric"></ha-icon></i><b>Måler</b>`); U.brd = mk("el un", `<i><ha-icon icon="mdi:lightning-bolt"></ha-icon></i><b>Gruppetavle</b>`);
        V.rings.forEach((R) => { R.el = mk("cam", `<button><ha-icon icon="mdi:cctv"></ha-icon></button><span></span>`); R.el.firstChild.onclick = () => this._moreInfo(R.it.entity); });
        U.lv.forEach((b) => (b.onclick = () => { const L = LEVELS.find((l) => l[0] === b.dataset.k); this._go(L[2] * (L[2] < 100 || L[0] === "land" ? V.A : 1), L[0] === "land" ? this._ll(56.05, 10.9) : null); }));
        U.sb.forEach((b) => (b.onclick = () => this._layer(b.dataset.l))); U.sb.forEach((b) => b.classList.toggle("on", !!V.layers[b.dataset.l]));
        U.fb.forEach((b) => { b.classList.toggle("on", (b.dataset.f === "base") === !!V.base); b.onclick = () => { if ((b.dataset.f === "base") === !!V.base) return; U.fb.forEach((x) => x.classList.toggle("on", x === b)); this._floor(b.dataset.f); }; });
        $(".play").onclick = () => { V.sim.play = !V.sim.play; this._simApply(); }; U.range.oninput = () => { V.sim.play = false; V.sim.h = +U.range.value; this._simApply(); };
        $(".now").onclick = () => { const n = this._homeNow(); V.sim.play = false; V.sim.h = n.getHours() + n.getMinutes() / 60; this._simApply(); };
        $(".rplay").onclick = () => { V.rplay = !V.rplay; }; U.rr.oninput = () => { V.rplay = false; V.ri = Math.min(+U.rr.value, V.rad.length - 1); };
      }
      _floor(plan, closed) {   // skift etage: det nye hus bygges bagved og overtager kameraet
        const V = this._V, t = this._three; if (V.swap || !this._onFloor) return; V.swap = true; if (t.focus != null) { t.focus = null; this._roomBack(); }
        this._onFloor(plan, { r: closed ? t.cam.r : 23 * V.A, theta: V.wtheta, phi: closed ? V.wphi : Math.min(V.wphi, 0.8), closed: !!closed, layers: { strom: V.layers.strom } });
      }
      _layer(k) {
        const V = this._V, L = V.layers, U = V.ui;
        if (k === "strom") { if (!L.strom) { L.strom = true; L.stromp = true; } else if (!L.stromp) L.stromp = true; else { L.strom = L.stromp = false; } if (L.stromp) L.vejr = L.kamera = false; }
        else if (k === "sol") { L.sol = !L.sol; if (L.sol) { const n = this._homeNow(); V.sim = { h: n.getHours() + n.getMinutes() / 60, play: false }; this._simApply(); if (this._three.cam.r > 400 || !this._roofShut()) this._go(64 * V.A); } else { V.sim = null; this._envUpdate(); } }
        else { L[k] = !L[k]; if (L[k]) { L.stromp = false; L[k === "vejr" ? "kamera" : "vejr"] = false; if (k === "kamera" && (this._three.cam.r > 400 || !this._roofShut())) this._go(64 * V.A); } }
        U.sb.forEach((b) => b.classList.toggle("on", !!L[b.dataset.l])); const p = L.vejr ? "vejr" : L.kamera ? "kamera" : L.stromp ? "stromp" : null; U.pn.hidden = !p; if (p) this._panel(p);
      }
      _panel(k) {
        const V = this._V, S = this._hass.states, pn = V.ui.pn, o = this._config.verden; let h = "";
        if (k === "vejr") { const w = this._wx(); if (!w) return; const a = w.attributes; h = `<h4>Vejret hjemme</h4><div class="big"><ha-icon icon="mdi:${CICON[w.state] || "weather-cloudy"}"></ha-icon><span>${num(a.temperature, 1)}°<br><small>${esc(COND[w.state] || w.state)}</small></span></div><div class="gr"><div><small>Vind</small>${num(a.wind_speed / 3.6, 0)} m/s</div><div><small>Vindstød</small>${num(a.wind_gust_speed / 3.6, 0)} m/s</div><div><small>Fugt</small>${num(a.humidity)} %</div><div><small>Skyer</small>${num(a.cloud_coverage)} %</div></div>`; }
        else if (k === "stromp") h = `<h4>Strøm lige nu</h4><div class="big"><ha-icon icon="mdi:lightning-bolt" style="color:${V.flowCol}"></ha-icon><span>${num(V.kw, 2)} kW</span></div><div class="gr"><div><small>Pris nu</small>${num(V.price, 2)} kr.</div><div><small>Koster i timen</small>${num(V.price * V.kw, 2)} kr.</div><div><small>Lamper tændt</small>${V.lights}</div><div><small>Varmepumpe</small>${esc({ heating: "Varmer", cooling: "Køler", idle: "Hviler", off: "Slukket", drying: "Tørrer", fan: "Blæser" }[(S["climate.varmepumpe"] || { attributes: {} }).attributes.hvac_action] || "–")}</div></div>`;
        else h = `<h4>Kameraer ude</h4>` + V.rings.map((R, i) => { const s = S[R.it.entity]; return `<button class="cm" data-i="${i}"><ha-icon icon="mdi:cctv"></ha-icon>${esc((s && s.attributes.friendly_name || R.base).replace(/\s*(fluent|sub|flydende|lav opløsning)$/i, ""))}<small>${R.seen ? esc(R.seen.n) : "Roligt"}</small></button>`; }).join("");
        if (k === "kamera" && !V.base) { const b = S[o.car_sensor || "binary_sensor.bil_i_carporten"], a = b ? b.attributes : {}, tid = (x) => { if (!x) return "prøv"; const d = new Date(Date.parse(x) - this._homeOffset()); return `${d.getDate()}/${d.getMonth() + 1} ${hhmm(d)}`; }; h += `<h4 style="margin:13px 0 0">Bilen<small style="font-weight:500;opacity:.7">${b ? (b.state === "on" ? "holder hjemme" : "er ude") : ""}</small></h4><div class="gr" style="margin-top:7px"><button class="tur" data-k="ud"><small>Kørte ud</small>${tid(a.sidst_ud)}</button><button class="tur" data-k="ind"><small>Kom hjem</small>${tid(a.sidst_ind)}</button></div>`; }
        if (pn._h === h) return; pn._h = h; pn.innerHTML = h; pn.querySelectorAll(".cm").forEach((b) => (b.onclick = () => this._moreInfo(V.rings[+b.dataset.i].it.entity))); pn.querySelectorAll(".tur").forEach((b) => (b.onclick = () => { const q = S[o.car_sensor || "binary_sensor.bil_i_carporten"], x = q && q.attributes["sidst_" + b.dataset.k]; this._layer("kamera"); this._carShow(b.dataset.k, x ? Date.parse(x) : 0); }));
      }
      _overlay() {
        const V = this._V, U = V.ui, t = this._three; if (!U) return; const T = V.T, r = t.cam.r, w = this._wrap.clientWidth, h = this._wrap.clientHeight, v = V.v || (V.v = new T.Vector3()), closed = t.env.rk > 0.5, [W, D] = this._config.scene.size;
        const at = (el, x, y, z, on) => { if (on) { v.set(x, y, z).project(t.camera); on = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; } if (!on) { if (el._o) { el.style.display = "none"; el._o = false; } return; } if (!el._o) { el.style.display = "block"; el._o = true; } const px = (v.x + 1) / 2 * w; if (el._fl !== (px > w - 150)) { el._fl = px > w - 150; el.classList.toggle("fl", el._fl); } el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px)`; };
        at(U.home, W / 2, 0, D / 2, r > 900); const c = V.lp || (V.lp = V.curve.getPointAt(0.42)); at(U.pwm, c.x, c.y, c.z, V.flow.visible); const el = V.flow.visible && r < 190; at(U.met, V.meter.x, V.meter.y, V.meter.z, el); at(U.brd, V.board.x, V.board.y, V.board.z, el);
        V.rings.forEach((R) => { const on = closed && r < 420 && (V.layers.kamera || !!R.hot); at(R.el, R.x, 1.2, R.z, on); if (on) { const s = R.seen, x = s ? `<ha-icon icon="${s.ic}"></ha-icon>${s.n} <small>${hhmm(new Date(s.at))}</small>` : ""; if (R._x !== x) { R._x = x; R.el.lastChild.innerHTML = x; } } });
        const p3 = V.v3 || (V.v3 = new T.Vector3()); V.planes.forEach((p) => { if (!p.m) return; if (!p.el) p.el = U.mk("fly", `<span>${esc((p.a.flight || p.a.r || "").trim())}</span>`); p.m.getWorldPosition(p3); at(p.el, p3.x, p3.y, p3.z, p.m.visible && r < (V.planes.size < 30 ? 9e5 : 160000)); });
        if ((V.frame & 15) === 0) {
          const S = this._hass.states; V.per = V.per || new Map(); Object.keys(S).filter((k) => k.startsWith("person.") && S[k].attributes.latitude && S[k].state !== "home").forEach((k) => { if (!V.per.has(k)) { const a = S[k].attributes, e = U.mk("per", `<i>${a.entity_picture ? "" : esc((a.friendly_name || "?")[0])}</i>`); if (a.entity_picture) e.firstChild.style.backgroundImage = `url("${this._hass.hassUrl(a.entity_picture)}")`; V.per.set(k, e); } });
          const lv = !closed ? 0 : r < 150 ? 1 : r < 1300 ? 2 : r < 90000 ? 3 : 4; U.lv.forEach((b, i) => b.classList.toggle("on", i === lv));
          U.fl.hidden = closed || !this._onFloor; U.sun.hidden = !(V.layers.sol && r < 420 && closed); const rad = r > 14000 && V.rad; U.rad.hidden = !rad; if (rad) { U.rr.max = V.rad.length - 1; U.rr.value = V.ri; U.rtime.textContent = hhmm(new Date(V.rad[V.ri].t * 1000 - this._homeOffset())); U.rp.setAttribute("icon", V.rplay ? "mdi:pause" : "mdi:play"); }
        }
        if (V.towns && (V.frame & 1) === 0) {   // navne: de vigtigste først, og aldrig oven i hinanden
          const max = r > 900000 ? 1 : r > 330000 ? 2 : r > 90000 ? 3 : r > 45000 ? 4 : r > 14000 ? 5 : 6, used = [];
          if (r > 900) { v.set(W / 2, 0, D / 2).project(t.camera); used.push([(v.x + 1) / 2 * w, (1 - v.y) / 2 * h - 10, 34, 24]); }
          V.towns.forEach((b) => {
            let on = r > 2200 && b.k <= max && r < 3e6, x = 0, y = 0;
            if (on) { const q = this._ll(b.la, b.lo); v.set(q[0], 0, q[1]).project(t.camera); x = (v.x + 1) / 2 * w; y = (1 - v.y) / 2 * h; on = v.z < 1 && x > -20 && x < w + 20 && y > -10 && y < h + 10; }
            if (on) { const hw = b.n.length * 4 + 8; on = !used.some((q) => Math.abs(q[0] - x) < q[2] + hw && Math.abs(q[1] - y) < q[3] + 9); if (on) used.push([x, y, hw, 9]); }
            if (!on) { if (b._o) { b.el.style.display = "none"; b._o = false; } return; }
            if (!b.el) { b.el = U.mk("tx t" + b.k, esc(b.n)); mksFirst(U.mks, b.el); } if (!b._o) { b.el.style.display = "block"; b._o = true; }
            b.el.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
          });
        }
        if (V.per) V.per.forEach((e, k) => { const s = this._hass.states[k]; const on = s && s.attributes.latitude && s.state !== "home" && r > 1500 && Math.hypot((s.attributes.latitude - this._config.verden.lat) * 111, (s.attributes.longitude - this._config.verden.lon) * 63) > 2; const q = on ? this._ll(s.attributes.latitude, s.attributes.longitude) : [0, 0]; at(e, q[0], 0, q[1], on); });
      }
    }
    if (!customElements.get("hjem-verden-hus")) customElements.define("hjem-verden-hus", Hus);
  }

  /* kortet: henter huset fra dashboardet (så ikoner og møbler altid følger 3D-huset) og viser det i fuld skærm */
  class Kort extends HTMLElement {
    setConfig(c) { this._c = { house_dashboard: null, plan_id: "ground", base_id: "base", power: "sensor.watts_live_5005428_positive_active_power", price: "sensor.elpriser_inkl_afgifter", angle: 0, dx: 0, dy: 0, ...c }; this.setAttribute("data-noglas", ""); this.style.cssText = "display:block;position:relative;height:calc(100dvh - var(--header-height,56px) - env(safe-area-inset-top,0px));background:#05080f;overflow:hidden"; }
    set hass(h) { this._hass = h; if (this._h) this._h.hass = h; else this._start(); }
    getCardSize() { return 12; }
    async _start() {
      if (this._go) return; this._go = true;
      try {
        await customElements.whenDefined("husplan-card"); defineHouse(customElements.get("husplan-card"));
        const lv = await this._hass.callWS({ type: "lovelace/config", url_path: this._c.house_dashboard || location.pathname.split("/")[1] }), P = this._plans = {};
        const walk = (o) => { if (!o || typeof o !== "object") return; if (o.type === "custom:husplan-card" && o.scene) { if (!P[o.plan_id || ""]) P[o.plan_id || ""] = o; return; } Object.values(o).forEach(walk); }; walk(lv);
        if (!P[this._c.plan_id]) throw new Error("fandt ikke 3D-huset på dashboardet");
        this._make("ground");
      } catch (e) { this.innerHTML = `<div style="padding:24px;color:#fff">Kortet kunne ikke starte: ${esc(e.message)}</div>`; }
    }
  }
  Kort.prototype._make = function (plan, start) {
    const P = this._plans, main = P[this._c.plan_id], cfg = plan === "base" ? P[this._c.base_id] : main, z = this._hass.states["zone.home"].attributes, roof = { ...(main.saver_roof || main.roof) }; delete roof.auto_close; if (start && !start.closed) roof.start_closed = false;
    const el = document.createElement("hjem-verden-hus"), old = this._h; el.style.cssText = "position:absolute;inset:0;z-index:0"; if (old) old.style.zIndex = 1;
    el._hass = this._hass;   // skal være kendt først: er Three.js allerede hentet, bygges huset med det samme
    el.setConfig({ ...cfg, roof, gnome: undefined, saver_roof: undefined, weather: main.weather, verden: { ...this._c, lat: z.latitude, lon: z.longitude, base: plan === "base", start } });
    if (P[this._c.base_id]) el._onFloor = (p, s) => this._make(p, s);
    el.hass = this._hass; this._h = el; this.appendChild(el);
    if (old) { const t0 = Date.now(), iv = setInterval(() => { const V = el._V; if ((V && V.houses && Date.now() - t0 > 900) || Date.now() - t0 > 5000) { clearInterval(iv); old.remove(); } }, 150); }
  };
  if (!customElements.get("hjem-verden-card")) customElements.define("hjem-verden-card", Kort);
  (window.customCards = window.customCards || []).push({ type: "hjem-verden-card", name: "Hjem · fra stuen til landkortet", description: "Zoom fra rummene ud til huset, vejen og hele landet" });
  console.info("hjem-verden " + VERSION);
})();
