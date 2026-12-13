/* Bilye Müziği — motor: 2D fizik, şarkıdan parkur kurucu, şarkılar, bağlantı kodlama.
   Tarayıcı ve Node'da aynı çalışır (three.js'e bağlı değil). */

export const G = 16;            // yerçekimi (hücre/s²)
export const RB = 0.18;         // bilye yarıçapı
export const TH = 0.16;         // platform kalınlığı
export const RC = RB + TH / 2;  // temas mesafesi
export const DT = 1 / 480;      // fizik adımı
export const LEAD = 0.65;       // ilk vuruş zamanı (s)
export const HITMIN = 0.9;      // nota saymak için en düşük çarpma hızı
const EPS = 0.003;

export const NOTE_TR = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
export const noteName = m => NOTE_TR[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

export const TYPE_LIST = ['nota', 'akor', 'oktav', 'yanki', 'kayma', 'ziplat', 'zaman', 'cam', 'davul', 'rampa'];
export const TYPES = {
  nota:   { ad: 'Nota',        sym: '♪', d: 'Değince notasını çalar. Platform uzadıkça ses de uzar.' },
  akor:   { ad: 'Akor',        sym: '♫', d: 'Üç notayı birden çalar. Majör ya da minör seçebilirsin.' },
  oktav:  { ad: 'Oktav',       sym: '8', d: 'Notayı bir oktav yukarısıyla birlikte, parlak çalar.' },
  yanki:  { ad: 'Yankı',       sym: '◎', d: 'Çaldığı nota boşlukta yankılanarak söner.' },
  kayma:  { ad: 'Kayma',       sym: '∿', d: 'Önceki notadan bu notaya kayarak geçer.' },
  ziplat: { ad: 'Zıplatıcı',   sym: '⇡', e: 1.2, min: 8.5, d: 'Bilyeyi yaylanarak yukarı fırlatır.' },
  zaman:  { ad: 'Zamanlayıcı', sym: '◷', d: 'Bilyeyi seçtiğin vuruş kadar tutar, tık tık sayar, sonra bırakır.' },
  cam:    { ad: 'Cam',         sym: '◇', e: 0.78, d: 'Bir kez çalar ve kırılır. Bilye bir dahaki geçişte içinden geçer.' },
  davul:  { ad: 'Davul',       sym: '●', d: 'Nota yerine vurmalı ses: bas davul, trampet, zil ya da alkış.' },
  rampa:  { ad: 'Rampa',       sym: '⟋', e: 0.05, f: 0, d: 'Ses çıkarmaz. Bilyeyi kaydırarak istediğin yöne taşır.' },
};
export const DRUMS = ['Bas davul', 'Trampet', 'Zil', 'Alkış'];
export const HOLDS = [0.5, 1, 2, 3, 4];

const q4 = v => Math.round(v * 1e4) / 1e4;
const q2 = v => Math.round(v * 100) / 100;
export function normAngle(a) { while (a > Math.PI / 2) a -= Math.PI; while (a <= -Math.PI / 2) a += Math.PI; return a; }
/* Her platform bu fonksiyondan geçer: paylaşılan bağlantıda birebir aynı sayılar çıksın diye. */
export function qp(p) {
  p.x = q4(p.x); p.y = q4(p.y); p.a = q4(normAngle(p.a)); p.L = q2(Math.min(6, Math.max(0.5, p.L)));
  p.m = Math.max(24, Math.min(108, Math.round(p.m ?? 72))); p.p = p.p ?? 0; return p;
}

function prep(p) {
  const ux = Math.cos(p.a), uy = Math.sin(p.a), h = p.L / 2, T = TYPES[p.t] || TYPES.nota;
  return {
    ax: p.x - ux * h, ay: p.y - uy * h, ux, uy, L: p.L, cx: p.x, cy: p.y,
    ex: Math.abs(ux) * h + RC + 0.02, ey: Math.abs(uy) * h + RC + 0.02,
    t: p.t, e: T.e ?? 0.84, f: T.f ?? 0.02, min: T.min || 0, hold: p.t === 'zaman' ? HOLDS[p.p] ?? 1 : 0,
  };
}

export class Sim {
  constructor(plats = [], start = { x: 0, y: 0 }, bpm = 120) {
    this.P = plats.map(prep); this.alive = this.P.map(() => 1); this.last = this.P.map(() => -1e9);
    this.x = start.x; this.y = start.y; this.vx = 0; this.vy = 0; this.k = 0; this.spb = 60 / bpm;
    this.hits = []; this.hold = null; this.ig = -1; this.igUntil = 0;
  }
  add(p) { this.P.push(prep(p)); this.alive.push(1); this.last.push(-1e9); }
  clone() {
    const s = Object.create(Sim.prototype);
    Object.assign(s, this); s.P = this.P.slice(); s.alive = this.alive.slice(); s.last = this.last.slice();
    s.hits = this.hits.slice(); s.hold = this.hold && { ...this.hold }; return s;
  }
  peek() { const vy = this.vy - G * DT; return { x: this.x + this.vx * DT, y: this.y + vy * DT, vx: this.vx, vy }; }
  step() {
    this.k++;
    const h = this.hold;
    if (h) {
      if (this.k >= h.until) { this.vx = h.vx; this.vy = h.vy; this.ig = h.i; this.igUntil = this.k + 30; this.hold = null; }
      else return 0;
    }
    this.vy -= G * DT; this.x += this.vx * DT; this.y += this.vy * DT;
    let c = 0; const P = this.P;
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      if (!this.alive[i]) continue;
      if (Math.abs(this.x - q.cx) > q.ex || Math.abs(this.y - q.cy) > q.ey) continue;
      if (i === this.ig && this.k < this.igUntil) continue;
      let dx = this.x - q.ax, dy = this.y - q.ay;
      let s = dx * q.ux + dy * q.uy; if (s < 0) s = 0; else if (s > q.L) s = q.L;
      const px = q.ax + q.ux * s, py = q.ay + q.uy * s;
      dx = this.x - px; dy = this.y - py;
      const d2 = dx * dx + dy * dy;
      if (d2 >= RC * RC || d2 < 1e-12) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      c++;
      this.x = px + nx * RC; this.y = py + ny * RC;
      const vn = this.vx * nx + this.vy * ny;
      if (vn >= 0) continue;
      const imp = -vn;
      let tx = (this.vx - vn * nx) * (1 - q.f), ty = (this.vy - vn * ny) * (1 - q.f);
      let on = imp * q.e; if (q.min && on < q.min) on = q.min;
      const ovx = tx + on * nx, ovy = ty + on * ny;
      if (imp > HITMIN && this.k - this.last[i] > 40) {
        this.last[i] = this.k;
        this.hits.push({ k: this.k, t: this.k * DT, i, imp });
        if (q.hold > 0) {
          this.hold = { until: this.k + Math.round(q.hold * this.spb / DT), vx: ovx, vy: ovy, i };
          this.vx = 0; this.vy = 0; return c;
        }
        if (q.t === 'cam') this.alive[i] = 0;
      }
      this.vx = ovx; this.vy = ovy;
    }
    return c;
  }
}

