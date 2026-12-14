/* Seken Nota — ses: WebAudio ile üretilen kristal / marimba / 8-bit sesler, davul, cam, efektler. */
import { HOLDS } from './engine.js?v=4';

export const INSTS = ['Kristal', 'Marimba', '8-bit'];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

export class Sound {
  constructor() { this.ctx = null; this.inst = 0; }
  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return this.ctx; }
    const C = window.AudioContext || window.webkitAudioContext;
    const ctx = this.ctx = new C({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.rec = ctx.createMediaStreamDestination(); comp.connect(this.rec);
    // reverb
    const len = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    this.conv = ctx.createConvolver(); this.conv.buffer = ir;
    this.rev = ctx.createGain(); this.rev.gain.value = 0.32; this.rev.connect(this.conv); this.conv.connect(this.master);
    // echo
    this.dl = ctx.createDelay(1.5); this.dl.delayTime.value = 0.33;
    const fb = ctx.createGain(); fb.gain.value = 0.45; const lp = ctx.createBiquadFilter(); lp.frequency.value = 2600;
    this.dl.connect(lp); lp.connect(fb); fb.connect(this.dl); lp.connect(this.master); lp.connect(this.rev);
    // noise
    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
    this.bus = this.newBus();
    return ctx;
  }
  newBus() { const g = this.ctx.createGain(); g.connect(this.master); g.connect(this.rev); return g; }
  /* Çalmayı keser: o turda zamanlanmış her ses bu hattan geçtiği için hepsi susar. */
  cut() {
    if (!this.ctx) return; const old = this.bus, t = this.ctx.currentTime;
    old.gain.setTargetAtTime(0, t, 0.02); setTimeout(() => old.disconnect(), 400);
    this.bus = this.newBus();
  }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  env(g, t, peak, dec, att = 0.004) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
  }
  osc(type, f, t, end, out, glide) {
    const o = this.ctx.createOscillator(); o.type = type;
    if (glide) { o.frequency.setValueAtTime(glide, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.13); } else o.frequency.setValueAtTime(f, t);
    o.connect(out); o.start(t); o.stop(end); return o;
  }
  voice(m, t, L = 1.5, o = {}) {
    const ctx = this.ctx, out = o.out || this.bus, vel = o.vel ?? 1, f = mtof(m), gf = o.glide ? mtof(o.glide) : 0;
    const inst = o.inst ?? this.inst;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const dest = pan ? (pan.pan.value = Math.max(-0.6, Math.min(0.6, (m - 72) / 30)), pan.connect(out), pan) : out;
    if (o.echo) { const s = ctx.createGain(); s.gain.value = 0.55; dest.connect(s); s.connect(this.dl); }
    const parts = inst === 1 ? [[1, 1, 1], [3.99, 0.3, 0.25], [10.1, 0.06, 0.08]]
      : inst === 2 ? [[1, 1, 1], [2.005, 0.25, 0.8]]
        : [[1, 1, 1], [2, 0.32, 0.7], [3.01, 0.13, 0.45], [4.2, 0.06, 0.3]];
    const dec = inst === 1 ? 0.25 + L * 0.22 : inst === 2 ? 0.14 + L * 0.3 : 0.4 + L * 0.42;
    const type = inst === 2 ? 'square' : 'sine';
    let lp = null;
    if (inst === 2) { lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.connect(dest); }
    for (const [mul, amp, dm] of parts) {
      const g = ctx.createGain(); g.connect(lp || dest);
      const pk = (inst === 2 ? 0.07 : 0.26) * vel * amp;
      this.env(g, t, Math.max(0.0002, pk), dec * dm, inst === 1 ? 0.002 : 0.005);
      this.osc(type, f * mul, t, t + dec * dm + 0.05, g, gf ? gf * mul : 0);
    }
  }
  noiseHit(t, { hp = 0, bp = 0, q = 1, dec = 0.1, vel = 1, out } = {}) {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.noise;
    let n = s; const g = ctx.createGain();
    if (hp) { const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; n.connect(f); n = f; }
    if (bp) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = bp; f.Q.value = q; n.connect(f); n = f; }
    n.connect(g); g.connect(out || this.bus); this.env(g, t, 0.5 * vel, dec, 0.002);
    s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.05);
  }
  drum(kind, t, vel = 1) {
    const ctx = this.ctx;
    if (kind === 0) { const g = ctx.createGain(); g.connect(this.bus); this.env(g, t, 0.9 * vel, 0.34, 0.002);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); o.connect(g); o.start(t); o.stop(t + 0.4);
      this.noiseHit(t, { hp: 3000, dec: 0.012, vel: 0.4 * vel }); }
    else if (kind === 1) { this.noiseHit(t, { bp: 1900, q: 0.7, dec: 0.17, vel: 0.9 * vel });
      const g = ctx.createGain(); g.connect(this.bus); this.env(g, t, 0.35 * vel, 0.09, 0.002); this.osc('triangle', 196, t, t + 0.12, g); }
    else if (kind === 2) this.noiseHit(t, { hp: 7500, dec: 0.06, vel: 0.55 * vel });
    else for (let i = 0; i < 3; i++) this.noiseHit(t + i * 0.011, { bp: 1300, q: 1.1, dec: i === 2 ? 0.14 : 0.012, vel: 0.8 * vel });
  }
  glass(m, t, vel = 1) {
    const ctx = this.ctx, f = mtof(m + 12);
    for (const [mul, amp, dec] of [[1, 1, 1.4], [2.76, 0.5, 0.9], [5.4, 0.3, 0.5], [8.93, 0.15, 0.3]]) {
      const g = ctx.createGain(); g.connect(this.bus); this.env(g, t, 0.16 * vel * amp, dec, 0.001); this.osc('sine', f * mul, t, t + dec + 0.05, g);
    }
    for (let i = 0; i < 7; i++) this.noiseHit(t + 0.02 + i * 0.018 + Math.random() * 0.02, { hp: 5000 + Math.random() * 4000, dec: 0.03, vel: 0.35 * vel });
  }
  boing(t, vel = 1) {
    const ctx = this.ctx, g = ctx.createGain(); g.connect(this.bus); this.env(g, t, 0.12 * vel, 0.32, 0.003);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(420, t + 0.12); o.frequency.exponentialRampToValueAtTime(260, t + 0.3);
    o.connect(g); o.start(t); o.stop(t + 0.4);
  }
  tick(t, hi) { this.noiseHit(t, { bp: hi ? 4200 : 2600, q: 6, dec: 0.025, vel: 0.55 }); }

  /* Bir platform vuruşunun sesini zamanla. prev: önceki notanın midi değeri (kayma için). */
  hit(p, t, imp = 6, prev = 0, spb = 0.5) {
    const vel = Math.max(0.55, Math.min(1, 0.5 + imp / 14));
    switch (p.t) {
      case 'rampa': return prev;
      case 'davul': this.drum(p.p || 0, t, vel); return prev;
      case 'akor': { const third = p.p === 1 ? 3 : 4; this.voice(p.m, t, p.L, { vel }); this.voice(p.m + third, t + 0.012, p.L, { vel: vel * 0.6 }); this.voice(p.m + 7, t + 0.024, p.L, { vel: vel * 0.6 }); return p.m; }
      case 'oktav': this.voice(p.m, t, p.L, { vel }); this.voice(p.m + 12, t + 0.008, p.L, { vel: vel * 0.55 }); return p.m;
      case 'yanki': this.voice(p.m, t, p.L, { vel, echo: true }); return p.m;
      case 'kayma': this.voice(p.m, t, p.L, { vel, glide: prev || p.m - 5 }); return p.m;
      case 'ziplat': this.boing(t, vel); this.voice(p.m, t, p.L, { vel }); return p.m;
      case 'cam': this.glass(p.m, t, vel); return p.m;
      case 'zaman': {
        this.voice(p.m, t, p.L, { vel }); const beats = HOLDS[p.p] ?? 1;
        for (let b = 0.5; b < beats - 0.01; b += 0.5) this.tick(t + b * spb, b % 1 === 0);
        return p.m;
      }
      default: this.voice(p.m, t, p.L, { vel }); return p.m;
    }
  }
}
