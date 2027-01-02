/* hjem-hus-card: huset som startskærm og som drejeligt dukkehus med levende lys.
   Ren WebGL2, ingen biblioteker. Alt om huset (billeder, net, lamper, rum) ligger i kortets opsætning, ikke her. */
(() => {
  const VERSION = "1.0.2", RAD = Math.PI / 180, SPAER = 600;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const num = (v, d = 1) => (Number.isFinite(+v) && v !== null && v !== "" ? (+v).toLocaleString("da-DK", { minimumFractionDigits: 0, maximumFractionDigits: d }) : "–");
  const klem = (v, a, b) => Math.min(b, Math.max(a, v)), blid = (a, b, x) => { const t = klem((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const VEJR = { "clear-night": ["Klart", "weather-night"], cloudy: ["Overskyet", "weather-cloudy"], fog: ["Tåge", "weather-fog"], hail: ["Hagl", "weather-hail"], lightning: ["Torden", "weather-lightning"], "lightning-rainy": ["Torden og regn", "weather-lightning-rainy"], partlycloudy: ["Let skyet", "weather-partly-cloudy"], pouring: ["Kraftig regn", "weather-pouring"], rainy: ["Regn", "weather-rainy"], snowy: ["Sne", "weather-snowy"], "snowy-rainy": ["Slud", "weather-snowy-rainy"], sunny: ["Sol", "weather-sunny"], windy: ["Blæst", "weather-windy"], "windy-variant": ["Blæst", "weather-windy-variant"], exceptional: ["Usædvanligt vejr", "alert"] };
  const doed = (s) => !s || s.state === "unavailable" || s.state === "unknown";

  /* ---------- 3D ---------- */
  const VS = `#version 300 es
  in vec3 p; in vec2 u; in float m; uniform mat4 M; out vec3 w; out vec2 t; flat out int mi; void main(){ w=p/1000.; t=u; mi=int(m+.5); gl_Position=M*vec4(w.x,w.y,w.z,1.); }`;
  const FS = `#version 300 es
  precision highp float; in vec3 w; in vec2 t; flat in int mi; out vec4 o;
  uniform sampler2D mat, amb; uniform sampler2D l0,l1,l2,l3,l4,l5,l6,l7; uniform vec3 L[24]; uniform vec3 A; uniform float sA,sL,glas,alfa; uniform vec3 oje;
  float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  vec3 lag(vec3 s,int i){ s*=s; return s.r*L[i]+s.g*L[i+1]+s.b*L[i+2]; }
  void main(){
    if(glas>.5){ o=vec4(vec3(.36,.5,.62)*(A*.4+.1),.3)*alfa; return; }
    vec4 a=texelFetch(mat,ivec2(mi,0),0), b=texelFetch(mat,ivec2(mi,1),0); vec3 c=a.rgb; float k=a.a;
    vec3 N=normalize(cross(dFdx(w),dFdy(w))); float g=0.;
    if(k>.5&&k<1.5){ float r=floor(w.y/.14); float x=w.x/1.3+r*.37; float e=min(fract(w.y/.14),1.-fract(w.y/.14))*.14, e2=min(fract(x),1.-fract(x))*1.3; float q=h(vec2(floor(x),r)); c=mix(a.rgb,b.rgb,q)*(.88+.24*n(vec2(w.x*3.+q*40.,w.y*60.))); float f=fwidth(w.y)+.001; c*=mix(.45,1.,smoothstep(.002,.002+f,min(e,e2))); g=.5; }
    else if(k>1.5&&k<2.5){ vec2 q=w.xy/.3, f=min(fract(q),1.-fract(q))*.3; c=mix(a.rgb,b.rgb,h(floor(q))); c*=mix(.72,1.,smoothstep(.003,.004+fwidth(w.y),min(f.x,f.y))); g=.6; }
    else if(k>2.5){ c=mix(a.rgb,b.rgb,n(w.xy*9.+w.z*7.)*.6+n(w.xy*38.+w.z*20.)*.4); }
    float s=texture(amb,t).r; vec3 li=A*s*s*sA; vec3 ll=vec3(0);
    ll+=lag(texture(l0,t).rgb,0)+lag(texture(l1,t).rgb,3)+lag(texture(l2,t).rgb,6)+lag(texture(l3,t).rgb,9);
    ll+=lag(texture(l4,t).rgb,12)+lag(texture(l5,t).rgb,15)+lag(texture(l6,t).rgb,18)+lag(texture(l7,t).rgb,21);
    li+=ll*sL; c*=li; if(g>0.){ float fr=pow(1.-abs(dot(N,normalize(oje-w))),4.); c+=li*fr*g*.35; }
    if(b.a>0.) c+=b.rgb*b.a*.35;
    c*=1.25; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.)*alfa;
  }`;
  const gange = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; };
  const sub = (a, b) => a.map((v, i) => v - b[i]), kryds = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], prik = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], enh = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  /* planen har x mod øst, y mod syd og z opad (venstrehåndet), så x spejles ikke: vi regner i (x, -y, z) */
  function kamera(c, asp) {
    const d = c.r, e = [c.x + d * Math.cos(c.p) * Math.sin(c.g), c.y + d * Math.cos(c.p) * Math.cos(c.g), c.z + d * Math.sin(c.p)];
    const ef = [e[0], -e[1], e[2]], tf = [c.x, -c.y, c.z], f = enh(sub(tf, ef)), s = enh(kryds(f, [0, 0, 1])), u = kryds(s, f);
    const V = new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -prik(s, ef), -prik(u, ef), prik(f, ef), 1]);
    const t = 1 / Math.tan(c.fov / 2), n = 1, fa = 200, P = new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0]);
    const S = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), M = gange(gange(P, V), S);
    return { M, e, ef, s, u, f, t, asp };
  }
  const proj = (K, x, y, z) => { const m = K.M, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, w]; };
  const iPoly = (x, y, P) => { let i, j, c = false; for (i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  const bitmap = async (u) => createImageBitmap(await (await fetch(u)).blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });

  class Dukkehus {
    constructor(cv, E) {
      this.cv = cv; this.E = E; const g = (this.g = cv.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "low-power" })); if (!g) throw new Error("webgl2");
      const sh = (t, s) => { const q = g.createShader(t); g.shaderSource(q, s); g.compileShader(q); if (!g.getShaderParameter(q, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(q)); return q; };
      const p = (this.p = g.createProgram()); g.attachShader(p, sh(g.VERTEX_SHADER, VS)); g.attachShader(p, sh(g.FRAGMENT_SHADER, FS)); ["p", "u", "m"].forEach((n, i) => g.bindAttribLocation(p, i, n)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p));
      g.useProgram(p); this.U = (n) => this["u_" + n] || (this["u_" + n] = g.getUniformLocation(p, n)); ["mat", "amb", "l0", "l1", "l2", "l3", "l4", "l5", "l6", "l7"].forEach((n, i) => g.uniform1i(this.U(n), i)); this.D = {};
    }
    async hent(k) {
      const e = this.E[k], g = this.g; if (this.D[k]) return; const d = {};
      const tex = (b, i, lin = true) => { const t = g.createTexture(); g.activeTexture(g.TEXTURE0 + 15); g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); if (b) { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, b); g.generateMipmap(g.TEXTURE_2D); } else g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, b ? g.LINEAR_MIPMAP_LINEAR : g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, lin ? g.LINEAR : g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); return t; };
      const [net, amb, ...lys] = await Promise.all([bitmap(e.net), bitmap(e.amb), ...e.lys.map(bitmap)]); if (this.slut) return;
      const c = document.createElement("canvas"); c.width = net.width; c.height = net.height; const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(net, 0, 0); const q = x.getImageData(0, 0, c.width, c.height).data, by = new Uint8Array((q.length / 4) * 3); for (let i = 0, j = 0; i < q.length; i += 4) { by[j++] = q[i]; by[j++] = q[i + 1]; by[j++] = q[i + 2]; }
      const vb = e.nv * 12, N = e.ni + e.ng; d.vao = g.createVertexArray(); g.bindVertexArray(d.vao); const b1 = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b1); g.bufferData(g.ARRAY_BUFFER, by.subarray(0, vb), g.STATIC_DRAW);
      g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 3, g.SHORT, false, 12, 0); g.enableVertexAttribArray(1); g.vertexAttribPointer(1, 2, g.UNSIGNED_SHORT, true, 12, 6); g.enableVertexAttribArray(2); g.vertexAttribPointer(2, 1, g.UNSIGNED_BYTE, false, 12, 10);
      const b2 = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, b2); g.bufferData(g.ELEMENT_ARRAY_BUFFER, by.slice(vb, vb + N * 4), g.STATIC_DRAW); g.bindVertexArray(null);
      const M = new Float32Array(256 * 2 * 4); e.mat.forEach((m, i) => { M.set([...m[0], m[2]], i * 4); M.set([...m[1], m[3]], (256 + i) * 4); }); d.mat = g.createTexture(); g.activeTexture(g.TEXTURE0 + 15); g.bindTexture(g.TEXTURE_2D, d.mat); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA32F, 256, 2, 0, g.RGBA, g.FLOAT, M); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
      d.amb = tex(amb); d.lys = lys.map((l) => tex(l)); d.sort = tex(null); this.D[k] = d;
    }
    tegn(k, K, vp, L, A, alfa = 1) {
      const d = this.D[k], e = this.E[k], g = this.g; if (!d) return; g.viewport(...vp); g.useProgram(this.p); g.bindVertexArray(d.vao);
      const b = (i, t) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); }; b(0, d.mat); b(1, d.amb); for (let i = 0; i < 8; i++) b(2 + i, d.lys[i] || d.sort);
      g.uniformMatrix4fv(this.U("M"), false, K.M); g.uniform3fv(this.U("L[0]"), L); g.uniform3fv(this.U("A"), A); g.uniform1f(this.U("sA"), e.sA); g.uniform1f(this.U("sL"), e.sL); g.uniform3fv(this.U("oje"), K.e); g.uniform1f(this.U("alfa"), alfa);
      g.enable(g.DEPTH_TEST); g.disable(g.BLEND); g.uniform1f(this.U("glas"), 0); g.drawElements(g.TRIANGLES, e.ni, g.UNSIGNED_INT, 0); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false); g.uniform1f(this.U("glas"), 1); g.drawElements(g.TRIANGLES, e.ng, g.UNSIGNED_INT, e.ni * 4); g.depthMask(true); g.bindVertexArray(null);
    }
    luk() { this.slut = true; const x = this.g.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); }
  }

  const CSS = `:host{display:block;position:relative;height:calc(100dvh - var(--header-height,56px) - env(safe-area-inset-top,0px));overflow:hidden;background:#141c30;color:#f5f4f0;font-family:-apple-system,"SF Pro Display",system-ui,"Segoe UI",sans-serif;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent;--amb:#f2b04c;container-type:size}
  *{box-sizing:border-box} button{font:inherit;color:inherit;border:0;background:none;padding:0;margin:0;cursor:pointer;text-align:left;touch-action:manipulation} [hidden]{display:none!important}
  .s{position:absolute;inset:0;transition:opacity .45s} .s.v{opacity:0;pointer-events:none;visibility:hidden;transition:opacity .45s,visibility 0s .45s}
  .foto{position:absolute;overflow:hidden;z-index:0} .foto img{position:absolute;inset:0;width:100%;height:100%;transition:opacity 1.6s;opacity:0;pointer-events:none} .foto img.l{inset:auto;mix-blend-mode:plus-lighter} .foto img.b{inset:auto}
  .fx{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
  .sk{position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(9,14,27,.68) 0,rgba(9,14,27,.42) 22%,rgba(9,14,27,0) 38%),linear-gradient(0deg,rgba(9,14,27,.88) 0,rgba(9,14,27,.5) 9%,rgba(9,14,27,0) 24%)}
  .top{position:absolute;left:clamp(20px,4.6cqw,52px);right:clamp(20px,4.6cqw,52px);top:clamp(14px,2.6cqh,38px);display:flex;justify-content:space-between;gap:16px;text-shadow:0 1px 12px rgba(0,0,0,.35)}
  .ur{font-size:clamp(68px,14.5cqw,150px);font-weight:700;letter-spacing:-.045em;line-height:.95;font-variant-numeric:tabular-nums} .dato{font-size:clamp(18px,2.9cqw,30px);font-weight:600;margin-top:6px}
  .li{margin-top:clamp(12px,1.9cqh,26px);display:grid;gap:clamp(7px,1cqh,13px);font-size:clamp(16px,2.3cqw,24px);font-weight:600} .li div{display:flex;gap:12px;align-items:center} .li ha-icon{color:var(--amb);--mdc-icon-size:1.25em;flex:none}
  .ve{display:flex;flex-direction:column;align-items:flex-end;padding-top:6px} .ve .nu{display:flex;align-items:center;gap:12px;font-size:clamp(34px,6cqw,62px);font-weight:700;letter-spacing:-.03em;line-height:1} .ve .nu ha-icon{--mdc-icon-size:.95em} .ve p{margin:8px 0 0;font-size:clamp(15px,2.1cqw,22px);font-weight:600;text-align:right;line-height:1.3}
  .pr{display:flex;gap:clamp(14px,2.6cqw,28px);margin-top:clamp(10px,1.6cqh,20px);font-size:clamp(14px,1.9cqw,20px);font-weight:600} .pr div{display:grid;gap:4px;justify-items:center} .pr ha-icon{--mdc-icon-size:1.35em}
  .tag{position:absolute;transform:translate(-50%,-50%);background:rgba(13,19,33,.78);border-radius:99px;padding:7px 14px;font-size:clamp(14px,1.9cqw,20px);font-weight:600;display:flex;gap:8px;align-items:center;white-space:nowrap} .tag ha-icon{--mdc-icon-size:1.15em}
  .bar{position:absolute;left:0;right:0;bottom:calc(clamp(12px,2.2cqh,30px) + env(safe-area-inset-bottom,0px));display:flex;justify-content:center;gap:clamp(2px,2.2cqw,28px)} .bar button{display:flex;align-items:center;gap:clamp(8px,1.4cqw,14px);min-height:60px;padding:8px clamp(8px,1.6cqw,18px);border-radius:16px;font-size:clamp(13px,1.8cqw,19px);line-height:1.2} .bar button:active{background:rgba(255,255,255,.1)} .bar b{display:block;font-size:1.18em;white-space:nowrap} .bar ha-icon{--mdc-icon-size:clamp(24px,3.3cqw,34px);flex:none}
  .rum{background:radial-gradient(circle at 50% 32%,#24335a,#141c30 70%)} .scene{position:absolute;left:0;right:0;top:0;bottom:var(--pan);touch-action:none;overflow:hidden} .scene canvas{position:absolute;inset:0;width:100%;height:100%} .scene .ov{pointer-events:none}
  .ti{position:absolute;left:clamp(18px,4.2cqw,46px);top:clamp(14px,2.4cqh,34px);pointer-events:none} .ti h2{margin:0;font-size:clamp(28px,4.6cqw,46px);letter-spacing:-.025em;line-height:1.05} .ti span{font-size:clamp(15px,2.1cqw,22px);opacity:.8}
  .mini{position:absolute;right:clamp(8px,2cqw,24px);top:clamp(6px,1cqh,14px);width:clamp(120px,24cqw,250px);aspect-ratio:1.55;display:flex;align-items:flex-end;justify-content:center;font-size:clamp(15px,2cqw,21px);font-weight:600;text-shadow:0 1px 6px #000}
  .nv{position:absolute;left:0;top:0;font-size:clamp(12.5px,1.85cqw,19px);font-weight:600;text-shadow:0 1px 4px #000,0 0 10px rgba(0,0,0,.7);pointer-events:none;white-space:nowrap;will-change:transform}
  .la{position:absolute;left:0;top:0;width:44px;height:44px;margin:-22px 0 0 -22px;display:grid;place-items:center;will-change:transform} .la i{width:22px;height:22px;border-radius:50%;border:3px solid #a9bfe8;background:rgba(39,70,127,.9);box-shadow:0 1px 6px rgba(0,0,0,.5)} .la.on i{background:var(--c,#ffb02e);border-color:#fff3d6} .la.ud{opacity:.4} .la:active i{transform:scale(1.2)}
  .pan{position:absolute;left:0;right:0;bottom:0;height:var(--pan);background:#18223a;border-radius:26px 26px 0 0;padding:clamp(14px,2.4cqw,24px) clamp(16px,4cqw,42px) calc(clamp(10px,1.6cqw,18px) + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:12px} .ind{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain} .fod{display:flex;gap:10px;flex-wrap:wrap;padding-right:78px}
  .k{min-height:56px;border-radius:16px;background:#26345a;padding:0 clamp(14px,2.4cqw,24px);font-size:clamp(16px,2cqw,20px);font-weight:600;display:flex;gap:10px;align-items:center;justify-content:center;white-space:nowrap} .k ha-icon,.nu ha-icon{flex:none} .k ha-icon{--mdc-icon-size:26px} .k:active{filter:brightness(1.2)} .k.a{background:#c8623f} .k[disabled]{opacity:.45}
  .chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(190px,46cqw),1fr));gap:10px} .chips button{min-height:64px;border-radius:16px;background:#202c4a;padding:10px 16px;font-size:clamp(16px,2cqw,20px);font-weight:600} .chips small{display:block;font-weight:500;opacity:.7;font-size:.82em;margin-top:2px} .chips .on small{color:var(--amb);opacity:1}
  .hv{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px} .hv h3{margin:0;font-size:clamp(22px,3cqw,30px);letter-spacing:-.02em}
  .lp{display:grid;grid-template-columns:minmax(110px,1fr) minmax(0,1.5fr) 74px;gap:14px;align-items:center;min-height:60px;border-top:1px solid rgba(255,255,255,.08);font-size:clamp(16px,2cqw,20px);font-weight:600} .lp small{display:block;font-weight:500;opacity:.65;font-size:.8em} .lp input{width:100%;accent-color:var(--amb);height:34px}
  .kn{width:74px;height:44px;border-radius:22px;background:#33415f;position:relative;transition:background .2s} .kn:after{content:"";position:absolute;left:5px;top:5px;width:34px;height:34px;border-radius:50%;background:#dfe5f2;transition:transform .2s} .kn.on{background:var(--amb)} .kn.on:after{transform:translateX(30px);background:#fff} .kn[disabled]{opacity:.35}
  .ark{background:rgba(9,14,27,.72);display:flex;align-items:flex-end;justify-content:center} .ark>div{width:min(1000px,100%);max-height:94%;overflow:auto;background:#18223a;border-radius:26px 26px 0 0;padding:20px clamp(14px,3cqw,28px) calc(20px + env(safe-area-inset-bottom,0px))}
  .besked{position:absolute;left:50%;bottom:26%;transform:translateX(-50%);background:#0c1322;border-radius:14px;padding:14px 20px;font-size:18px;font-weight:600;z-index:9;max-width:86%;text-align:center}
  .hnt{position:absolute;inset:0;display:grid;place-items:center;font-size:20px;opacity:.8;pointer-events:none}
  @container (orientation:landscape) and (min-width:900px){ .scene{bottom:0;right:var(--panb)} .pan{top:0;left:auto;right:0;width:var(--panb);height:auto;border-radius:26px 0 0 26px} .lp{grid-template-columns:1fr 74px} .lp input{grid-column:1/-1;grid-row:2} .ur{font-size:clamp(60px,9cqw,120px)} .sk{background:linear-gradient(90deg,rgba(9,14,27,.7) 0,rgba(9,14,27,0) 46%),linear-gradient(0deg,rgba(9,14,27,.88) 0,rgba(9,14,27,0) 24%)} }
  @container (max-width:520px){ .bar ha-icon{display:none} .bar button{padding:8px 10px;text-align:center} .lp{grid-template-columns:1fr 74px} .lp input{grid-column:1/-1;grid-row:2;margin-bottom:6px} }`;

  class Hus extends HTMLElement {
    setConfig(c) { if (!c.etager) throw new Error("etager mangler"); this._c = c; if (this._r) { this._ned(); this._r.innerHTML = ""; this._byg(); } }
    getCardSize() { return 12; }
    set hass(h) { const f = !this._h; this._h = h; if (!this._r) { this._r = this.attachShadow({ mode: "open" }); this._byg(); } this._opd(f); }
    connectedCallback() { if (this._r) this._op(); }
    disconnectedCallback() { this._ned(); }
    _s(e) { return this._h && this._h.states[e]; }
    _byg() {
      this.setAttribute("data-noglas", ""); this._r.innerHTML = `<style>${CSS}</style><section class="s start"><div class="foto"></div><canvas class="fx"></canvas><div class="sk"></div><div class="foto mrk" style="overflow:visible;pointer-events:none"></div>
        <div class="top"><div><div class="ur"></div><div class="dato"></div><div class="li"></div></div><div class="ve"></div></div><nav class="bar"></nav></section>
        <section class="s rum v" style="--pan:clamp(250px,35%,440px);--panb:clamp(330px,34%,440px)"><div class="scene"><canvas class="gl"></canvas><canvas class="ov"></canvas><div class="pk"></div><div class="ti"><h2></h2><span></span></div><button class="mini"></button><div class="hnt">Henter huset …</div></div><div class="pan"><div class="ind"></div><div class="fod"></div></div></section>
        <section class="s ark v"><div></div></section><div class="besked" hidden></div>`;
      const q = (x) => this._r.querySelector(x); this.$ = { start: q(".start"), foto: q(".foto"), mrk: q(".mrk"), fx: q(".fx"), ur: q(".ur"), dato: q(".dato"), li: q(".li"), ve: q(".ve"), bar: q(".bar"), rum: q(".rum"), scene: q(".scene"), gl: q(".gl"), ov: q(".ov"), pk: q(".pk"), ti: q(".ti"), mini: q(".mini"), hnt: q(".hnt"), ind: q(".ind"), fod: q(".fod"), ark: q(".ark"), bsk: q(".besked") };
      this._side = "start"; this._et = this._c.start_etage || Object.keys(this._c.etager)[0]; this._valgt = null; this._im = {}; this._op();
    }
    _op() {
      if (this._iv || !this.isConnected || !this.$) return; this._ab = new AbortController(); const o = { signal: this._ab.signal };
      this._iv = setInterval(() => { this._ur(); if (this._side !== "start" && Date.now() - this._roert > 3e5) this._hjem(); }, 1000); this._roert = Date.now();
      this.addEventListener("pointerdown", () => (this._roert = Date.now()), { ...o, capture: true, passive: true });
      this._ro = new ResizeObserver(() => this._maal()); this._ro.observe(this); this._styr(o); this._vejrAbo(); this._ur(); this._opd(true); if (this._side === "rum") this._rumOp();
    }
    _ned() { clearInterval(this._iv); this._iv = null; if (this._ab) this._ab.abort(); if (this._ro) this._ro.disconnect(); cancelAnimationFrame(this._raf); this._raf = 0; cancelAnimationFrame(this._fxr); this._fxr = 0; if (this._uns) { Promise.resolve(this._uns).then((f) => f && f()).catch(() => {}); this._uns = null; } if (this._d) { this._d.luk(); this._d = null; const n = this.$.gl.cloneNode(); this.$.gl.replaceWith(n); this.$.gl = n; } }
    _sig(t) { const b = this.$.bsk; b.textContent = t; b.hidden = false; clearTimeout(this._bt); this._bt = setTimeout(() => (b.hidden = true), 4500); }
    _kald(d, s, data, maal) { return this._h.callService(d, s, data || {}, maal).catch((e) => this._sig("Det lykkedes ikke: " + (e.message || "ukendt fejl"))); }
    _klik(el, f) { const t = Date.now(); el.addEventListener("click", (e) => { e.stopPropagation(); if (Date.now() - t < SPAER) return; f(e); }); }

    /* ---------- startskærm ---------- */
    _tz() { return (this._h && this._h.config && this._h.config.time_zone) || undefined; }
    _ur() { const n = new Date(), z = this._tz(), t = n.toLocaleTimeString("da-DK", { hour: "2-digit", minute: "2-digit", timeZone: z }).replace(".", ":"), d = n.toLocaleDateString("da-DK", { weekday: "long", day: "numeric", month: "long", timeZone: z }).replace(" den", ""); if (this.$.ur.textContent !== t) this.$.ur.textContent = t; const D = d[0].toUpperCase() + d.slice(1); if (this.$.dato.textContent !== D) this.$.dato.textContent = D; }
    _vejrAbo() { const c = this._c; if (!c.vejr || !this._h || !this._h.connection || this._uns) return; this._uns = this._h.connection.subscribeMessage((m) => { this._pr = (m && m.forecast) || []; this._vejr(); }, { type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: c.vejr }).catch(() => null); }
    _vejr() {
      const s = this._s(this._c.vejr), i = this._s(this._c.inde), ti = i ? (i.attributes.current_temperature ?? i.state) : null; if (doed(s)) { this.$.ve.innerHTML = `<p>Vejret er ikke tilgængeligt</p>`; return; }
      const v = VEJR[s.state] || [s.state, "weather-cloudy"], iDag = new Date().toDateString(), P = (this._pr || []).filter((p) => new Date(p.datetime).toDateString() !== iDag).slice(0, 3);
      const h = `<div class="nu"><ha-icon icon="mdi:${v[1]}"></ha-icon>${num(s.attributes.temperature)}°</div><p>${esc(v[0])}${ti != null && Number.isFinite(+ti) ? `<br>Inde ${num(ti)}°` : ""}</p><div class="pr">${P.map((p) => `<div>${new Date(p.datetime).toLocaleDateString("da-DK", { weekday: "short" }).slice(0, 3)}<ha-icon icon="mdi:${(VEJR[p.condition] || VEJR.cloudy)[1]}"></ha-icon><span>${num(p.temperature, 0)}/${num(p.templow, 0)}°</span></div>`).join("")}</div>`; if (this.$.ve._h !== h) { this.$.ve._h = h; this.$.ve.innerHTML = h; }
    }
    _tid() {   // 0 = dag, 1 = nat
      const s = this._s("sun.sun"), e = s ? +s.attributes.elevation : 10; return 1 - blid(-5, 1.5, e);
    }
    _foto() {
      const c = this._c, v = this._s(c.vejr), st = v ? v.state : "", mdr = +new Date().toLocaleDateString("en", { month: "numeric", timeZone: this._tz() }), sne = /snowy/.test(st), aar = sne ? "sne" : mdr >= 5 && mdr <= 10 ? "sommer" : "vinter", lys = /sunny|partlycloudy|clear|windy/.test(st) ? "dag" : "graa", n = this._tid();
      const vis = new Map(); const til = (k, op, kl, re) => { if (op > 0.01) vis.set(k, [op, kl, re]); };
      const F = c.fotos, R = c.rekt; if (n < 0.995) til(`${lys}-${aar}`, 1, ""); if (n > 0.005) til(`nat-${aar}`, n, "");
      const b = this._s(c.bil); this._bilH = b && b.state === "on"; if (this._bilH) { if (n < 0.995) til(`${lys}-${aar}-bil`, 1 - blid(0.75, 1, n), "b", R.bil); if (n > 0.005) til(`nat-${aar}-bil`, n, "b", R.bil); }
      if (n > 0.005) for (const [k, E] of Object.entries(c.vinduer || {})) { let m = 0; E.forEach((e) => { const s = this._s(e); if (s && s.state === "on") m = Math.max(m, e.startsWith("light.") ? 0.35 + 0.65 * ((s.attributes.brightness ?? 255) / 255) : 1); }); if (m) til(`nat-${aar}-${k}`, m * n, "l", R[k]); }
      vis.forEach(([op, kl, re], k) => { if (!F[k]) return; let i = this._im[k]; if (!i) { i = this._im[k] = new Image(); i.className = kl; i.alt = ""; i.decoding = "async"; if (re) Object.assign(i.style, { left: re[0] * 100 + "%", top: re[1] * 100 + "%", width: (re[2] - re[0]) * 100 + "%", height: (re[3] - re[1]) * 100 + "%" }); i.style.zIndex = kl === "l" ? 3 : kl === "b" ? 2 : 1; if (k.startsWith("nat")) i.style.zIndex = +i.style.zIndex + 3; if (kl === "l") i.style.zIndex = 9; this.$.foto.append(i); i.onload = () => requestAnimationFrame(() => (i.style.opacity = i._op)); i.src = F[k]; } i._op = op; if (i.complete && i.naturalWidth) i.style.opacity = op; });
      Object.entries(this._im).forEach(([k, i]) => { if (!vis.has(k)) { i._op = 0; i.style.opacity = 0; clearTimeout(i._t); i._t = setTimeout(() => { if (i._op === 0) { i.remove(); delete this._im[k]; } }, 2500); } });
      const fx = /snowy|hail/.test(st) ? "sne" : /rain|pour/.test(st) ? "regn" : st === "fog" ? "taage" : ""; if (fx !== this._fx) { this._fx = fx; this._fxStart(st === "pouring"); }
      const t = `${this._bilH && c.bil_pos ? `<div class="tag" style="left:${c.bil_pos[0] * 100}%;top:${c.bil_pos[1] * 100}%"><ha-icon icon="mdi:car"></ha-icon>Hjemme</div>` : ""}${(() => { const p = this._s(c.port); return p && c.port_pos && /open/.test(p.state) ? `<div class="tag" style="left:${c.port_pos[0] * 100}%;top:${c.port_pos[1] * 100}%"><ha-icon icon="mdi:garage-open" style="color:var(--amb)"></ha-icon>Porten er åben</div>` : ""; })()}`; if (this.$.mrk._h !== t) { this.$.mrk._h = t; this.$.mrk.innerHTML = t; }
    }
    _fxStart(kraft) {
      cancelAnimationFrame(this._fxr); this._fxr = 0; const c = this.$.fx, x = c.getContext("2d"), w = (c.width = this.clientWidth), h = (c.height = this.clientHeight); x.clearRect(0, 0, w, h); if (!this._fx || this._side !== "start" || matchMedia("(prefers-reduced-motion:reduce)").matches) return;
      const N = this._fx === "regn" ? (kraft ? 420 : 190) : this._fx === "sne" ? 220 : 7, P = [...Array(N)].map(() => [Math.random() * w, Math.random() * h, 0.4 + Math.random() * 0.6, Math.random() * 6.3]); let sid = 0;
      const t = (ts) => { this._fxr = requestAnimationFrame(t); if (ts - sid < 32) return; const dt = Math.min(0.1, (ts - sid) / 1000); sid = ts; x.clearRect(0, 0, w, h);
        if (this._fx === "regn") { x.strokeStyle = "rgba(205,220,240,.34)"; x.lineWidth = 1.2; x.beginPath(); P.forEach((p) => { p[1] += 950 * p[2] * dt; p[0] -= 70 * dt; if (p[1] > h) { p[1] = -20; p[0] = Math.random() * (w + 60); } x.moveTo(p[0], p[1]); x.lineTo(p[0] - 1.6, p[1] + 20 * p[2]); }); x.stroke(); }
        else if (this._fx === "sne") { x.fillStyle = "rgba(255,255,255,.85)"; x.beginPath(); P.forEach((p) => { p[1] += 62 * p[2] * dt; p[3] += dt; p[0] += Math.sin(p[3]) * 14 * dt; if (p[1] > h) { p[1] = -5; p[0] = Math.random() * w; } x.moveTo(p[0], p[1]); x.arc(p[0], p[1], 2.6 * p[2], 0, 6.3); }); x.fill(); }
        else P.forEach((p, i) => { p[0] += (8 + i * 2) * dt; if (p[0] > w * 1.5) p[0] = -w * 0.5; const y = h * (0.24 + i * 0.07), r = w * 0.6, g = x.createRadialGradient(p[0], y * 4, 0, p[0], y * 4, r); g.addColorStop(0, "rgba(206,214,222,.3)"); g.addColorStop(1, "rgba(206,214,222,0)"); x.save(); x.scale(1, 0.25); x.fillStyle = g; x.fillRect(p[0] - r, y * 4 - r, 2 * r, 2 * r); x.restore(); }); };
      this._fxr = requestAnimationFrame(t);
    }
    _opd(alt) {
      if (!this._h || !this.$) return; const c = this._c, ids = this._ids || (this._ids = [...new Set(["sun.sun", c.vejr, c.inde, c.bil, c.port, c.robot, c.effekt, c.pris, c.tv, ...Object.values(c.vinduer || {}).flat(), ...Object.values(c.etager).flatMap((e) => e.lamper.flatMap((l) => l.e))].filter(Boolean))]);
      const g = ids.map((i) => this._h.states[i]); if (!alt && this._g && g.every((s, i) => s === this._g[i])) return; this._g = g; this._vejrAbo();
      this._vejr(); this._foto(); const L = [], p = this._s(c.port), r = this._s(c.robot), w = this._s(c.effekt), k = this._s(c.pris);
      const lysAnt = Object.values(c.etager).reduce((n, e) => n + e.lamper.filter((l) => this._on(l)).length, 0); L.push(["lightbulb-group", lysAnt ? `${lysAnt} ${lysAnt === 1 ? "lampe" : "lamper"} tændt` : "Alt lys er slukket"]);
      if (p) L.push([/open/.test(p.state) ? "garage-open" : "garage", doed(p) ? "Garageporten: –" : p.state === "closed" ? "Garageporten er lukket" : p.state === "open" ? "Garageporten er åben" : p.state === "opening" ? "Garageporten åbner" : "Garageporten lukker"]);
      if (r) L.push(["robot-vacuum", { docked: "Støvsugeren er i dok", cleaning: "Støvsugeren kører", returning: "Støvsugeren kører hjem", paused: "Støvsugeren holder pause", idle: "Støvsugeren venter", error: "Støvsugeren har brug for hjælp" }[r.state] || "Støvsugeren: –"]);
      if (w) L.push(["lightning-bolt", `${doed(w) ? "–" : num(w.state, 0)} W${k ? ` · ${doed(k) ? "–" : (+k.state).toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kr.` : ""}`]);
      const h = L.map((l) => `<div><ha-icon icon="mdi:${l[0]}"></ha-icon>${esc(l[1])}</div>`).join(""); if (this.$.li._h !== h) { this.$.li._h = h; this.$.li.innerHTML = h; }
      const tv = this._s(c.tv), B = [["floor-plan", "Huset", "Rum", () => this._rumOp()], ["television", "Medier", tv && !doed(tv) && !/off|standby/.test(tv.state) ? "I gang" : "Klar", () => this._medier()], ["flash", "Energi", k && !doed(k) ? (+k.state).toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " kr." : "–", () => this._kort(c.energi)], ["view-grid", "Mere", "Oversigt", () => this._gaa(c.mere || "/")]];
      if (!this.$.bar.children.length) B.forEach((b, i) => { const e = document.createElement("button"); e.innerHTML = `<ha-icon icon="mdi:${b[0]}"></ha-icon><span>${b[1]}<b></b></span>`; e.onclick = () => this._B[i][3](); this.$.bar.append(e); }); this._B = B; B.forEach((b, i) => { const e = this.$.bar.children[i].querySelector("b"); if (e.textContent !== b[2]) e.textContent = b[2]; });
      if (this._side === "rum") { this._lampOpd(); this._panel(); this._tegn(); } if (this._kp && this._kp.el) this._kp.el.hass = this._h;
    }
    _maal() {
      const w = this.clientWidth, h = this.clientHeight; if (!w || !h) return; const a = this._c.foto_format || 0.75, fx = this._c.fokus || [0.5, 0.6]; let W = w, H = w / a; if (H < h) { H = h; W = h * a; } const s = { width: W + "px", height: H + "px", left: (w - W) * fx[0] + "px", top: (h - H) * fx[1] + "px" }; Object.assign(this.$.foto.style, s); Object.assign(this.$.mrk.style, s); this._fxStart(); this._passer(); this._tegn();
    }
    _gaa(p) { history.pushState(null, "", p); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } })); }
    _vis(s) { this._side = s; this.$.start.classList.toggle("v", s !== "start"); this.$.rum.classList.toggle("v", s !== "rum"); this._fxStart(); }
    _hjem() { this._arkLuk(); this._valgt = null; this._vis("start"); }

    /* ---------- ark med de kort, der allerede findes ---------- */
    _arkLuk() { this.$.ark.classList.add("v"); this.$.ark.firstElementChild.innerHTML = ""; this._kp = null; }
    _arkOp(t) { const d = this.$.ark.firstElementChild; d.innerHTML = `<div class="hv"><h3>${esc(t)}</h3><button class="k">Luk</button></div><div class="sl"></div>`; d.querySelector(".k").onclick = () => this._arkLuk(); this.$.ark.onclick = (e) => { if (e.target === this.$.ark) this._arkLuk(); }; this.$.ark.classList.remove("v"); return d.querySelector(".sl"); }
    _medier() { const s = this._arkOp("Medier"); s.className = "chips"; (this._c.medier || []).forEach((m) => { const b = document.createElement("button"); b.textContent = m.navn; this._klik(b, () => this._kort(m)); s.append(b); }); }
    async _kort(m) {
      if (!m) return; const s = this._arkOp(m.navn), mit = (this._kp = {}); s.textContent = "Henter …"; try { let k = m.kort; if (!k) { const c = await this._h.callWS({ type: "lovelace/config", url_path: m.fra }), f = (o) => { if (!o || typeof o !== "object") return null; if (o.popup_card && o.entity === m.entity && (!m.kort_type || o.popup_card.type === m.kort_type)) return o.popup_card; for (const q of Object.values(o)) { const r = f(q); if (r) return r; } return null; }; k = f(c); } if (!k) throw new Error("kortet findes ikke"); const H = await window.loadCardHelpers(), e = await H.createCardElement(k); e.hass = this._h; if (this._kp !== mit) return; s.textContent = ""; s.append(e); mit.el = e; } catch (e) { s.textContent = "Kunne ikke vises: " + (e.message || e); }
    }

    /* ---------- dukkehus ---------- */
    _on(l) { return l.e.some((e) => { const s = this._s(e); return s && s.state === "on"; }); }
    _farve(l) { const s = l.e.map((e) => this._s(e)).find((q) => q && q.state === "on"); if (!s) return null; const a = s.attributes, c = a.rgb_color || [255, 190, 120], b = a.brightness != null ? a.brightness / 255 : 1; return { c, b: 0.12 + 0.88 * b }; }
    _rumOp() {
      this._vis("rum"); this._lampOpd(); this._panel(); this._etage(); if (this._d) { this._tegn(); return; } this.$.hnt.hidden = false;
      try { this._d = new Dukkehus(this.$.gl, this._c.etager); } catch (e) { this.$.hnt.textContent = "Denne skærm kan ikke vise huset i 3D. Brug listen herunder."; return; }
      const d = this._d, ander = Object.keys(this._c.etager).filter((k) => k !== this._et); d.hent(this._et).then(async () => { if (this._d !== d) return; this.$.hnt.hidden = true; this._passer(true); this._tegn(); for (const k of ander) await d.hent(k); this._tegn(); }).catch((e) => { if (this._d === d) this.$.hnt.textContent = "Huset kunne ikke hentes: " + e.message; });
    }
    _etage() { const E = this._c.etager, a = Object.keys(E).find((k) => k !== this._et); this.$.ti.firstElementChild.textContent = E[this._et].navn; this.$.mini.textContent = a ? E[a].navn : ""; this.$.mini.hidden = !a; this.$.pk.innerHTML = ""; const e = E[this._et];
      this._rn = Object.entries(e.rum).map(([k, r]) => { const d = document.createElement("div"); d.className = "nv"; d.textContent = r.navn; this.$.pk.append(d); return { r, d }; });
      this._lb = e.lamper.map((l) => { const b = document.createElement("button"); b.className = "la"; b.innerHTML = "<i></i>"; b.setAttribute("aria-label", l.n); this._klik(b, () => { if (!this._trak) this._skift(l); this._trak = false; }); this.$.pk.append(b); const P = l.p, m = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length, s[2] + p[2] / P.length], [0, 0, 0]); return { l, b, m }; }); this._lampOpd(); }
    _skift(l) { const on = this._on(l), E = l.e.filter((e) => !doed(this._s(e))); if (!E.length) return this._sig(`${l.n} har ikke forbindelse lige nu`); this._kald("homeassistant", on ? "turn_off" : "turn_on", {}, { entity_id: E }); }
    _lampOpd() { const n = this._c.etager[this._et].lamper.filter((l) => this._on(l)).length; this.$.ti.lastElementChild.textContent = n ? `${n} ${n === 1 ? "lampe" : "lamper"} tændt` : "Alt lys er slukket"; (this._lb || []).forEach((q) => { const f = this._farve(q.l); q.b.classList.toggle("on", !!f); q.b.classList.toggle("ud", q.l.e.every((e) => doed(this._s(e)))); if (f) q.b.style.setProperty("--c", `rgb(${f.c.join(",")})`); }); }
    _lysVek(k) { const L = new Float32Array(72); this._c.etager[k].lamper.forEach((l, i) => { const f = this._farve(l); if (f) f.c.forEach((c, j) => (L[i * 3 + j] = Math.pow(c / 255, 2.2) * f.b * f.b * 1.0)); }); return L; }
    _passer(nyt) {
      const e = this._c.etager[this._et], w = this.$.scene.clientWidth, h = this.$.scene.clientHeight; if (!w || !h) return; const asp = w / h, g = asp < 1.45 ? 0.72 : 0.36, p = (asp < 1.45 ? 52 : 47) * RAD, [W, D] = e.maal, c = { x: W / 2, y: D / 2, z: 0.3, g, p, fov: 26 * RAD, r: 30 }; let lo = 10, hi = 120;
      for (let i = 0; i < 22; i++) { c.r = (lo + hi) / 2; const K = kamera(c, asp); let ok = true; [[-0.3, -0.3], [W + 0.3, -0.3], [W + 0.3, D + 0.3], [-0.3, D + 0.3]].forEach(([x, y]) => [-0.3, 1.4].forEach((z) => { const q = proj(K, x, y, z); if (Math.abs(q[0]) > 0.965 || q[1] > 0.72 || q[1] < -0.95) ok = false; })); ok ? (hi = c.r) : (lo = c.r); }
      this._std = c; if (nyt || !this._k) this._k = { ...c }; else if (!this._valgt && !this._roerte) this._k = { ...c };
    }
    _flyv(m, ms = 750) { const a = { ...this._k }, t0 = performance.now(); let dg = m.g - a.g; dg = Math.atan2(Math.sin(dg), Math.cos(dg)); cancelAnimationFrame(this._fly); const t = (n) => { const f = blid(0, 1, (n - t0) / ms); ["x", "y", "z", "p", "r"].forEach((q) => (this._k[q] = a[q] + (m[q] - a[q]) * f)); this._k.g = a.g + dg * f; this._tegn(); if (f < 1) this._fly = requestAnimationFrame(t); }; this._fly = requestAnimationFrame(t); }
    _vaelg(k) {
      this._valgt = k; this._panel(true); if (!this._std) return; if (!k) { this._roerte = false; this._flyv(this._std); return; } const r = this._c.etager[this._et].rum[k], X = r.p.map((q) => q[0]), Y = r.p.map((q) => q[1]), w = Math.max(...X) - Math.min(...X), d = Math.max(...Y) - Math.min(...Y); this._flyv({ ...this._k, x: (Math.max(...X) + Math.min(...X)) / 2, y: (Math.max(...Y) + Math.min(...Y)) / 2, z: 0.3, p: Math.max(this._k.p, 54 * RAD), r: Math.min(this._std.r, this._std.r * klem(Math.max(w, d * 1.2) / 9.5, 0.42, 0.9)) });
    }
    _styr(o) {
      const s = this.$.scene, P = new Map(); let paa = false, st = null, sid = 0, af = 0, sidT = 0;
      this.$.mini.addEventListener("click", (e) => { e.stopPropagation(); const E = Object.keys(this._c.etager); this._et = E[(E.indexOf(this._et) + 1) % E.length]; this._valgt = null; this._roerte = false; this._etage(); this._passer(true); this._panel(true); this._tegn(); }, o);
      s.addEventListener("pointerdown", (e) => { if (e.target.closest(".mini")) return; paa = !!e.target.closest(".la"); this._trak = false; if (!paa) s.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); cancelAnimationFrame(this._fly); st = P.size === 1 ? [e.clientX, e.clientY, Date.now()] : null; af = 0; }, o);
      s.addEventListener("pointermove", (e) => { const v = P.get(e.pointerId); if (!v || !this._k) return; const nu = [e.clientX, e.clientY], k = this._k;
        if (P.size === 1) { if (st && Math.hypot(nu[0] - st[0], nu[1] - st[1]) > 8) { st = null; this._trak = true; try { s.setPointerCapture(e.pointerId); } catch (_) {} } if (!st) { k.g -= (nu[0] - v[0]) * 0.006; k.p = klem(k.p + (nu[1] - v[1]) * 0.005, 18 * RAD, 88 * RAD); this._roerte = true; } }
        else { const an = [...P.entries()].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(nu[0] - an[0], nu[1] - an[1]); if (af) k.r = klem((k.r * af) / a, 5, 90); af = a; const f = (k.r * Math.tan(k.fov / 2) * 2) / s.clientHeight / 2, dx = (nu[0] - v[0]) * f, dy = (nu[1] - v[1]) * f; k.x = klem(k.x - dx * Math.cos(k.g) - dy * Math.sin(k.g), -2, 21); k.y = klem(k.y + dx * Math.sin(k.g) - dy * Math.cos(k.g), -2, 11); this._roerte = true; }
        P.set(e.pointerId, nu); this._tegn(); }, o);
      const op = (e) => { if (!P.delete(e.pointerId)) return; af = 0; if (paa || !st || e.type !== "pointerup" || P.size || Date.now() - st[2] > 600) return; st = null; const n = Date.now(); if (n - sidT < 320) { sidT = 0; this._roerte = false; this._vaelg(null); return; } sidT = n; const k = this._ram(e.clientX, e.clientY); if (k && k !== this._valgt) this._vaelg(k); else if (!k && this._valgt) this._vaelg(null); };
      s.addEventListener("pointerup", op, o); s.addEventListener("pointercancel", op, o);
      s.addEventListener("wheel", (e) => { if (!this._k) return; e.preventDefault(); this._k.r = klem(this._k.r * (1 + Math.sign(e.deltaY) * 0.08), 5, 90); this._roerte = true; this._tegn(); }, { ...o, passive: false });
    }
    _ram(X, Y) { const b = this.$.scene.getBoundingClientRect(), K = this._K; if (!K) return null; const nx = ((X - b.left) / b.width) * 2 - 1, ny = 1 - ((Y - b.top) / b.height) * 2, d = [0, 1, 2].map((i) => K.f[i] + (K.s[i] * nx * K.asp + K.u[i] * ny) / K.t); if (d[2] >= 0) return null; const t = -K.ef[2] / d[2], x = K.ef[0] + d[0] * t, y = -(K.ef[1] + d[1] * t); const r = Object.entries(this._c.etager[this._et].rum).find(([, q]) => iPoly(x, y, q.p)); return r ? r[0] : null; }
    _tegn() { if (this._side === "rum" && this._d && !this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this._mal(); }); }
    _mal() {
      const d = this._d, k = this._k; if (!d || !k || !this.isConnected) return; const w = this.$.scene.clientWidth, h = this.$.scene.clientHeight, dp = Math.min(2, devicePixelRatio || 1), c = this.$.gl, W = Math.round(w * dp), H = Math.round(h * dp); if (!W || !H) return; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; this.$.ov.width = W; this.$.ov.height = H; }
      const g = d.g, K = (this._K = kamera(k, w / h)), n = this._tid(), A = [1.15, 1.1, 1.02].map((v, i) => v * (1 - n) + [0.2, 0.25, 0.36][i] * n); g.disable(g.SCISSOR_TEST); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); d.tegn(this._et, K, [0, 0, W, H], this._lysVek(this._et), A);
      const an = Object.keys(this._c.etager).find((q) => q !== this._et); if (an && d.D[an]) { const b = this.$.mini.getBoundingClientRect(), s = this.$.scene.getBoundingClientRect(), vp = [Math.round((b.left - s.left) * dp), Math.round(H - (b.bottom - s.top) * dp + 24 * dp), Math.round(b.width * dp), Math.round(b.height * dp - 24 * dp)], m = this._c.etager[an].maal; g.enable(g.SCISSOR_TEST); g.scissor(...vp); g.clear(g.DEPTH_BUFFER_BIT); d.tegn(an, kamera({ x: m[0] / 2, y: m[1] / 2, z: 0.3, g: k.g, p: 48 * RAD, fov: 26 * RAD, r: m[0] * 2.25 }, vp[2] / vp[3]), vp, this._lysVek(an), A); g.disable(g.SCISSOR_TEST); }
      const o = this.$.ov.getContext("2d"); o.setTransform(dp, 0, 0, dp, 0, 0); o.clearRect(0, 0, w, h); const S = (x, y, z) => { const q = proj(K, x, y, z); return [((q[0] + 1) / 2) * w, ((1 - q[1]) / 2) * h, q[2]]; }, e = this._c.etager[this._et];
      o.globalCompositeOperation = "lighter"; e.lamper.forEach((l) => { const f = this._farve(l); if (!f) return; l.p.forEach((p) => { const q = S(...p), r = (h * 0.55) / q[2] / Math.tan(k.fov / 2), G = o.createRadialGradient(q[0], q[1], 0, q[0], q[1], r); G.addColorStop(0, `rgba(${f.c.join(",")},${0.85 * f.b})`); G.addColorStop(0.12, `rgba(${f.c.join(",")},${0.4 * f.b})`); G.addColorStop(1, `rgba(${f.c.join(",")},0)`); o.fillStyle = G; o.fillRect(q[0] - r, q[1] - r, 2 * r, 2 * r); }); }); o.globalCompositeOperation = "source-over";
      if (this._valgt && e.rum[this._valgt]) { o.beginPath(); e.rum[this._valgt].p.forEach((p, i) => { const q = S(p[0], p[1], 0.03); i ? o.lineTo(q[0], q[1]) : o.moveTo(q[0], q[1]); }); o.closePath(); o.fillStyle = "rgba(255,190,90,.10)"; o.fill(); o.strokeStyle = "#ffcf6b"; o.lineWidth = 2.5; o.lineJoin = "round"; o.stroke(); }
      const B = (this._lb || []).map((q) => { const s = S(q.m[0], q.m[1], Math.min(0.9, q.m[2])); return { q, x: s[0], y: s[1] }; }); for (let i = 0; i < 14; i++) for (let a = 0; a < B.length; a++) for (let b = a + 1; b < B.length; b++) { const u = B[a], v = B[b]; let dx = v.x - u.x, dy = v.y - u.y, l = Math.hypot(dx, dy); if (l >= 31) continue; if (l < 0.5) { dx = 1; dy = 0.3; l = 1; } const m = (31 - l) / 2 / l; u.x -= dx * m; u.y -= dy * m; v.x += dx * m; v.y += dy * m; }
      B.forEach((b) => (b.q.b.style.transform = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px)`)); (this._rn || []).forEach(({ r, d: el }) => { const s = S(r.m[0], r.m[1], 0.05); el.style.transform = `translate(-50%,-50%) translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px)`; });
    }
    _panel(tving) {
      const E = this._c.etager[this._et], I = this.$.ind, v = this._valgt, rb = this._s(this._c.robot); const fod = v ? `r:${!!E.rum[v].areal}:${rb && rb.state}` : "a"; 
      if (this.$.fod._h !== fod || tving) { this.$.fod._h = fod; this.$.fod.innerHTML = ""; const k = (t, f, c = "", dis) => { const b = document.createElement("button"); b.className = "k " + c; b.innerHTML = t; b.disabled = !!dis; this._klik(b, f); this.$.fod.append(b); }; if (v) { k(`<ha-icon icon="mdi:arrow-left"></ha-icon>Hele etagen`, () => this._vaelg(null)); if (E.rum[v].areal && rb) k(`<ha-icon icon="mdi:robot-vacuum"></ha-icon>${rb.state === "cleaning" ? "Støvsuger nu" : "Støvsug her"}`, () => { this._kald("vacuum", "clean_area", { cleaning_area_id: [E.rum[v].areal] }, { entity_id: this._c.robot }); this._sig(`Støvsugeren er sendt til ${E.rum[v].navn}`); }, "a", doed(rb) || rb.state === "cleaning"); } k(`<ha-icon icon="mdi:home"></ha-icon>Hjem`, () => this._hjem()); }
      if (!v) { const h = Object.entries(E.rum).map(([k, r]) => { const L = E.lamper.filter((l) => l.r === k), n = L.filter((l) => this._on(l)).length; return `<button data-k="${esc(k)}" class="${n ? "on" : ""}">${esc(r.navn)}<small>${!L.length ? "Ingen lamper" : n ? `${n} tændt` : "Slukket"}</small></button>`; }).join(""); if (I._h !== h) { I._h = h; I.innerHTML = `<div class="chips">${h}</div>`; I.querySelectorAll("[data-k]").forEach((b) => (b.onclick = () => this._vaelg(b.dataset.k))); } return; }
      const L = E.lamper.filter((l) => l.r === v), sign = "v" + v; if (I._h !== sign) { I._h = sign; I.innerHTML = `<div class="hv"><h3>${esc(E.rum[v].navn)}</h3></div>${L.map((l, i) => `<div class="lp" data-i="${i}"><button class="nm">${esc(l.n)}<small></small></button><input type="range" min="1" max="100" aria-label="Lysstyrke for ${esc(l.n)}"><button class="kn" aria-label="Tænd eller sluk ${esc(l.n)}"></button></div>`).join("") || `<p style="opacity:.7;font-size:18px">Her er ingen lamper i Home Assistant.</p>`}`;
        I.querySelectorAll(".lp").forEach((d) => { const l = L[+d.dataset.i], r = d.querySelector("input"); this._klik(d.querySelector(".kn"), () => this._skift(l)); d.querySelector(".nm").onclick = () => { const e = new Event("hass-more-info", { bubbles: true, composed: true }); e.detail = { entityId: l.e[0] }; this.dispatchEvent(e); }; r.oninput = () => (r._i = Date.now()); r.onchange = () => { r._i = Date.now(); const E2 = l.e.filter((e) => e.startsWith("light.") && !doed(this._s(e))); if (E2.length) this._kald("light", "turn_on", { brightness_pct: +r.value }, { entity_id: E2 }); }; }); }
      I.querySelectorAll(".lp").forEach((d) => { const l = L[+d.dataset.i], on = this._on(l), ud = l.e.every((e) => doed(this._s(e))), s = this._s(l.e[0]), r = d.querySelector("input"), dm = s && (s.attributes.supported_color_modes || []).some((m) => m !== "onoff"); d.querySelector(".kn").classList.toggle("on", on); d.querySelector(".kn").disabled = ud; r.style.visibility = dm && !ud ? "" : "hidden"; const f = this._s(l.e.find((e) => { const q = this._s(e); return q && q.state === "on"; }) || l.e[0]), b = f && f.attributes.brightness; if (!r._i || Date.now() - r._i > 2500) r.value = on && b != null ? Math.round((b / 255) * 100) : on ? 100 : 1; d.querySelector("small").textContent = ud ? "Ikke tilgængelig" : on ? (b != null ? Math.round((b / 255) * 100) + " %" : "Tændt") : "Slukket"; });
    }
  }
  if (!customElements.get("hjem-hus-card")) customElements.define("hjem-hus-card", Hus);
  (window.customCards = window.customCards || []).push({ type: "hjem-hus-card", name: "Huset", description: "Huset udefra og som drejeligt dukkehus" }); console.info("hjem-hus " + VERSION);
})();
