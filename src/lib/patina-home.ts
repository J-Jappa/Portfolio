// @ts-nocheck
// Patina on the home page: the Monty wireframe in the background, baked
// growth over it and around the motto.
//
// Ported from option G9 on the jasperjapp.com 2.0 design canvas. The growth
// is grown once in the Patina Growth Lab and baked to public/patina/home-<seed>.json
// (see the doc "Patina on jasperjapp.com"); this file only draws it.
//
// - Stage: 0 to 12. The home page passes the number of finished projects.
// - Season: Sydney's season sets the colours (auto), or pass one.
// - Seed: one of eight baked growths. The home page picks one per day, so the
//   plant looks the same all day and changes tomorrow.

export type PatinaOpts = {
  bg: HTMLCanvasElement | null;
  mottoCanvas?: HTMLCanvasElement | null;
  mottoSpan?: HTMLElement | null;
  mottoHost?: HTMLElement | null;
  work?: HTMLElement | null;
  /** The nav bar. On load Monty is fitted between it and the first project. */
  header?: HTMLElement | null;
  /** Phones: a box in the page that Monty sits in and scrolls with */
  montyStage?: HTMLElement | null;
  stage: number;
  seed: number;
  season?: "auto" | "spring" | "summer" | "autumn" | "winter";
  style?: "line" | "natural";
  mark?: "cross" | "burst" | "dot" | "ring";
  plantColour?: "season" | "mono" | "duo";
  accent?: string;
  base?: string;
  /** false: scrolling the page does not grow the motto's vines */
  scroll?: boolean;
};

export const PATINA_SEEDS = [1406, 2718, 3141, 5150, 6626, 7331, 8128, 9042];

/** Same seed for the whole Sydney day, a different one tomorrow. */
export function seedForToday(): number {
  let day = Math.floor(Date.now() / 86400000);
  try {
    const p = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date());
    const g = (t) => Number(p.find((x) => x.type === t).value);
    day = Math.floor(Date.UTC(g("year"), g("month") - 1, g("day")) / 86400000);
  } catch (e) {}
  return PATINA_SEEDS[((day % PATINA_SEEDS.length) + PATINA_SEEDS.length) % PATINA_SEEDS.length];
}

// Prepared growth per seed, shared by the home page and the dock so the
// dock can draw on the same frame it appears (no pop during the move).
const PT = {};
// How far the motto's vines have grown right now. They carry across a page
// change (the vines move with the motto into the nav bar and back), hold a
// moment after they land, then shrink back down unless hovered.
const KEEP = "jj-motto-g";
function keepGet() { try { return Math.max(0, Math.min(1, parseFloat(sessionStorage.getItem(KEEP)) || 0)); } catch (e) { return 0; } }
function keepSet(v) { try { sessionStorage.setItem(KEEP, v.toFixed(3)); } catch (e) {} }