/* Tüm akışı baştan sona hesaplar: 120 Hz yol örnekleri + vuruşlar. */
export function runTimeline(plats, start, bpm, o = {}) {
  const s = new Sim(plats, start, bpm);
  let minY = start.y;
  for (const p of plats) minY = Math.min(minY, p.y - p.L);
  const floor = minY - 14, maxK = Math.round((o.tMax || 180) / DT), quiet = Math.round(7 / DT);
  const pts = [s.x, s.y];
  let lastK = 0;
  while (s.k < maxK) {
    s.step();
    if ((s.k & 3) === 0) pts.push(s.x, s.y);
    const n = s.hits.length; if (n && s.hits[n - 1].k > lastK) lastK = s.hits[n - 1].k;
    if (s.y < floor) break;
    if (s.k - lastK > quiet && (n || s.k > quiet)) break;
  }
  return { pts: Float32Array.from(pts), hz: 120, hits: s.hits, dur: s.k * DT };
}

/* ---------- Şarkılar (hepsi telifsiz / kamu malı) ---------- */
export const SONGS = [
  { id: 'twinkle', ad: 'Daha Dün Annemizin', alt: 'Twinkle Twinkle Little Star', zor: 'KOLAY', bpm: 112,
    n: 'C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2 G4 G4 F4 F4 E4 E4 D4:2 G4 G4 F4 F4 E4 E4 D4:2 C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2' },
  { id: 'dogum', ad: 'İyi ki Doğdun', alt: 'Happy Birthday', zor: 'KOLAY', bpm: 110,
    n: 'G4:0.75 G4:0.25 A4 G4 C5 B4:2 G4:0.75 G4:0.25 A4 G4 D5 C5:2 G4:0.75 G4:0.25 G5 E5 C5 B4 A4:2 F5:0.75 F5:0.25 E5 C5 D5 C5:2' },
  { id: 'ode', ad: 'Neşeye Övgü', alt: 'Beethoven · Ode to Joy', zor: 'ORTA', bpm: 120,
    n: 'E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4:1.5 D4:0.5 D4:2 E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 D4:1.5 C4:0.5 C4:2' },
  { id: 'jingle', ad: 'Jingle Bells', alt: 'Yılbaşı şarkısı', zor: 'ORTA', bpm: 140,
    n: 'E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:0.5 E4:4 F4 F4 F4:1.5 F4:0.5 F4 E4 E4 E4:0.5 E4:0.5 E4 D4 D4 E4 D4:2 G4:2 E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:0.5 E4:4 F4 F4 F4 F4 F4 E4 E4 E4:0.5 E4:0.5 G4 G4 F4 D4 C4:4' },
  { id: 'frere', ad: 'Frère Jacques', alt: 'Fransız halk şarkısı', zor: 'ORTA', bpm: 120,
    n: 'C4 D4 E4 C4 C4 D4 E4 C4 E4 F4 G4:2 E4 F4 G4:2 G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4 C4 G4:0.5 A4:0.5 G4:0.5 F4:0.5 E4 C4 C4 G3 C4:2 C4 G3 C4:2' },
  { id: 'elise', ad: 'Für Elise', alt: 'Beethoven', zor: 'ZOR', bpm: 200,
    n: 'E5 D#5 E5 D#5 E5 B4 D5 C5 A4:3 C4 E4 A4 B4:3 E4 G#4 B4 C5:3 E4 E5 D#5 E5 D#5 E5 B4 D5 C5 A4:3 C4 E4 A4 B4:3 E4 C5 B4 A4:4' },
];
export const DEMO = { id: 'demo', ad: 'Açılış', zor: 'KOLAY', bpm: 120, n: 'C4 E4 G4 C5:2 G4 E4 C4:2' };

