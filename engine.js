/* Seken Nota — motor: 2D fizik, şarkıdan parkur kurucu, şarkılar, bağlantı kodlama.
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
  p.m = Math.max(24, Math.min(108, Math.round(p.m ?? 72))); p.p = p.p ?? 0;
  p.d = Math.max(0.25, Math.min(8, Math.round((p.d ?? 1) * 4) / 4)); return p;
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

/* ---------- Yapay zeka / bağlantı notaları: hoşgörülü okuyucu ----------
   "E4,E4,F4,G4:2,R,C4" · diyez # s ♯ · bemol b ♭ · süre :2 :0.5 :1/2 · es R - P X
   Do Re Mi Fa Sol La Si de olur. Oktav yazılmazsa bir öncekini kullanır.
   Melodi, ortası Mi5-Fa5 civarına (hazır şarkılarla aynı bölge) gelecek şekilde oktav oktav kaydırılır.
   Platform türü nokta ile önek olur: akor.C4:2 (majör) · akor.A3m / minor.A3 (minör) · oktav.E5 · yanki.G4
   kayma.C5 · ziplat.D5 · zaman.C5:3 (uzun nota, bilye bekler) · cam.E6 · davul.bas|trampet|zil|alkis · rampa (sessiz) */
const SOLF = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };
const TALIAS = { nota: 'nota', note: 'nota', akor: 'akor', chord: 'akor', major: 'akor', majör: 'akor', minor: 'akorm', minör: 'akorm', akorm: 'akorm',
  oktav: 'oktav', octave: 'oktav', yanki: 'yanki', yankı: 'yanki', echo: 'yanki', kayma: 'kayma', glide: 'kayma', slide: 'kayma',
  ziplat: 'ziplat', zıplat: 'ziplat', zıplatıcı: 'ziplat', ziplatici: 'ziplat', bounce: 'ziplat', spring: 'ziplat',
  zaman: 'zaman', zamanlayici: 'zaman', zamanlayıcı: 'zaman', hold: 'zaman', timer: 'zaman', cam: 'cam', glass: 'cam',
  davul: 'davul', drum: 'davul', rampa: 'rampa', ramp: 'rampa' };