class PatinaHome {
  constructor(o) {
    this.o = Object.assign({ season: "auto", style: "line", mark: "cross", plantColour: "season", accent: "#FF4D00", base: "/patina/" }, o);
    this.cv = o.bg;
    this.cur = null; // { x, y, f, a } in screen px, eased toward the fit
    this.box = null; // Monty's projected extent at f = 1, over every yaw
    this.yaw = 0.9; this.mx = 0; this.my = 0; this.last = 0; this.g = 0; this.t0 = 0;
    this.keep = keepGet(); this.mg = this.keep; this.mHover = 0; this.scrolled = 0;
    this.saved = this.keep;
    this.holdUntil = this.keep > 0.01 ? performance.now() + 1500 : 0;
    this.geo = null; this.tmp = [0, 0, 0]; this.bloom = {};
    this.pt = null; this.ptT0 = 0; this.ptStage = -1;
    this.alive = true;
    try { this.reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { this.reduce = false; }
  }

  start() {
    const dec = (b, T) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new T(u.buffer); };
    if (this.cv) fetch(this.o.base + "monty-mesh.json").then((r) => r.json()).then((d) => {
      if (!this.alive) return;
      const V = dec(d.v, Int16Array);
      this.geo = { V: V, E: dec(d.e, Uint16Array), S: d.s, n: V.length / 3 };
      this.P = new Float32Array(this.geo.n * 2);
      this.box = this.measure();
    }).catch(() => {});
    const seed = this.o.seed;
    if (PT[seed]) this.pt = PT[seed];
    else fetch(this.o.base + "home-" + seed + ".json").then((r) => r.json()).then((d) => {
      PT[seed] = PT[seed] || this.prepPatina(d);
      if (!this.alive) return;
      this.pt = PT[seed]; this.ptStage = -1; this.bloom = {};
    }).catch(() => {});
    this.onMove = (e) => {
      const w = window.innerWidth || 1, h = window.innerHeight || 1;
      this.mx = (e.clientX / w - 0.5) * 2; this.my = (e.clientY / h - 0.5) * 2;
    };
    window.addEventListener("pointermove", this.onMove, { passive: true });
    const host = this.o.mottoHost;
    if (host) {
      this.onIn = () => { this.mHover = 1; }; this.onOut = () => { this.mHover = 0; };
      host.addEventListener("pointerenter", this.onIn); host.addEventListener("pointerleave", this.onOut);
      host.addEventListener("focus", this.onIn); host.addEventListener("blur", this.onOut);
    }
    const tick = (t) => {
      if (!this.alive) return;
      this.raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      // (every frame while Monty tracks the page on a phone, so he moves
      // with the scroll rather than in steps)
      if (this.last && t - this.last < 33 && !this.follow) return;
      const dt = this.last ? Math.min(100, t - this.last) : 33;
      this.last = t;
      this.scrolled = Math.max(0, window.scrollY || 0);
      if (this.cv) this.draw(dt);
      this.drawMotto(dt);
    };
    this.raf = requestAnimationFrame(tick);
    // first frame now, so the motto's vines are there before any snapshot
    if (this.pt) this.drawMotto(0);
  }