const NOTE_IDX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function parseSong(str, transpose = 12) {
  const out = []; let b = 0;
  for (const tok of str.trim().split(/\s+/)) {
    const [nm, ds] = tok.split(':'); const d = ds ? parseFloat(ds) : 1;
    if (nm !== '-') {
      const mm = /^([A-G])(#|b)?(-?\d)$/.exec(nm);
      if (mm) out.push({ m: 12 * (parseInt(mm[3]) + 1) + NOTE_IDX[mm[1]] + (mm[2] === '#' ? 1 : mm[2] === 'b' ? -1 : 0) + transpose, b, d });
    }
    b += d;
  }
  return out;
}

/* ---------- Kurucu: notalar zamanında çalsın diye platformları dizer ---------- */
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function segPt(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let s = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; s = s < 0 ? 0 : s > 1 ? 1 : s;
  const x = ax + dx * s - px, y = ay + dy * s - py; return Math.sqrt(x * x + y * y);
}
function segSeg(a, b) {
  return Math.min(segPt(a[0], a[1], b[0], b[1], b[2], b[3]), segPt(a[2], a[3], b[0], b[1], b[2], b[3]),
    segPt(b[0], b[1], a[0], a[1], a[2], a[3]), segPt(b[2], b[3], a[0], a[1], a[2], a[3]));
}
export function ends(p) { const ux = Math.cos(p.a) * p.L / 2, uy = Math.sin(p.a) * p.L / 2; return [p.x - ux, p.y - uy, p.x + ux, p.y + uy]; }

const HC = 1; const hkey = (x, y) => (Math.floor(x / HC) + 5000) * 100000 + (Math.floor(y / HC) + 50000);

export async function buildSong(notes, o = {}) {
  const bpm = o.bpm || 120, start = o.start || { x: 0, y: 0 }, spb = 60 / bpm, N = notes.length;
  const budget = o.budget || 12000, W = o.width || 5.5, rng = mulberry((o.seed || 1) * 7919 + 13);
  const K = notes.map(n => Math.round((LEAD + n.b * spb) / DT));
  const plats = [], hash = new Map(), active = new Set(); let hid = 0;
  const s0 = new Sim([], start, bpm); const seg0 = [];
  while (s0.k < K[0] - 1) { s0.step(); seg0.push(s0.x, s0.y); }
  const levels = [{ pre: s0, seg: seg0 }];
  let i = 0, evals = 0, best = { depth: 0, plats: [] }, lastYield = 0;

  const insert = (seg, id) => {
    for (let j = 0; j < seg.length; j += 4) {
      const k = hkey(seg[j], seg[j + 1]); let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(seg[j], seg[j + 1], id);
    }
  };
  const pastOK = (e, seg) => {
    const [ax, ay, bx, by] = e, n = seg.length;
    for (let j = 0; j < n; j += 2) {
      const lim = j >= n - 120 ? RC + 0.0004 : RC + 0.1;
      if (segPt(seg[j], seg[j + 1], ax, ay, bx, by) < lim) return false;
    }
    const m = RC + 0.1, x0 = Math.min(ax, bx) - m, x1 = Math.max(ax, bx) + m, y0 = Math.min(ay, by) - m, y1 = Math.max(ay, by) + m;
    for (let cx = Math.floor(x0 / HC); cx <= Math.floor(x1 / HC); cx++)
      for (let cy = Math.floor(y0 / HC); cy <= Math.floor(y1 / HC); cy++) {
        const a = hash.get((cx + 5000) * 100000 + (cy + 50000)); if (!a) continue;
        for (let j = 0; j < a.length; j += 3) if (active.has(a[j + 2]) && segPt(a[j], a[j + 1], ax, ay, bx, by) < m) return false;
      }
    return segPt(start.x, start.y, ax, ay, bx, by) > 0.7;
  };
  const overlapOK = (e, q) => {
    for (const p of plats) { if (Math.abs(p.x - q.x) > 4 || Math.abs(p.y - q.y) > 4) continue; if (segSeg(ends(p), e) < TH + 0.24) return false; }
    return true;
  };
  const gen = (L) => {
    const pk = L.pre.peek(), v = Math.hypot(pk.vx, pk.vy) || 1;
    const gap = i + 1 < N ? (K[i + 1] - K[i]) * DT : 0.9;
    const len = Math.min(2.4, Math.max(0.75, 0.7 + 0.38 * notes[i].d));
    const out = [];
    for (let deg = 0; deg < 360; deg += 4) {
      const ph = deg * Math.PI / 180, nx = Math.cos(ph), ny = Math.sin(ph);
      const vn = pk.vx * nx + pk.vy * ny;
      if (vn > -2.2 || vn / v > -0.4) continue;
      const tx = (pk.vx - vn * nx) * 0.98, ty = (pk.vy - vn * ny) * 0.98, on = -vn * 0.84;
      const ox = tx + on * nx, oy = ty + on * ny;
      const lx = pk.x + ox * gap, ly = pk.y + oy * gap - 0.5 * G * gap * gap;
      let sc = 0; const rx = lx - start.x;
      if (Math.abs(rx) > W) sc += (Math.abs(rx) - W) * 3;
      const tgt = -(0.45 + 1.25 * Math.min(gap, 1.6)); sc += Math.abs((ly - pk.y) - tgt) * 0.7;
      const sp = Math.hypot(ox, oy); if (sp > 11) sc += (sp - 11) * 0.9;
      if (ny < 0.25) sc += 1.4 + (0.25 - ny) * 2;
      if (Math.abs(pk.x - start.x) > 2.5 && Math.sign(ox) === Math.sign(pk.x - start.x)) sc += 0.8;
      sc += rng() * 1.1;
      out.push({ nx, ny, sc, x: pk.x, y: pk.y, len });
    }
    out.sort((a, b) => a.sc - b.sc);
    return out.slice(0, 11);
  };
  const make = (c, note) => {
    let a = normAngle(Math.atan2(c.nx, -c.ny));
    const ux = Math.cos(a), uy = Math.sin(a), off = (rng() - 0.5) * 0.36 * c.len;
    const qx = c.x - c.nx * (RC - EPS), qy = c.y - c.ny * (RC - EPS);
    return qp({ t: 'nota', x: qx - ux * off, y: qy - uy * off, a, L: c.len, m: note.m, p: 0 });
  };

  while (i < N && i >= 0) {
    const L = levels[i];
    if (!L.cands) { L.cands = gen(L); L.ci = 0; }
    let ok = false;
    while (L.ci < L.cands.length) {
      const c = L.cands[L.ci++]; evals++;
      const plat = make(c, notes[i]), e = ends(plat);
      if (!overlapOK(e, plat)) continue;
      if (!pastOK(e, L.seg)) continue;
      const s = L.pre.clone(); s.add(plat);
      const nh = s.hits.length;
      s.step();
      if (s.hits.length !== nh + 1 || s.hits[nh].i !== plats.length) continue;
      const endK = i + 1 < N ? K[i + 1] - 1 : s.k + Math.round(1.1 / DT);
      const seg = []; let bad = false;
      while (s.k < endK) {
        if (s.step() > 0) { bad = true; break; }
        seg.push(s.x, s.y);
        if (Math.abs(s.x - start.x) > W + 2) { bad = true; break; }
      }
      if (bad) continue;
      plats.push(plat);
      L.hid = ++hid; insert(L.seg, L.hid); active.add(L.hid);
      levels[i + 1] = { pre: s, seg };
      i++; ok = true;
      if (i > best.depth) best = { depth: i, plats: plats.slice() };
      break;
    }
    if (!ok) {
      levels[i] = { pre: L.pre, seg: L.seg };
      if (i === 0) break;
      i--; active.delete(levels[i].hid); plats.pop();
    }
    if (evals > budget) break;
    if (evals - lastYield > 120) { lastYield = evals; o.onProgress && o.onProgress(Math.max(i, best.depth), N); await new Promise(r => setTimeout(r, 0)); }
  }
  const done = i >= N;
  return { plats: done ? plats : best.plats, placed: done ? N : best.depth, total: N };
}

/* ---------- Bağlantı kodlama ---------- */
const b64u = u8 => { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const ub64 = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
async function pipe(u8, stream) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer()); }