const DRUM_ALIAS = [/^(bas|kick|bd|0)/i, /^(trampet|snare|sd|1)/i, /^(zil|hihat|hat|hh|cymbal|2)/i, /^(alk|clap|3)/i];
export function parseLoose(str, maxN = 400) {
  const out = []; let b = 0, oct = 4;
  // E4-E4 gibi tireli yazım ve tırnak/parantez de tolere edilir; tek başına "-" es demektir
  for (const tok of String(str).replace(/[\[\]{}()"'`]/g, ' ').split(/[\s,;|]+|-(?=[A-Za-z])/)) {
    if (!tok || out.length >= maxN) continue;
    const [nm, ds] = tok.split(/[:*]/);
    let d = 1;
    if (ds) { const f = ds.split('/'); d = f.length === 2 ? parseFloat(f[0]) / parseFloat(f[1]) : parseFloat(ds); }
    if (!(d > 0)) d = 1; d = Math.min(16, Math.max(0.125, d));
    if (/^(r|-|p|x|_|rest)$/i.test(nm)) { b += d; continue; }
    // tür öneki: "akor.C4", "davul.trampet", tek başına "rampa" / "davul"
    let t = 'nota', p = 0, body = nm;
    const tm = /^([a-zçğıöşü]+)(?:[._](.*))?$/i.exec(nm), ta = tm && TALIAS[tm[1].toLocaleLowerCase('tr')];
    if (ta) {
      t = ta === 'akorm' ? 'akor' : ta; p = ta === 'akorm' ? 1 : 0; body = tm[2] || '';
      if (t === 'davul') { const di = DRUM_ALIAS.findIndex(r => r.test(body)); out.push({ m: 0, b, d, t, p: di < 0 ? 0 : di }); b += d; continue; }
      if (t === 'rampa') { out.push({ m: 0, b, d, t, p: 0 }); b += d; continue; }
      if (t === 'akor') {             // minör: Am3, A3m, Csm4
        const r = /^([A-Ga-g](?:#|s|♯|b|♭)?)m(-?\d)?$/.exec(body) || /^([A-Ga-g](?:#|s|♯|b|♭)?-?\d)m()$/.exec(body);
        if (r) { body = r[1] + (r[2] || ''); p = 1; }
      }
    }
    let mm = /^(do|re|mi|fa|sol|la|si)(#|s|♯|b|♭)?(-?\d)?$/i.exec(body), idx;
    if (mm) idx = SOLF[mm[1].toLocaleLowerCase('tr').replace('ı', 'i')];
    else { mm = /^([A-Ga-g])(#|s|♯|b|♭)?(-?\d)?$/.exec(body); if (!mm) continue; idx = NOTE_IDX[mm[1].toUpperCase()]; }
    if (mm[3] !== undefined) oct = Math.max(0, Math.min(8, parseInt(mm[3])));
    const acc = mm[2] ? (/[#s♯]/.test(mm[2]) ? 1 : -1) : 0;
    out.push({ m: 12 * (oct + 1) + idx + acc, b, d, t, p });
    b += d;
  }
  const pit = out.filter(n => n.t !== 'davul' && n.t !== 'rampa');
  const ms = pit.map(n => n.m).sort((a, c) => a - c), med = ms.length ? ms[ms.length >> 1] : 77;
  const k = Math.round((77 - med) / 12);
  for (const n of out) n.m = n.m ? Math.max(36, Math.min(96, n.m + 12 * k)) : 72;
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
    p: st.plats.map(p => [TYPE_LIST.indexOf(p.t), Math.round(p.x * 1e4), Math.round(p.y * 1e4), Math.round(p.a * 1e4), Math.round(p.L * 100), p.m, p.p || 0, Math.round((p.d || 1) * 4)]),
    ...(st.seq ? { q: 1 } : {}),
    ...(st.ans ? { a: st.ans } : {}), ...(st.zor ? { z: st.zor } : {}), ...(st.song ? { g: st.song } : {}),
  };
}
export function unpackState(o) {
  return {
    start: { x: o.s[0] / 1e4, y: o.s[1] / 1e4 }, bpm: o.b || 120, seq: !!o.q, inst: o.i || 0, ans: o.a || '', zor: o.z || '', song: o.g || '',
    plats: (o.p || []).map(r => qp({ t: TYPE_LIST[r[0]] || 'nota', x: r[1] / 1e4, y: r[2] / 1e4, a: r[3] / 1e4, L: r[4] / 100, m: r[5], p: r[6] || 0, d: r[7] ? r[7] / 4 : 1 })),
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

/* ---------- Sıralı mod: bilye platformlara koyulma sırasıyla seker ----------
   Her platformun d değeri "sonraki notaya kaç vuruş" demek. Zamanlar kesin, yaylar
   yerçekimiyle hesaplanır, platform açısı sekme gerçekçi görünsün diye otomatik. */
export const DURS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
export const VMAX = 13;
const holdSec = (p, spb) => p.t === 'zaman' ? (HOLDS[p.p] ?? 1) * spb : 0;

export function seqSolve(plats, bpm) {
  const N = plats.length, spb = 60 / bpm, F = () => new Float64Array(N);
  const nx = F(), ny = F().fill(1), Hx = F(), Hy = F(), vix = F(), viy = F(), vox = F(), voy = F(), t = F();
  if (!N) return null;
  t[0] = LEAD;
  for (let i = 1; i < N; i++) t[i] = t[i - 1] + holdSec(plats[i - 1], spb) + (plats[i - 1].d || 1) * spb;
  for (let it = 0; it < 5; it++) {
    for (let i = 0; i < N; i++) { Hx[i] = plats[i].x + nx[i] * RC; Hy[i] = plats[i].y + ny[i] * RC; }
    vix[0] = 0; viy[0] = -G * LEAD;
    for (let i = 0; i < N; i++) {
      if (i < N - 1) {
        const T = (plats[i].d || 1) * spb;
        vox[i] = (Hx[i + 1] - Hx[i]) / T; voy[i] = (Hy[i + 1] - Hy[i] + 0.5 * G * T * T) / T;
        vix[i + 1] = vox[i]; viy[i + 1] = voy[i] - G * T;
      } else { vox[i] = vix[i] * 0.5; voy[i] = Math.max(2.5, -viy[i] * 0.45); }
      const dx = vox[i] - vix[i], dy = voy[i] - viy[i], l = Math.hypot(dx, dy);
      if (l > 1e-6) { nx[i] = dx / l; ny[i] = dy / l; } else { nx[i] = 0; ny[i] = 1; }
    }
  }
  return { N, spb, Hx, Hy, vix, viy, vox, voy, nx, ny, t, start: { x: Hx[0], y: Hy[0] + 0.5 * G * LEAD * LEAD } };
}

export function seqTimeline(plats, bpm) {
  const s = seqSolve(plats, bpm);
  if (!s) return runTimeline([], { x: 0, y: 0 }, bpm);
  const { N, spb, Hx, Hy, vox, voy, vix, viy, nx, ny, t, start } = s;
  for (let i = 0; i < N; i++) plats[i].a = q4(normAngle(Math.atan2(nx[i], -ny[i])));
  const hold = plats.map(p => holdSec(p, spb));
  const end = t[N - 1] + hold[N - 1] + 2.2, n = Math.ceil(end * 120) + 1, pts = new Float32Array(n * 2);
  let seg = 0;
  for (let j = 0; j < n; j++) {
    const tt = j / 120; let x, y;
    if (tt < t[0]) { x = start.x; y = start.y - 0.5 * G * tt * tt; }
    else {
      while (seg < N - 1 && tt >= t[seg + 1]) seg++;
      const loc = tt - t[seg];
      if (loc < hold[seg]) { x = Hx[seg]; y = Hy[seg]; }
      else { const u = loc - hold[seg]; x = Hx[seg] + vox[seg] * u; y = Hy[seg] + voy[seg] * u - 0.5 * G * u * u; }
    }
    pts[j * 2] = x; pts[j * 2 + 1] = y;
  }
  const hits = [], bad = [];
  for (let i = 0; i < N; i++) hits.push({ k: Math.round(t[i] / DT), t: t[i], i, imp: Math.max(1, -(vix[i] * nx[i] + viy[i] * ny[i])) });
  const E = plats.map(ends);
  for (let i = 0; i < N - 1; i++) {
    const T = (plats[i].d || 1) * spb; let b = ny[i] < 0.1 || Math.hypot(vox[i], voy[i]) > VMAX * 1.25 || (vix[i + 1] * nx[i + 1] + viy[i + 1] * ny[i + 1]) > -0.3;
    for (let m = 1; m < 16 && !b; m++) {
      const u = T * m / 16, px = Hx[i] + vox[i] * u, py = Hy[i] + voy[i] * u - 0.5 * G * u * u;
      for (let j = 0; j < N; j++) {
        if (j === i + 1 && m > 13) continue; if (j === i && m < 6) continue;
        if (Math.abs(plats[j].x - px) > plats[j].L / 2 + 1 || Math.abs(plats[j].y - py) > plats[j].L / 2 + 1) continue;
        if (segPt(px, py, E[j][0], E[j][1], E[j][2], E[j][3]) < RC - 0.02) { b = true; break; }
      }
    }
    if (b) bad.push(i);
  }
  return { pts, hz: 120, hits, dur: end, bad, start, seq: s };
}

/* k. platformun konabileceği hücreler (görüş alanı). k = plats.length → yeni platform. */
export function seqZone(plats, bpm, k, o = {}) {
  if (k < 1) return [];
  const pre = plats.slice(0, k).map(p => ({ ...p })), s = seqSolve(pre, bpm), i = k - 1, spb = 60 / bpm;
  const hx = s.Hx[i], hy = s.Hy[i], vx = s.vix[i], vy = s.viy[i], T = (pre[i].d || 1) * spb, P0 = plats[i];
  for (let j = 0; j < i; j++) pre[j].a = normAngle(Math.atan2(s.nx[j], -s.ny[j]));   // gerçek (otomatik) açılar
  const obs = []; plats.forEach((p, j) => { if (j !== k && j !== i) { const q = j < i ? pre[j] : p; obs.push({ e: ends(q), x: q.x, y: q.y, r: q.L / 2 + 1.2 }); } });
  const self = { e: null, x: P0.x, y: P0.y, r: P0.L / 2 + 1.2, self: true }; obs.push(self);
  // önceki yaylar: yeni platform bunların üstüne gelmesin
  const tl = k > 1 ? seqTimeline(pre, bpm) : null, arc = [];
  if (tl) { const lim = Math.floor(s.t[i] * 120) - 6; for (let j = Math.floor(s.t[0] * 120); j < lim; j += 2) arc.push(tl.pts[j * 2], tl.pts[j * 2 + 1]); }
  const short = T < 0.25, vmax = short ? 15 : VMAX, ar = Math.max(0.85, (o.L || 1.5) / 2 + 0.2);
  const out = [], R = o.range || Math.min(10, VMAX * T + 0.5 * G * T * T + 1.5);
  const x0 = Math.round((P0.x - R) * 2) / 2, y0 = Math.round((P0.y - R * (o.up ? 0.6 : 1.4)) * 2) / 2, yTop = P0.y + R * (o.up ? 1.1 : 0.5);
  for (let x = x0; x <= P0.x + R; x += 0.5) for (let y = y0; y <= yTop; y += 0.5) {
    if (Math.hypot(x - P0.x, y - P0.y) < (short ? 0.9 : 1.2)) continue;
    const ex = x, ey = y + RC, ox = (ex - hx) / T, oy = (ey - hy + 0.5 * G * T * T) / T, sp = Math.hypot(ox, oy);
    if (sp > vmax || sp < 1.2) continue;
    const dx = ox - vx, dy = oy - vy, l = Math.hypot(dx, dy); if (l < 1e-6) continue;
    const nx = dx / l, ny = dy / l;
    if (ny < 0.2 || vx * nx + vy * ny > -0.6 - 0.25 * Math.hypot(vx, vy) || ox * nx + oy * ny < 0.6 + 0.25 * sp) continue;
    { const h = P0.L / 2, ux = ny * h, uy = -nx * h; self.e = [P0.x - ux, P0.y - uy, P0.x + ux, P0.y + uy]; }
    if (oy - G * T > -1) continue;                       // bir sonrakine yukarıdan inmeli
    let ok = true;
    for (const b of obs) {                               // üst üste binme
      if (Math.abs(b.x - x) > b.r + 0.8 || Math.abs(b.y - y) > b.r + 0.8) continue;
      if (segPt(x, y, b.e[0], b.e[1], b.e[2], b.e[3]) < (b.self ? 0.55 : 0.8)) { ok = false; break; }
    }
    if (!ok) continue;
    for (let j = 0; j < arc.length && ok; j += 2) if (Math.abs(arc[j] - x) < ar && Math.abs(arc[j + 1] - y) < ar && Math.hypot(arc[j] - x, arc[j + 1] - y) < ar) ok = false;
    for (let m = 1; m < 16 && ok; m++) {               // yol başka platformun içinden geçmesin
      const u = T * m / 16, px = hx + ox * u, py = hy + oy * u - 0.5 * G * u * u;
      for (const b of obs) {
        if (b.self && m < 5) continue;
        if (Math.abs(b.x - px) > b.r || Math.abs(b.y - py) > b.r) continue;
        if (segPt(px, py, b.e[0], b.e[1], b.e[2], b.e[3]) < RC + 0.12) { ok = false; break; }
      }
    }
    if (!ok) continue;
    out.push({ x, y, q: Math.max(0.25, Math.min(1, 1 - Math.abs(sp - 6.5) / 8)) });
  }
  return out;
}

export function buildSeq(notes, o = {}) {
  const up = !!o.up, bpm = o.bpm || 120, spb = 60 / bpm, rng = mulberry((o.seed || 1) * 7919 + 5), N = notes.length, plats = [];
  let dir = rng() < 0.5 ? -1 : 1;
  for (let i = 0; i < N; i++) {
    let d = i < N - 1 ? Math.max(0.25, notes[i + 1].b - notes[i].b) : 1, t = notes[i].t || 'nota', pp = notes[i].p || 0;
    if (t === 'zaman') {           // bilye bekler, sonra uçar: toplam süre = bekleme + uçuş
      pp = -1; for (let j = HOLDS.length - 1; j >= 0; j--) if (HOLDS[j] <= d - 0.5) { pp = j; break; }
      if (pp < 0) { t = 'nota'; pp = 0; } else d = Math.max(0.25, d - HOLDS[pp]);
    }
    const L = t === 'davul' ? 1 : Math.min(2.2, Math.max(0.75, 0.7 + 0.35 * notes[i].d));
    let x = 0, y = -3.5;
    if (i > 0) {
      const prev = plats[i - 1], T = (prev.d || 1) * spb;
      if (prev.x > 3) dir = -1; else if (prev.x < -3) dir = 1; else if (rng() < 0.3) dir = -dir;
      const tdx = dir * (1.1 + 1.6 * Math.min(T, 1.1)), tdy = up ? 0.5 + 1.1 * Math.min(T, 1.2) : -(0.4 + 1.2 * Math.min(T, 1.5));
      const cands = seqZone(plats, bpm, i, { L, up }).map(c => ({ ...c, sc: Math.abs(c.x - prev.x - tdx) + Math.abs(c.y - prev.y - tdy) * 1.2 + (1 - c.q) * 1.5 + rng() * 0.8 }))
        .sort((a, b) => a.sc - b.sc);
      let best = null;
      for (const c of cands.slice(0, 12)) {       // bir adım ileri bak: sonraki notaya yer kalıyor mu?
        if (i === N - 1) { best = c; break; }
        plats.push(qp({ t, x: c.x, y: c.y, a: 0, L, m: notes[i].m, p: pp, d }));
        const z = seqZone(plats, bpm, i + 1, { L: 1.2, up }); plats.pop();
        if (z.length >= 4) { best = c; break; }
      }
      if (!best) best = cands[0];
      if (best) { x = best.x; y = best.y; } else { x = prev.x + dir * 1.5; y = prev.y + (up ? 1 : -2); }
    }
    plats.push(qp({ t, x, y, a: 0, L, m: notes[i].m, p: pp, d }));
  }
  seqTimeline(plats, bpm);
  return { plats, placed: N, total: N };
}