  stop() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("pointermove", this.onMove);
    const host = this.o.mottoHost;
    if (host && this.onIn) {
      host.removeEventListener("pointerenter", this.onIn); host.removeEventListener("pointerleave", this.onOut);
      host.removeEventListener("focus", this.onIn); host.removeEventListener("blur", this.onOut);
    }
  }

  draw(dt) {
    const cv = this.cv;
    if (!cv || !this.geo) return;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const p = Math.min(1, this.scrolled / 600);
    if (!this.t0) this.t0 = performance.now();
    const intro = this.reduce ? 1 : Math.min(1, (performance.now() - this.t0) / 3200);
    this.g = 0.72 * (intro * intro * (3 - 2 * intro)) + 0.28 * p;
    // At the top: the whole car fits the gap between the nav bar and the
    // first project. Scrolling down: it grows and drifts to the centre
    // behind the panels, and fades.
    const fit = this.fit(w, h), dist = 9;
    this.follow = !!fit.follow;
    const tg = fit.follow
      ? { x: fit.x, y: fit.y, f: fit.f, a: 0.5 - 0.2 * fit.pin }
      : { x: fit.x + (0.5 * w - fit.x) * p, y: fit.y + (0.5 * h - fit.y) * p, f: fit.f + (fit.fEnd - fit.f) * p, a: 0.5 + (0.22 - 0.5) * p };
    if (!this.cur || fit.follow) this.cur = Object.assign({}, tg);
    const c = this.cur, k = Math.min(1, dt * 0.005);
    c.x += (tg.x - c.x) * k; c.y += (tg.y - c.y) * k; c.f += (tg.f - c.f) * k; c.a += (tg.a - c.a) * k;
    if (!this.reduce) this.yaw += dt * 0.0001;
    const yaw = this.yaw + this.mx * 0.35, pitch = 0.3 + this.my * 0.12;
    const f = c.f, cx = c.x, cy = c.y;
    const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const proj = (x, y, z, o) => {
      const x1 = x * cyw - z * syw, z1 = x * syw + z * cyw;
      const y2 = y * cp + z1 * sp, z2 = -y * sp + z1 * cp;
      const d = Math.max(0.5, dist + z2);
      o[0] = cx + x1 * f / d; o[1] = cy - y2 * f / d; o[2] = d;
    };
    const g = this.geo, V = g.V, S = g.S, P = this.P, o = this.tmp;
    for (let i = 0; i < g.n; i++) { proj(V[i * 3] / S, V[i * 3 + 1] / S, V[i * 3 + 2] / S, o); P[i * 2] = o[0]; P[i * 2 + 1] = o[1]; }
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    // Monty fades out once the work section has scrolled past
    let vis = 1;
    if (this.o.work) { const rb = this.o.work.getBoundingClientRect().bottom - cv.getBoundingClientRect().top; vis = Math.max(0, Math.min(1, (rb - h * 0.2) / (h * 0.45))); vis = vis * vis; }
    ctx.globalAlpha = c.a * vis * (w < 700 && !fit.follow ? 0.6 : 1); ctx.strokeStyle = "#D8D2C4"; ctx.lineWidth = 0.6; ctx.beginPath();
    const E = g.E;
    for (let e = 0; e < E.length; e += 2) { const a = E[e] * 2, b = E[e + 1] * 2; ctx.moveTo(P[a], P[a + 1]); ctx.lineTo(P[b], P[b + 1]); }
    ctx.stroke();
    if (vis > 0.01 && this.pt) this.drawPatina(ctx, proj, f, dist, c.a / 0.5 * vis);
    ctx.globalAlpha = 1;
  }

  // Monty's projected extent at unit scale, over a full turn and the pitch
  // range the pointer can give, so the fitted size never pulses as it spins.
  measure() {
    const g = this.geo, V = g.V, S = g.S, dist = 9;
    let L = 0, R = 0, U = 0, D = 0;
    for (let yi = 0; yi < 24; yi++) {
      const yaw = yi / 24 * Math.PI * 2, cyw = Math.cos(yaw), syw = Math.sin(yaw);
      for (const pitch of [0.18, 0.3, 0.42]) {
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        for (let i = 0; i < g.n; i += 3) {
          const x = V[i * 3] / S, y = V[i * 3 + 1] / S, z = V[i * 3 + 2] / S;
          const x1 = x * cyw - z * syw, z1 = x * syw + z * cyw;
          const y2 = y * cp + z1 * sp, z2 = -y * sp + z1 * cp;
          const d = Math.max(0.5, dist + z2), px = x1 / d, py = -y2 / d;
          if (px < L) L = px; if (px > R) R = px; if (py < U) U = py; if (py > D) D = py;
        }
      }
    }
    return { L: L, R: R, U: U, D: D };
  }

  // Where Monty sits at the top of the page, in screen px.
  fit(w, h) {
    const b = this.box || { L: -0.4, R: 0.4, U: -0.12, D: 0.12 };
    const hb = this.o.header ? this.o.header.getBoundingClientRect().bottom + (window.scrollY || 0) : 64;
    const wt = this.o.work ? this.o.work.getBoundingClientRect().top + (window.scrollY || 0) : h;
    const top = hb + 24, bot = Math.min(wt, h) - 24;
    const gapH = Math.max(120, bot - top), bw = b.R - b.L, bh = b.D - b.U;
    let f, x, y;
    // Phones with a stage: at the top Monty sits whole in his own space
    // between the intro and the first project. Scrolling, he rides up with
    // it until he reaches the middle of the screen, then stays there behind
    // the cards as they pass over him (and fades as the work ends).
    const st = this.o.montyStage;
    if (w < 640 && st && st.offsetHeight > 0) {
      const r = st.getBoundingClientRect();
      f = Math.min((r.width * 0.92) / bw, (r.height * 0.9) / bh);
      const cy = Math.max(r.top + r.height / 2, h * 0.5);
      x = r.left + r.width / 2 - (b.L + b.R) / 2 * f;
      y = cy - (b.U + b.D) / 2 * f;
      const pin = Math.max(0, Math.min(1, (h * 0.5 - (r.top + r.height / 2)) / (h * 0.5)));
      return { f: f, x: x, y: y, fEnd: f, follow: true, pin: pin };
    }
    if (w < 700) {
      // Phones: full width, along the bottom of the gap, behind the text
      f = Math.min((w * 0.92) / bw, (gapH * 0.5) / bh);
      x = w / 2 - (b.L + b.R) / 2 * f;
      y = bot - b.D * f;
    } else {
      // Wider: the right-hand part of the screen, beside the text
      const x0 = w * 0.44, x1 = w - Math.max(24, w * 0.04);
      f = Math.min((x1 - x0) / bw, (gapH * 0.92) / bh);
      x = (x0 + x1) / 2 - (b.L + b.R) / 2 * f;
      y = (top + bot) / 2 - (b.U + b.D) / 2 * f;
    }
    // Scrolled: a little larger and centred behind the panels, never wider
    // than about 80% of the screen
    const fEnd = Math.min(f * 1.3, (w * 0.8) / bw);
    return { f: f, x: x, y: y, fEnd: fEnd };
  }

  // The motto starts bare. Hover, focus or scroll brings vines out around it.
  drawMotto(dt) {
    const cv = this.o.mottoCanvas;
    if (!cv) return;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const sc = this.o.scroll === false ? 0 : Math.min(1, this.scrolled / 450) * 0.85;
    const hold = performance.now() < this.holdUntil ? this.keep : 0;
    const target = Math.max(this.mHover, sc, hold);
    this.mg += (target - this.mg) * Math.min(1, dt * (target > this.mg ? 0.0022 : 0.0012));
    if (Math.abs(this.mg - this.saved) > 0.01 || (this.mg < 0.01 && this.saved >= 0.01)) { this.saved = this.mg < 0.01 ? 0 : this.mg; keepSet(this.saved); }
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    if (this.pt) this.drawMottoPatina(ctx, cv, this.palette());
  }

  seasonName() {
    const s = this.o.season || 'auto';
    if (s !== 'auto') return s;
    let m = new Date().getMonth();
    try { m = parseInt(new Date().toLocaleString('en-AU', { timeZone: 'Australia/Sydney', month: 'numeric' }), 10) - 1; } catch (e) {}
    if (m === 11 || m <= 1) return 'summer';
    if (m <= 4) return 'autumn';
    if (m <= 7) return 'winter';
    return 'spring';
  }

  palette() {
    const P = {
      spring: { stem: '#7FA35C', leaf: ['#8DBB64', '#A9CF7E', '#6F9E4C'], petal: '#F5F0E8', blush: '#E7B3C3', centre: '#F2C14E', fs: 1, every: 6 },
      summer: { stem: '#5E8A44', leaf: ['#5E8F3E', '#77A84E', '#4C7A34'], petal: '#F6E6B4', blush: '#F0C46A', centre: '#E58A2B', fs: 0.8, every: 5 },
      autumn: { stem: '#8A6A44', leaf: ['#C9773A', '#A4552B', '#D9A043'], petal: '#E9D2B8', blush: '#C98F6B', centre: '#B5652A', fs: 0.55, every: 6 },
      winter: { stem: '#6E7670', leaf: ['#7C8A82', '#93A39A'], petal: '#E8EEF2', blush: '#C9D6DE', centre: '#BFD0D8', fs: 0.35, every: 10 }
    };
    return P[this.seasonName()] || P.spring;
  }

  openAmt(key, visible) {
    if (!visible) { delete this.bloom[key]; return 0; }
    const now = performance.now();
    if (this.reduce) return 1;
    if (this.bloom[key] == null) this.bloom[key] = now;
    const o = Math.min(1, (now - this.bloom[key]) / 1400);
    return 1 - Math.pow(1 - o, 3);
  }

  flower(ctx, x, y, R, k, open, pal, a0, big) {
    if (open <= 0) return;
    if (this.isLine()) { const lc = this.lineCols(pal); this.mark(ctx, x, y, this.sty().mark * Math.max(0.75, Math.min(1.25, R / 9)), open, lc, a0, (a0 * 0.618) % 1); return; }
    if (open < 0.22) {
      ctx.fillStyle = pal.blush; ctx.beginPath(); ctx.ellipse(x, y, R * 0.16, R * 0.26, a0, 0, Math.PI * 2); ctx.fill();
      return;
    }
    const o = (open - 0.22) / 0.78;
    for (let i = 0; i < k; i++) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a0 + i * Math.PI * 2 / k + (1 - o) * 0.7);
      const L = R * (0.35 + 0.65 * o);
      const gr = ctx.createLinearGradient(0, 0, L, 0); gr.addColorStop(0, pal.blush); gr.addColorStop(0.65, pal.petal);
      ctx.fillStyle = gr; ctx.beginPath();
      ctx.ellipse(L * 0.55, 0, L * (big ? 0.62 : 0.56), L * (big ? 0.24 : 0.34) * (0.5 + 0.5 * o), 0, 0, Math.PI * 2);
      ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = pal.centre; ctx.beginPath(); ctx.arc(x, y, R * 0.17 * (0.6 + 0.4 * o), 0, Math.PI * 2); ctx.fill();
  }

  leaf(ctx, x, y, a, sz, col) {
    if (this.isLine()) { const st = this.sty(), lc = this.lineCols(this.palette()), L = st.leaf * Math.max(0.7, Math.min(1.3, sz / 4.4)); ctx.strokeStyle = lc.leaves ? col : lc.leaf; ctx.lineWidth = st.thin; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * L * 0.2, y + Math.sin(a) * L * 0.2); ctx.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); ctx.stroke(); return; }
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(sz, -sz * 0.6, sz * 2.3, 0); ctx.quadraticCurveTo(sz, sz * 0.6, 0, 0); ctx.fill(); ctx.restore();
  }

  curl(ctx, x, y, ang, r0, side) {
    const nx = -Math.sin(ang) * side, ny = Math.cos(ang) * side;
    const cx = x + nx * r0, cy = y + ny * r0;
    const th0 = Math.atan2(y - cy, x - cx);
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let t = 0.05; t <= 1.0001; t += 0.05) {
      const th = th0 + side * t * Math.PI * 3, r = r0 * (1 - 0.8 * t);
      ctx.lineTo(cx + Math.cos(th) * r, cy + Math.sin(th) * r);
    }
    ctx.stroke();
  }

  isLine() { return (this.o.style || 'line') !== 'natural'; }

  sty() { return { stem: 0.9, thin: 0.75, leaf: 6.5, mark: 2.4, leafA: 0.85, stemA: 0.92 }; }

  lineCols(pal) {
    const mix = (a, b, t) => { const p = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; const x = p(a), y = p(b); return 'rgb(' + x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',') + ')'; };
    const fg = '#D8D2C4', acc = this.o.accent || '#FF4D00', mode = this.o.plantColour || 'season';
    if (mode === 'mono') return { stem: fg, leaf: fg, mark: fg, centre: fg };
    if (mode === 'duo') return { stem: fg, leaf: fg, mark: acc, centre: acc };
    return { stem: mix(pal.stem, '#E9E6DF', 0.1), leaf: pal.leaf[0], leaves: pal.leaf, mark: pal.petal, marks: [pal.petal, pal.blush, pal.centre, pal.blush], centre: pal.centre };
  }

  mark(ctx, x, y, r, open, lc, rot, hue) {
    const kind = this.o.mark || 'cross', bud = open < 0.22, R = Math.max(1, r * (bud ? 0.55 : 0.7 + 0.3 * open));
    const mc = lc.marks ? lc.marks[Math.floor((hue || 0) * lc.marks.length) % lc.marks.length] : lc.mark;
    ctx.strokeStyle = mc; ctx.fillStyle = mc; ctx.lineWidth = this.sty().thin; ctx.lineCap = 'round';
    if (kind === 'cross') { ctx.beginPath(); ctx.moveTo(x - R, y); ctx.lineTo(x + R, y); ctx.moveTo(x, y - R); ctx.lineTo(x, y + R); ctx.stroke(); return; }
    if (kind === 'burst') {
      const n = bud ? 4 : 7; ctx.beginPath();
      for (let i = 0; i < n; i++) { const a = rot + i * Math.PI * 2 / n; ctx.moveTo(x + Math.cos(a) * R * 0.38, y + Math.sin(a) * R * 0.38); ctx.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R); }
      ctx.stroke(); if (!bud) { ctx.fillStyle = lc.centre; ctx.beginPath(); ctx.arc(x, y, Math.max(0.7, R * 0.16), 0, Math.PI * 2); ctx.fill(); }
      return;
    }
    if (kind === 'dot' && !bud) { ctx.beginPath(); ctx.arc(x, y, R * 0.55, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.beginPath(); ctx.arc(x, y, bud ? R * 0.45 : R * 0.8, 0, Math.PI * 2); ctx.stroke();
    if (!bud && kind === 'ring') { ctx.fillStyle = lc.centre; ctx.beginPath(); ctx.arc(x, y, Math.max(0.7, R * 0.22), 0, Math.PI * 2); ctx.fill(); }
  }

  prepPatina(d) {
    const dec = (b) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Int16Array(u.buffer); };
    const r = d.monty, S = r.scale, n = r.n, pos = dec(r.pos), X = new Float32Array(n * 3);
    const m = { scale: S, perStage: r.perStage, free: r.free, par: dec(r.par), born: dec(r.born), leaf: dec(r.leaf), flower: dec(r.flower) };
    for (let i = 0; i < n * 3; i++) X[i] = pos[i] / S;
    const motto = { text: d.motto.text, units: d.motto.units, sys: d.motto.sys.map((s) => ({ kind: s.kind, sizeScale: s.sizeScale, pos: dec(s.pos), par: dec(s.par), born: dec(s.born), leaf: dec(s.leaf), tendril: dec(s.tendril) })) };
    const desc = new Float32Array(n).fill(1);
    for (let i = n - 1; i > 0; i--) if (m.par[i] >= 0) desc[m.par[i]] += desc[i];
    const free = new Uint8Array(n); for (let i = 0; i < n; i++) free[i] = m.free.charCodeAt(i) === 49 ? 1 : 0;
    const mean = (a, step, k) => { let t = 0, c = 0; for (let i = k; i < a.length; i += step) { t += a[i]; c++; } return c ? t / c : 1; };
    m.leafMean = mean(m.leaf, 8, 4); m.flowerMean = mean(m.flower, 13, 2);
    motto.sys.forEach((q) => { q.leafMean = mean(q.leaf, 6, 2); });
    return { m: m, S: S, n: n, X: X, desc: desc, free: free, P: new Float32Array(n * 3), motto: motto };
  }

  drawPatina(ctx, proj, f, dist, fade) {
    const stage = Math.max(0, Math.min(12, this.o.stage));
    if (!stage) return;
    const T = this.pt, M = T.m, o = this.tmp, now = performance.now();
    const goal = stage * M.perStage;
    if (this.ptStage !== stage) { this.ptFrom = this.ptStage < 0 ? 0 : (this.ptShown || 0); this.ptStage = stage; this.ptT0 = now; this.ptDur = 2000 + 8000 * Math.abs(goal - this.ptFrom) / (12 * M.perStage); }
    const k = this.reduce ? 1 : Math.min(1, (now - this.ptT0) / this.ptDur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const U = this.ptFrom + (goal - this.ptFrom) * e, line = this.isLine(), pal = this.palette(), lc = this.lineCols(pal), st = this.sty();
    this.ptShown = U;
    const dA = (d) => Math.max(0.22, Math.min(1, 1.6 - (d - dist) * 0.35)) * Math.min(1, fade * fade);
    const X = T.X, PP = T.P, born = M.born, par = M.par;
    let cnt = 0;
    while (cnt < T.n && born[cnt] <= U) { proj(X[cnt * 3], X[cnt * 3 + 1], X[cnt * 3 + 2], o); PP[cnt * 3] = o[0]; PP[cnt * 3 + 1] = o[1]; PP[cnt * 3 + 2] = o[2]; cnt++; }
    if (cnt < 2) return;
    // stems, batched by depth fade and width
    const paths = new Map();
    for (let i = 0; i < cnt; i++) {
      const p = par[i]; if (p < 0) continue;
      const al = Math.round(dA(PP[i * 3 + 2]) * 6), wd = line ? (T.free[i] ? 1 : 2) : Math.min(9, Math.round(2 + Math.sqrt(T.desc[i]) * 0.5));
      const key = al * 16 + wd; let pa = paths.get(key); if (!pa) { pa = new Path2D(); paths.set(key, pa); }
      pa.moveTo(PP[p * 3], PP[p * 3 + 1]); pa.lineTo(PP[i * 3], PP[i * 3 + 1]);
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    paths.forEach((pa, key) => {
      const al = Math.floor(key / 16) / 6, wd = key % 16;
      ctx.globalAlpha = al * (line ? st.stemA : 1); ctx.strokeStyle = line ? lc.stem : pal.stem; ctx.lineWidth = line ? (wd === 1 ? st.thin : st.stem) : 0.4 + wd * 0.22;
      ctx.stroke(pa);
    });
    // leaves: a tick in line style, a filled leaf in natural style
    const L = M.leaf, q = [0, 0, 0];
    for (let j = 0; j < L.length; j += 8) {
      const ni = L[j]; if (ni >= cnt || L[j + 5] > U) continue;
      const g = Math.min(1, (U - L[j + 5]) / 140); if (g <= 0.05) continue;
      if (pal.fs < 0.5 && L[j + 7] < 70 && L[j + 6] > 40) continue; // winter: most deciduous leaves are down
      const s = L[j + 4] / T.S * g, bx = X[ni * 3], by = X[ni * 3 + 1], bz = X[ni * 3 + 2], dx = L[j + 1] / 127, dy = L[j + 2] / 127, dz = L[j + 3] / 127;
      proj(bx + dx * s * 0.78, by + dy * s * 0.78, bz + dz * s * 0.78, q);
      const x0 = PP[ni * 3], y0 = PP[ni * 3 + 1];
      ctx.globalAlpha = dA(PP[ni * 3 + 2]) * (line ? st.leafA : 1);
      if (line) { const ql = Math.hypot(q[0] - x0, q[1] - y0) || 1, want = st.leaf * Math.max(0.7, Math.min(1.3, L[j + 4] / M.leafMean)) * g * dist / PP[ni * 3 + 2], ux = (q[0] - x0) / ql, uy = (q[1] - y0) / ql; ctx.strokeStyle = lc.leaves ? lc.leaves[(j >> 3) % lc.leaves.length] : lc.leaf; ctx.lineWidth = st.thin; ctx.beginPath(); ctx.moveTo(x0 + ux * want * 0.2, y0 + uy * want * 0.2); ctx.lineTo(x0 + ux * want, y0 + uy * want); ctx.stroke(); }
      else { const len = Math.hypot(q[0] - x0, q[1] - y0); if (len > 0.6) { ctx.fillStyle = pal.leaf[j % pal.leaf.length]; ctx.save(); ctx.translate(x0, y0); ctx.rotate(Math.atan2(q[1] - y0, q[0] - x0)); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.45, -len * 0.26, len, 0); ctx.quadraticCurveTo(len * 0.45, len * 0.26, 0, 0); ctx.fill(); ctx.restore(); } }
    }
    // flowers on short stalks, standing off the body
    const F = M.flower, pb = [0, 0, 0], pc = [0, 0, 0];
    for (let j = 0, fi = 0; j < F.length; j += 13, fi++) {
      const ni = F[j], vis = ni < cnt && F[j + 1] <= U;
      const open = this.openAmt('pt' + fi, vis) * pal.fs / Math.max(0.35, pal.fs);
      if (!vis) continue;
      const g = Math.min(1, (U - F[j + 1]) / 220); if (g <= 0.05) continue;
      proj(F[j + 7] / T.S, F[j + 8] / T.S, F[j + 9] / T.S, pb); proj(F[j + 10] / T.S, F[j + 11] / T.S, F[j + 12] / T.S, pc);
      const x0 = PP[ni * 3], y0 = PP[ni * 3 + 1], ex = x0 + (pc[0] - x0) * g, ey = y0 + (pc[1] - y0) * g;
      ctx.globalAlpha = dA(pc[2]) * 0.9; ctx.strokeStyle = line ? lc.stem : pal.stem; ctx.lineWidth = line ? st.thin : 0.7;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(x0 + (pb[0] - x0) * g, y0 + (pb[1] - y0) * g, ex, ey); ctx.stroke();
      const R = (F[j + 2] / T.S) * f / pc[2] * (F[j + 4] ? 1.15 : 1) * Math.max(0.55, pal.fs);
      if (R < 0.8) continue;
      ctx.globalAlpha = dA(pc[2]);
      if (line) this.mark(ctx, ex, ey, st.mark * Math.max(0.75, Math.min(1.25, F[j + 2] / M.flowerMean)) * dist / pc[2], Math.min(open, g), lc, F[j + 6] / 100, F[j + 3] / 100);
      else this.flower(ctx, ex, ey, R * 1.4, F[j + 4] ? 8 : 5, Math.min(open, g), pal, F[j + 6] / 100, !!F[j + 4]);
    }
    ctx.globalAlpha = 1;
  }

  drawMottoPatina(ctx, cv, pal) {
    const sp = this.o.mottoSpan; if (!sp) return;
    const r = sp.getBoundingClientRect(), cr = cv.getBoundingClientRect();
    if (!r.width || !cr.width) return;
    const sx = cv.clientWidth / cr.width, W = r.width * sx, ox = (r.left - cr.left) * sx, oy = (r.top - cr.top) * sx;
    // a light touch: at most about a third of the baked vines ever show around the motto
    const T = this.pt.motto, Ul = this.mg * T.units * 0.32, line = this.isLine(), lc = this.lineCols(pal), Q = 10000;
    if (Ul <= 0) return;
    // the vines scale with the text, so the strokes do too (the dock motto is small)
    const k = Math.max(0.4, Math.min(1, (parseFloat(getComputedStyle(sp).fontSize) || 20) / 20));
    const s0 = this.sty(), st = Object.assign({}, s0, { stem: s0.stem * k, thin: s0.thin * k, leaf: s0.leaf * k });
    const X = (u) => ox + u / Q * W, Y = (v) => oy + v / Q * W;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    T.sys.forEach((s, si) => {
      const pos = s.pos, par = s.par, born = s.born, herb = s.kind === 'herb';
      ctx.globalAlpha = line ? st.stemA : 0.95; ctx.strokeStyle = line ? lc.stem : (herb ? pal.leaf[0] : pal.stem); ctx.lineWidth = line ? st.stem : (herb ? 0.9 : 1.1);
      ctx.beginPath();
      for (let i = 0; i < par.length; i++) { if (born[i] > Ul) break; const p = par[i]; if (p < 0) continue; ctx.moveTo(X(pos[p * 2]), Y(pos[p * 2 + 1])); ctx.lineTo(X(pos[i * 2]), Y(pos[i * 2 + 1])); }
      ctx.stroke();
      const L = s.leaf;
      for (let j = 0; j < L.length; j += 6) {
        if (L[j + 3] > Ul) continue;
        const g = Math.min(1, (Ul - L[j + 3]) / 140), n = L[j], a = L[j + 1] / 1000, len = (line ? st.leaf * Math.max(0.7, Math.min(1.3, L[j + 2] / s.leafMean)) : L[j + 2] / Q * W * 0.78) * g;
        if (len < 0.8) continue;
        const x = X(pos[n * 2]), y = Y(pos[n * 2 + 1]);
        if (line) { ctx.globalAlpha = st.leafA; ctx.strokeStyle = lc.leaves ? lc.leaves[(j / 6) % lc.leaves.length] : lc.leaf; ctx.lineWidth = st.thin; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * len * 0.2, y + Math.sin(a) * len * 0.2); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke(); }
        else { ctx.globalAlpha = 0.95; ctx.fillStyle = pal.leaf[(j / 6) % pal.leaf.length]; ctx.save(); ctx.translate(x, y); ctx.rotate(a); const w = len * (L[j + 5] ? 0.2 : 0.3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(len * 0.45, -w, len, 0); ctx.quadraticCurveTo(len * 0.45, w, 0, 0); ctx.fill(); ctx.restore(); }
      }
      const Td = s.tendril;
      ctx.globalAlpha = 0.8; ctx.strokeStyle = line ? lc.stem : pal.stem; ctx.lineWidth = line ? st.thin : 0.6;
      for (let j = 0; j < Td.length; j += 5) {
        if (Td[j + 4] > Ul || line && j % 10) continue;
        const n = Td[j]; this.curl(ctx, X(pos[n * 2]), Y(pos[n * 2 + 1]), Td[j + 1] / 100, 3.4 * Td[j + 3] / 100 * s.sizeScale * W, Td[j + 2]);
      }
    });
    ctx.globalAlpha = 1;
  }
}

/** The motto's vines alone, for the small motto in the nav bar on the
 *  inner pages. Shows however far they grew this visit, and grows them on
 *  hover. Returns a function that stops it. */
export function mountPatinaMotto(o: { canvas: HTMLCanvasElement; span: HTMLElement; host?: HTMLElement | null; seed: number }): () => void {
  const p = new PatinaHome({ bg: null, mottoCanvas: o.canvas, mottoSpan: o.span, mottoHost: o.host || null, stage: 0, seed: o.seed, scroll: false });
  p.start();
  return () => p.stop();
}

/** Start the patina. Returns a function that stops it. */
export function mountPatinaHome(opts: PatinaOpts): () => void {
  const p = new PatinaHome(opts);
  p.start();
  return () => p.stop();
}