export function packState(st) {
  return {
    v: 1, s: [Math.round(st.start.x * 1e4), Math.round(st.start.y * 1e4)], b: st.bpm, i: st.inst || 0,
    p: st.plats.map(p => [TYPE_LIST.indexOf(p.t), Math.round(p.x * 1e4), Math.round(p.y * 1e4), Math.round(p.a * 1e4), Math.round(p.L * 100), p.m, p.p || 0]),
    ...(st.ans ? { a: st.ans } : {}), ...(st.zor ? { z: st.zor } : {}), ...(st.song ? { g: st.song } : {}),
  };
}
export function unpackState(o) {
  return {
    start: { x: o.s[0] / 1e4, y: o.s[1] / 1e4 }, bpm: o.b || 120, inst: o.i || 0, ans: o.a || '', zor: o.z || '', song: o.g || '',
    plats: (o.p || []).map(r => qp({ t: TYPE_LIST[r[0]] || 'nota', x: r[1] / 1e4, y: r[2] / 1e4, a: r[3] / 1e4, L: r[4] / 100, m: r[5], p: r[6] || 0 })),
  };
}
export async function encode(st) {
  const raw = new TextEncoder().encode(JSON.stringify(packState(st)));
  try { if (typeof CompressionStream !== 'undefined') return 'z' + b64u(await pipe(raw, new CompressionStream('deflate-raw'))); } catch (e) { }
  return 'j' + b64u(raw);
}
export async function decode(str) {
  const kind = str[0], u = ub64(str.slice(1));
  const raw = kind === 'z' ? await pipe(u, new DecompressionStream('deflate-raw')) : u;
  return unpackState(JSON.parse(new TextDecoder().decode(raw)));
}
