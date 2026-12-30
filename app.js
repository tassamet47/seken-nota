/* Seken Nota — sahne, düzenleme, oynatma, video, paylaşım */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as E from './engine.js?v=8';
import { Sound, INSTS } from './audio.js?v=4';

const $ = id => document.getElementById(id);
const body = document.body;
const NOTE_HEX = ['#FF3D6E', '#FF6A3D', '#FF9A3D', '#FFC93D', '#FFEE3D', '#9DFF3D', '#3DFF8A', '#3DFFE0', '#3DC0FF', '#4D7BFF', '#8B5CFF', '#E03DFF'];
const DRUM_HEX = ['#FF4D6D', '#FFD166', '#9BF6FF', '#F4A3FF'];
const TYPE_HEX = { nota: null, akor: '#FFC93D', oktav: '#3DFFE0', yanki: '#4D7BFF', kayma: '#9DFF3D', ziplat: '#FF6A3D', zaman: '#FFEE3D', cam: '#BFF6FF', davul: '#FF4D6D', rampa: '#8C93B8' };
const DEPTH = 0.7;
const GREY = new THREE.Color(0x8a90a8), GREY_BODY = new THREE.Color(0x1c1e26);
/* görünüm tercihleri (bilye:look) */
const LOOK_DEF = { ball: 'cam', bg: 'anomali', dim: 35, shape: 'cubuk', pal: 'neon', grid: true };
const LOOK = (() => { let o = {}; try { o = JSON.parse(localStorage.getItem('bilye:look') || '{}'); } catch (e) { }
  let bi = '', gi = '', ni = ''; try { bi = localStorage.getItem('bilye:lookBall') || ''; gi = localStorage.getItem('bilye:lookBg') || ''; ni = localStorage.getItem('bilye:lookNote') || ''; } catch (e) { }
  return { ...LOOK_DEF, ...o, ballImg: bi, bgImg: gi, noteImg: ni }; })();
let LK_NOTE_TEX = null, LK_NOTE_V = 0;   // yüklenen nota görseli (yüklenince LK_NOTE_V artar, platformlar yeniden kurulur)
const lkShape = () => LOOK.shape === 'img' ? (LK_NOTE_TEX ? 'img' : 'tup') : LOOK.shape;
const lookHex = hex => { if (LOOK.pal === 'neon') return hex; const c = new THREE.Color(hex);
  if (LOOK.pal === 'pastel') c.lerp(new THREE.Color(0xffffff), 0.32); else if (LOOK.pal === 'buz') c.lerp(new THREE.Color(0x7fd8ff), 0.6);
  return '#' + c.getHexString(); };
function platGeo(L) {
  const sh = lkShape(), TH = E.TH;
  if (sh === 'img') return new THREE.CylinderGeometry(TH * 0.2, TH * 0.2, L, 14, 1).rotateZ(Math.PI / 2);
  if (sh === 'kapsul') { const r = TH * 0.62; return new THREE.CapsuleGeometry(r, Math.max(0.01, L - 2 * r), 6, 18).rotateZ(Math.PI / 2); }
  if (sh === 'tup') return new THREE.CylinderGeometry(TH * 0.32, TH * 0.32, L, 18, 1).rotateZ(Math.PI / 2);
  if (sh === 'kristal') { const h = Math.min(0.16, L / 4), s = new THREE.Shape();
    s.moveTo(-L / 2, 0); s.lineTo(-L / 2 + h, TH * 0.62); s.lineTo(L / 2 - h, TH * 0.62); s.lineTo(L / 2, 0); s.lineTo(L / 2 - h, -TH * 0.62); s.lineTo(-L / 2 + h, -TH * 0.62); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: DEPTH * 0.8, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.012, bevelSegments: 1 }).translate(0, 0, -DEPTH * 0.4); }
  return new RoundedBoxGeometry(L, TH, DEPTH, 2, 0.05);
}
function platEdges(L) {
  if (lkShape() === 'cubuk') return new THREE.EdgesGeometry(new THREE.BoxGeometry(L + 0.02, E.TH + 0.02, DEPTH + 0.02));
  if (lkShape() === 'kristal') return new THREE.EdgesGeometry(platGeo(L), 25);
  return new THREE.BufferGeometry();
}
const platHex = p => p.t === 'davul' ? DRUM_HEX[p.p || 0] : p.t === 'rampa' ? '#8C93B8' : NOTE_HEX[((p.m % 12) + 12) % 12];

/* ---------- durum ---------- */
const S = { plats: [], start: { x: 0, y: 0 }, bpm: 120, inst: 0, song: '', ans: '', zor: 'ORTA', seq: true };
let uid = 1; const tag = p => (p._id = uid++, p);
let mode = 'edit', tool = null, sel = null, tl = null, dirty = true, camMode = 'follow';
let showPath = true, snapOn = true, lastNote = 72, lastAngle = -0.2618, pristine = false, guest = false;
const hist = [];
const snd = new Sound();

/* ---------- three ---------- */
const canvas = $('gl');
let renderer;
const MOB = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }   // son geçiş tam ekran tek dörtgen, kenar yumuşatma boşa giderdi
catch (e) { $('nogl').hidden = false; throw e; }
const DPR = Math.min(devicePixelRatio || 1, 2);
/* Kalite kademeleri: d = çözünürlük, sky = gökyüzü çözünürlüğü (1 = doğrudan), every = gökyüzü kaç karede bir, bloom = parıltı çözünürlüğü (0 = kapalı) */
const QS = MOB ? [{ d: 1.5, sky: 0.34, every: 2, bloom: 0.4 }, { d: 1.75, sky: 0.4, every: 2, bloom: 0.5 }, { d: 2, sky: 0.5, every: 1, bloom: 0.6 }, { d: 2, sky: 1, every: 1, bloom: 1 }] : [{ d: 0.85, sky: 0.25, every: 4, bloom: 0 }, { d: 1, sky: 0.3, every: 3, bloom: 0.3 }, { d: 1.25, sky: 0.34, every: 2, bloom: 0.4 }, { d: 1.5, sky: 1, every: 1, bloom: 1 }];
let ql = MOB ? 2 : 3; const Q = () => QS[ql];
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06050d);
/* arka plan: uzayda dönen bir anomali, bulutsu ve yıldızlar */
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), new THREE.ShaderMaterial({
  uniforms: { uT: { value: 0 }, uDim: { value: 1 }, uStar: { value: 1 } }, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  vertexShader: `varying vec3 vDir; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vDir = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = gl_Position.w; }`,
  fragmentShader: `uniform float uT, uDim, uStar; varying vec3 vDir;
    float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
      return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
    float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * n3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= .5; } return s; }
    vec3 rot(vec3 v, vec3 k, float a){ return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1. - cos(a)); }
    void main(){
      vec3 d = normalize(vDir), A = normalize(vec3(-.06, -.1, -1.));
      float ang = acos(clamp(dot(d, A), -1., 1.));
      vec3 ds = rot(d, A, 1.6 / (ang * 5. + .25) + uT * .06);
      float n = fbm(ds * 2.4 + vec3(0., 0., uT * .012)), n2 = fbm(ds * 5.2 - vec3(uT * .018));
      vec3 neb = mix(vec3(.22, .05, .45), vec3(.02, .32, .52), smoothstep(.35, .75, n2));
      neb = mix(neb, vec3(.62, .07, .42), smoothstep(.58, .85, n) * .6);
      vec3 col = vec3(.01, .006, .024) + neb * smoothstep(.4, .92, n) * .34;
      float ring = exp(-pow((ang - .12) / .012, 2.)) * .42 + exp(-pow((ang - .12) / .05, 2.)) * .14;
      col += mix(vec3(1., .42, .88), vec3(.35, .9, 1.), n2) * ring * (.55 + .45 * n2);
      col += vec3(.32, .14, .66) * exp(-ang * 4.5) * .26;
      col *= smoothstep(.06, .1, ang);
      vec3 sp = d * 170.; vec3 ci = floor(sp); float rr = h3(ci);
      if (uStar > .5 && rr > .984) { float s = smoothstep(.28, 0., length(fract(sp) - .5)); col += vec3(.8, .85, 1.) * s * (.6 + .4 * sin(uT * 2. + rr * 90.)) * (rr - .984) * 40.; }
      gl_FragColor = vec4(col * uDim, 1.);
    }`,
}));
sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
/* telefonda gökyüzü küçük bir dokuya çizilir; yıldızlar bulanmasın diye ayrı nokta bulutudur */
const skyScene = new THREE.Scene(), skyRT = new THREE.WebGLRenderTarget(64, 64, { type: THREE.HalfFloatType, depthBuffer: false });
const stars = (() => { const n = 420, p = new Float32Array(n * 3), c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z), b = 0.15 + Math.random() ** 3 * 0.85; p.set([Math.cos(a) * r * 280, Math.sin(a) * r * 280, z * 280], i * 3); c.set([0.8 * b, 0.85 * b, b], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const o = new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); o.frustumCulled = false; o.renderOrder = -9; o.visible = false; scene.add(o); return o; })();
let skyN = 0;
function drawSky() {   // düşük çözünürlüklü gökyüzünü günceller
  stars.position.copy(camera.position);
  if (LOOK.bg !== 'anomali' && !(LOOK.bg === 'img' && !LOOK.bgImg)) return;
  if (Q().sky >= 1 || (!rec && skyN++ % Q().every)) return;
  renderer.setRenderTarget(skyRT); renderer.render(skyScene, camera); renderer.setRenderTarget(null);
}
scene.fog = new THREE.FogExp2(0x06050d, 0.016);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 500);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.24, 0.4, 0.6);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const amb = new THREE.AmbientLight(0x6a64a8, 0.7); scene.add(amb);
const dir = new THREE.DirectionalLight(0xbfc4ff, 0.6); dir.position.set(3, 6, 9); scene.add(dir);
const ballLight = new THREE.PointLight(0xffffff, 3, 9, 1.3); ballLight.position.set(0, 0, 1.2); scene.add(ballLight);
const lightCol = new THREE.Color(0xffffff), WHITE = new THREE.Color(0xffffff);

/* grid alanı */
const gridVS = `varying vec2 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }`;
const gridFS = `uniform vec3 uC; uniform vec2 uCtr, uBall; uniform float uR, uA, uS, uLR, uLOn; varying vec2 vW;
float ln(vec2 p){ vec2 g = abs(fract(p - .5) - .5) / fwidth(p); return 1. - min(min(g.x, g.y), 1.); }
void main(){ vec2 p = vW / uS; vec2 fw = fwidth(p); float lod = clamp(1. - (max(fw.x, fw.y) - .05) / .12, 0., 1.);
  float a = ln(p) * .06 * lod + ln(p / 4.) * .1;
  vec2 f = fract(p + .5) - .5; float dt = smoothstep(.05, .0, length(f)) * .32 * lod;
  float fade = exp(-length(vW - uCtr) / uR); float v = (a + dt) * fade * uA;
  v *= mix(1., mix(.02, 1.3, smoothstep(uLR, uLR * .25, length(vW - uBall))), uLOn); gl_FragColor = vec4(uC * v, 1.); }`;
function gridPlane(col, z, s, a) {
  const m = new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(col) }, uCtr: { value: new THREE.Vector2() }, uBall: { value: new THREE.Vector2() }, uR: { value: 16 }, uA: { value: a }, uS: { value: s }, uLR: { value: 4 }, uLOn: { value: 0 } },
    vertexShader: gridVS, fragmentShader: gridFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), m); g.position.z = z; g.renderOrder = -2; scene.add(g); return g;
}
const grid = gridPlane(0x3cf0ff, 0, 1, 1);
const grid2 = gridPlane(0x8b5cff, -7, 2, 0.45);
{
  const n = 900, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 140; pos[i * 3 + 1] = 40 - Math.random() * 260; pos[i * 3 + 2] = -18 - Math.random() * 50;
    const c = new THREE.Color().setHSL(0.62 + Math.random() * 0.3, 0.8, 0.6 + Math.random() * 0.3); col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false, sizeAttenuation: true })));
}

/* dokular */
function dotTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}
const DOT = dotTex();
const symCache = new Map();
function symTex(sym, hex) {
  const k = sym + hex; if (symCache.has(k)) return symCache.get(k);
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = 'rgba(8,6,20,.85)'; x.beginPath(); x.arc(64, 64, 52, 0, 7); x.fill();
  x.strokeStyle = hex; x.lineWidth = 7; x.shadowColor = hex; x.shadowBlur = 14; x.stroke();
  x.fillStyle = hex; x.font = '700 64px "Chakra Petch", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(sym, 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; symCache.set(k, t); return t;
}

/* bilye */
const ball = new THREE.Group(); scene.add(ball);
const ballMat = new THREE.MeshPhysicalMaterial({ color: 0xdfe8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45, depthWrite: false, iridescence: 1, iridescenceIOR: 1.35, iridescenceThicknessRange: [120, 700], envMapIntensity: 2.2, clearcoat: 1 });
ball.add(new THREE.Mesh(new THREE.SphereGeometry(E.RB, 48, 32), ballMat));
const core = new THREE.Mesh(new THREE.SphereGeometry(E.RB * 0.5, 20, 14), new THREE.MeshBasicMaterial({ color: 0xcfe6ff }));
ball.add(core);
const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: DOT, color: 0xbfd8ff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
halo.scale.set(0.9, 0.9, 1); ball.add(halo);
const startRing = new THREE.Mesh(new THREE.RingGeometry(E.RB + 0.08, E.RB + 0.12, 48), new THREE.MeshBasicMaterial({ color: 0x3cf0ff, transparent: true, opacity: 0.8, depthWrite: false }));
scene.add(startRing);
const holdRing = new THREE.Mesh(new THREE.RingGeometry(0.27, 0.31, 48, 1, 0, Math.PI * 1.6), new THREE.MeshBasicMaterial({ color: 0xffee3d, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
scene.add(holdRing);

/* iz */
const TRAIL = 46, trailPos = new Float32Array(TRAIL * 3), trailCol = new Float32Array(TRAIL * 3);
const trailGeo = new THREE.BufferGeometry();
trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 3));
const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
trail.frustumCulled = false; scene.add(trail);

/* kıvılcımlar */
const PN = 1000, pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pBase = new Float32Array(PN * 3), pVel = new Float32Array(PN * 3), pLife = new Float32Array(PN);
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const sparks = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.1, map: DOT, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
sparks.frustumCulled = false; scene.add(sparks);
let pHead = 0;
function burst(x, y, col, n, spd, nx = 0, ny = 1) {
  for (let j = 0; j < n; j++) {
    const i = pHead; pHead = (pHead + 1) % PN;
    pPos[i * 3] = x; pPos[i * 3 + 1] = y; pPos[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
    const a = Math.random() * 6.283, s = spd * (0.3 + Math.random());
    pVel[i * 3] = Math.cos(a) * s + nx * spd * 0.8; pVel[i * 3 + 1] = Math.sin(a) * s + ny * spd * 0.8; pVel[i * 3 + 2] = (Math.random() - 0.5) * s;
    pBase[i * 3] = col.r; pBase[i * 3 + 1] = col.g; pBase[i * 3 + 2] = col.b; pLife[i] = 0.7 + Math.random() * 0.5;
  }
}
function updSparks(dt) {
  for (let i = 0; i < PN; i++) {
    if (pLife[i] <= 0) { if (pCol[i * 3] || pCol[i * 3 + 1] || pCol[i * 3 + 2]) { pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; } continue; }
    pLife[i] -= dt * 1.5; const l = Math.max(0, pLife[i]);
    pVel[i * 3 + 1] -= 7 * dt;
    pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    pCol[i * 3] = pBase[i * 3] * l; pCol[i * 3 + 1] = pBase[i * 3 + 1] * l; pCol[i * 3 + 2] = pBase[i * 3 + 2] * l;
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
}
const rings = [];
for (let i = 0; i < 10; i++) {
  const r = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  r.userData.life = 0; r.visible = false; scene.add(r); rings.push(r);
}
let ringHead = 0;
function shock(x, y, col) { const r = rings[ringHead]; ringHead = (ringHead + 1) % rings.length; r.position.set(x, y, 0.02); r.material.color.copy(col); r.userData.life = 1; r.visible = true; }

/* yol ve vuruş noktaları */
const pathLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0x3cf0ff, dashSize: 0.16, gapSize: 0.12, transparent: true, opacity: 0.55, depthWrite: false }));
pathLine.frustumCulled = false; scene.add(pathLine);
const beatPts = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 0.2, map: DOT, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
const halfPts = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 0.11, map: DOT, color: 0x9fa8ff, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
const barPts = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ size: 0.34, map: DOT, color: 0xff3dcb, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
for (const o of [beatPts, halfPts, barPts]) { o.frustumCulled = false; scene.add(o); }

const badLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xff3355, dashSize: 0.14, gapSize: 0.1, transparent: true, opacity: 0.9, depthWrite: false }));
badLine.frustumCulled = false; scene.add(badLine);
function sqTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(255,255,255,.28)'; x.beginPath(); x.roundRect(6, 6, 52, 52, 12); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 3; x.stroke(); return new THREE.CanvasTexture(c);
}
const ZMAX = 4000;
const zone = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.46, 0.46), new THREE.MeshBasicMaterial({ map: sqTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), ZMAX);
zone.count = 0; zone.frustumCulled = false; zone.renderOrder = -1; scene.add(zone);
const zoneHover = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: sqTex(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
zoneHover.visible = false; scene.add(zoneHover);
const numCache = new Map();
function numTex(n) {
  if (numCache.has(n)) return numCache.get(n);
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(6,5,13,.8)'; x.beginPath(); x.arc(32, 32, 26, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 3; x.stroke();
  x.fillStyle = '#fff'; x.font = `700 ${n > 99 ? 22 : 28}px "Chakra Petch", system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; numCache.set(n, t); return t;
}
const nums = [];
function numSprite(i) {
  while (nums.length <= i) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false })); sp.scale.set(0.34, 0.34, 1); scene.add(sp); nums.push(sp); }
  return nums[i];
}

/* seçim tutamakları ve hayalet */
const selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }));
selBox.visible = false; scene.add(selBox);
const knobs = [0, 1].map(() => {
  const k = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), new THREE.MeshBasicMaterial({ color: 0x7fd8ff }));
  const r = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.165, 32), new THREE.MeshBasicMaterial({ color: 0x3cf0ff, transparent: true, opacity: 0.6, depthWrite: false }));
  k.add(r); k.visible = false; scene.add(k); return k;
});
const ghost = new THREE.Mesh(new THREE.BoxGeometry(1, E.TH, DEPTH), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
ghost.visible = false; scene.add(ghost);

/* ---------- platform meshleri ---------- */
const meshes = new Map();
const keyOf = p => `${p.t}|${p.L}|${p.m}|${p.p}|${lkShape()}|${LOOK.pal}|${LK_NOTE_V}`;
function makeMesh(p) {
  const hex = lookHex(platHex(p)), col = new THREE.Color(hex), g = new THREE.Group();
  const mat = p.t === 'cam'
    ? new THREE.MeshPhysicalMaterial({ color: col.clone().lerp(new THREE.Color(0xffffff), 0.6), emissive: col, emissiveIntensity: 0.4, transparent: true, opacity: 0.5, roughness: 0.05, clearcoat: 1 })
    : new THREE.MeshStandardMaterial({ color: col.clone().multiplyScalar(0.22), emissive: col, emissiveIntensity: 0.8, roughness: 0.35, metalness: 0.2 });
  const bodyM = new THREE.Mesh(platGeo(p.L), mat);
  const edges = new THREE.LineSegments(platEdges(p.L), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.9 }));
  g.add(bodyM, edges);
  let img = null;
  if (lkShape() === 'img') {   // görsel, üst kenarı bilyenin çarptığı yüzeyde olacak şekilde aşağı sarkar; oranı bozulmadan kırpılır
    const ia = LK_NOTE_TEX.image.width / LK_NOTE_TEX.image.height, H = Math.min(0.9, Math.max(0.3, p.L / ia)), pa = p.L / H;
    const t = LK_NOTE_TEX.clone(); t.needsUpdate = true;
    if (pa > ia) { t.repeat.set(1, ia / pa); t.offset.set(0, (1 - ia / pa) / 2); } else { t.repeat.set(pa / ia, 1); t.offset.set((1 - pa / ia) / 2, 0); }
    const im = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    im.userData.lkTex = true;
    img = new THREE.Mesh(new THREE.PlaneGeometry(p.L, H), im); img.position.set(0, E.TH * 0.2 - H / 2, 0); img.renderOrder = 1; g.add(img);
  }
  let spr = null;
  if (p.t !== 'nota') {
    spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: symTex(E.TYPES[p.t].sym, hex), transparent: true, depthWrite: false }));
    spr.scale.set(0.42, 0.42, 1); spr.position.set(0, 0.36, 0); g.add(spr);
  }
  g.userData = { key: keyOf(p), mat, edges, spr, img, col, bodyCol: mat.color.clone(), op: mat.opacity, flash: 0, lit: 0, broken: false, cm: 1 };
  scene.add(g); return g;
}
function syncMeshes() {
  const seen = new Set();
  for (const p of S.plats) {
    let m = meshes.get(p._id);
    if (m && m.userData.key !== keyOf(p)) { disposeMesh(m); meshes.delete(p._id); m = null; }
    if (!m) { m = makeMesh(p); meshes.set(p._id, m); }
    m.position.set(p.x, p.y, 0); m.rotation.z = p.a; seen.add(p._id);
  }
  for (const [id, m] of meshes) if (!seen.has(id)) { disposeMesh(m); meshes.delete(id); }
}
function disposeMesh(m) { scene.remove(m); m.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.userData.lkTex) o.material.map.dispose(); o.material.dispose(); } }); }

/* ---------- akış hesabı ---------- */
let hitSet = new Set();
function recompute() {
  if (S.seq && S.plats.length) { tl = E.seqTimeline(S.plats, S.bpm); S.start = { x: tl.start.x, y: tl.start.y }; syncMeshes(); }
  else tl = E.runTimeline(S.plats, S.start, S.bpm);
  hitSet = new Set(tl.hits.map(h => h.i));
  // yol
  const P = tl.pts, n = P.length / 2, step = 2, arr = [];
  for (let i = 0; i < n; i += step) arr.push(P[i * 2], P[i * 2 + 1], 0.01);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  pathLine.geometry.dispose(); pathLine.geometry = g; pathLine.computeLineDistances();
  const spb = 60 / S.bpm, b = [], h = [], br = []; const o = { x: 0, y: 0 };
  let k = 0;
  for (let t = E.LEAD; t < tl.dur - 0.05; t += spb / 2, k++) {
    sampleAt(t, o); (k % 8 === 0 ? br : k % 2 === 0 ? b : h).push(o.x, o.y, 0.03);
  }
  const set = (pts, a) => { pts.geometry.dispose(); const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); pts.geometry = gg; };
  set(beatPts, b); set(halfPts, h); set(barPts, br);
  // kurala uymayan yaylar kırmızı
  const red = [];
  if (tl.bad && tl.bad.length) for (const i of tl.bad) {
    const t0 = tl.hits[i].t, t1 = tl.hits[i + 1] ? tl.hits[i + 1].t : t0 + 0.5;
    for (let t = t0; t <= t1; t += 1 / 60) { sampleAt(t, o); red.push(o.x, o.y, 0.04); }
    red.push(NaN, NaN, NaN);
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(red.filter((v, j) => !Number.isNaN(red[j - (j % 3)])), 3));
  badLine.geometry.dispose(); badLine.geometry = rg; badLine.computeLineDistances();
  computeZone(drag && drag.kind === 'move' && drag.k >= 1 ? drag.k : S.plats.length);
  dirty = false;
}
/* görüş alanı: bilyenin bir sonraki notada ulaşabileceği hücreler */
let zoneSet = new Set(), zoneK = -1;
function computeZone(k) {
  zoneK = k; zoneSet = new Set();
  if (!S.seq || k < 1 || k > S.plats.length) { zone.count = 0; return; }
  const cells = E.seqZone(S.plats, S.bpm, k, { L: k < S.plats.length ? S.plats[k].L : 1.5 });
  const m4 = new THREE.Matrix4(), c = new THREE.Color(), P0 = S.plats[k - 1]; let n = 0;
  for (const z of cells) {
    if (n >= ZMAX) break; zoneSet.add(z.x + ',' + z.y);
    const fall = Math.exp(-Math.hypot(z.x - P0.x, z.y - P0.y) / 9), f = (0.35 + 0.65 * z.q) * (0.5 + 0.5 * fall);
    m4.makeTranslation(z.x, z.y, -0.03); zone.setMatrixAt(n, m4); c.setRGB(0.12 * f, 0.75 * f, 1.0 * f); zone.setColorAt(n, c); n++;
  }
  zone.count = n; zone.instanceMatrix.needsUpdate = true; if (zone.instanceColor) zone.instanceColor.needsUpdate = true;
}
function sampleAt(t, out) {
  const P = tl.pts, n = P.length / 2; let f = t * tl.hz; if (f < 0) f = 0;
  const i = Math.floor(f);
  if (i >= n - 1) { out.x = P[2 * n - 2]; out.y = P[2 * n - 1]; return out; }
  const a = f - i; out.x = P[2 * i] + (P[2 * i + 2] - P[2 * i]) * a; out.y = P[2 * i + 1] + (P[2 * i + 3] - P[2 * i + 1]) * a; return out;
}
/* Döngü videosu: son notadan sonra bilye 3D bir yayla başlangıca süzülür ve durur.
   Video tam o anda biter, başa sarınca hareket, kamera ve renkler kesintisiz devam eder. */
const LOOPC = new THREE.Color(0xbfd8ff);
function posAt(t, o) {
  const R = run && run.ret;
  if (R && t > R.t0) {
    const s = Math.min(1, (t - R.t0) / R.D), s2 = s * s, s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2;
    o.x = h00 * R.x0 + h10 * R.D * R.vx + h01 * R.x1; o.y = h00 * R.y0 + h10 * R.D * R.vy + h01 * R.y1;
    const zs = Math.sin(Math.PI * s); o.z = R.z * zs * zs; return o;
  }
  sampleAt(t, o); o.z = 0; return o;
}
function setupLoop() {
  const H = tl.hits; if (!H.length) return;
  const spb = 60 / S.bpm, last = H[H.length - 1], lp = S.plats[last.i], hold = lp && lp.t === 'zaman' ? (E.HOLDS[lp.p] ?? 1) * spb : 0;
  const r0 = last.t + hold + 0.2, a = { x: 0, y: 0 }, b = { x: 0, y: 0 }, st = { x: 0, y: 0 };
  sampleAt(r0, a); sampleAt(r0 + 0.01, b); sampleAt(0, st);
  run.ret = { t0: r0, D: 1, x0: a.x, y0: a.y, vx: (b.x - a.x) / 0.01, vy: (b.y - a.y) / 0.01, x1: st.x, y1: st.y, z: 2.4, hold };
  run.skyT0 = clock.elapsedTime; run.rot0 = { x: ball.rotation.x, z: ball.rotation.z }; run.snapCam = true;
  darkOn = run.light ? 1 : 0; lightCol.copy(LOOPC); ballLight.color.copy(LOOPC); ballLight.intensity = 4;
  grid.material.uniforms.uA.value = 0.6;   // oynatmadaki ızgara parlaklığı (yoksa başta yavaşça kısılır)
  loopTiming();
}
/* Videonun ne zaman biteceği: son notadan sonraki ilk nota (döngünün başı) tam vuruşa, mümkünse ölçü başına düşsün */
function loopTiming() {
  const H = tl.hits, R = run.ret, spb = 60 / S.bpm, REST = 0.35;   // bilye başa REST kadar erken varır: yavaş cihaz son kareleri düşürse de görüntü aynı
  const pre = run.rec && rec && rec.a0 ? Math.max(0, run.t0 - rec.a0) : 0.3;
  const t1 = H[0].t, tN = H[H.length - 1].t, Bn = (tN - t1) / spb;
  let G = Math.ceil((R.hold + 0.2 + 1.25 + REST + pre + t1) / spb - 1e-6);   // en az ~1.25 sn dönüş
  if (Math.abs(Bn - Math.round(Bn)) < 0.02) G += (4 - (Math.round(Bn) + G) % 4) % 4;
  const tE = tN + G * spb - pre - t1;
  R.D = tE - REST - R.t0; run.loopE = tE; run.pre = pre;
}
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
let saveT = 0;
function changed(keepPristine) {
  if (!keepPristine) pristine = false;
  dirty = true; syncMeshes();
  clearTimeout(saveT); saveT = setTimeout(save, 300);
  refreshInsp();
}
function save() { if (guest) return; try { localStorage.setItem('bilye:cur', JSON.stringify({ ...E.packState(S), pr: pristine ? 1 : 0, md: 2 })); } catch (e) { } }
function snapshot() { return JSON.stringify(E.packState(S)); }
function pushHist() { hist.push(snapshot()); if (hist.length > 60) hist.shift(); }
function restore(json) {
  const st = E.unpackState(JSON.parse(json));
  S.plats = st.plats.map(tag); S.start = st.start; S.bpm = st.bpm; S.inst = st.inst; S.song = st.song; S.ans = st.ans; S.zor = st.zor || 'ORTA'; S.seq = st.seq;
  snd.inst = S.inst; sel = null; changed(); updTransport();
}
function undo() { if (mode !== 'edit') return; if (!hist.length) return toast('Geri alınacak bir şey yok'); restore(hist.pop()); toast('Geri alındı'); }

/* ---------- kamera ---------- */
const camE = { x: 0, y: -4, d: 17 };
const look = new THREE.Vector3(0, -4, 0), camP = new THREE.Vector3(0, -4, 17), tmpV = new THREE.Vector3(), tmpL = new THREE.Vector3();
let camTrans = 0;
const visH = d => 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
function setEditCam(immediate) {
  if (immediate) { look.set(camE.x, camE.y, 0); camP.set(camE.x, camE.y, camE.d); }
  camera.position.copy(camP); camera.up.set(0, 1, 0); camera.lookAt(look);
}
function frameAll() {
  let x0 = S.start.x - 2, x1 = S.start.x + 2, y0 = S.start.y - 3, y1 = S.start.y + 1;
  for (const p of S.plats) { x0 = Math.min(x0, p.x - p.L / 2); x1 = Math.max(x1, p.x + p.L / 2); y0 = Math.min(y0, p.y - 0.5); y1 = Math.max(y1, p.y + 0.5); }
  const w = (x1 - x0) * 1.15 + 1, h = (y1 - y0) * 1.1 + 2, t = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camE.x = (x0 + x1) / 2; camE.y = (y0 + y1) / 2; camE.d = Math.min(150, Math.max(8, Math.max(h / t, w / (t * camera.aspect))));
  camTrans = 0.7;
}
function frameStart() {
  const t = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camE.d = Math.max(11, Math.min(20, 14 / (t * camera.aspect)));
  camE.x = S.start.x; camE.y = S.start.y - visH(camE.d) * 0.3; camTrans = 0.7;
}

/* ---------- palet ve denetçi ---------- */
const TOOL_ORDER = [null, ...E.TYPE_LIST];
function tileHex(t) { return t === 'nota' ? NOTE_HEX[lastNote % 12] : TYPE_HEX[t]; }
function buildPalette() {
  $('palette').innerHTML = TOOL_ORDER.map(t => {
    if (!t) return `<button class="tile hand ${tool === null ? 'on' : ''}" data-t="" type="button" style="--c:#EDEBFF" title="Kısayol: Alt basılı tutup sürükle, elindeki platform bırakılmadan grid kayar"><span class="sym">✋</span><span class="bar" style="background:transparent;box-shadow:none;border:1.5px dashed #EDEBFF66"></span><b>Seç / Kaydır</b><small class="kb">Kısayol: Alt basılı tut</small></button>`;
    const T = E.TYPES[t], c = tileHex(t);
    return `<button class="tile ${tool === t ? 'on' : ''}" data-t="${t}" type="button" style="--c:${c}" title="${T.d}"><span class="sym">${T.sym}</span><span class="bar ${t === 'cam' ? 'cam' : ''}"></span><b>${T.ad}</b></button>`;
  }).join('');
}
$('palette').addEventListener('click', e => {
  const b = e.target.closest('.tile'); if (!b) return;
  const t = b.dataset.t || null;
  tool = (tool === t) ? null : t; buildPalette();
  if (tool) { toast(`${E.TYPES[tool].ad}: grid'de bir yere dokun, platform yerleşsin`); select(null); }
  snd.init();
});

const PC_W = [0, 2, 4, 5, 7, 9, 11], PC_B = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]];
function buildPiano() {
  const pn = $('piano');
  pn.innerHTML = PC_W.map(pc => `<button class="w" type="button" data-pc="${pc}" style="--c:${NOTE_HEX[pc]}">${E.NOTE_TR[pc]}</button>`).join('')
    + PC_B.map(([pc, at]) => `<button class="k" type="button" data-pc="${pc}" aria-label="${E.NOTE_TR[pc]}" style="--c:${NOTE_HEX[pc]};left:calc(${at}*100%/7 - 100%/7*.31)"></button>`).join('');
}
buildPiano();
$('iTypes').innerHTML = E.TYPE_LIST.map(t => `<button type="button" data-t="${t}" style="--c:${TYPE_HEX[t] || '#EDEBFF'}"><i>${E.TYPES[t].sym}</i>${E.TYPES[t].ad}</button>`).join('');
$('legend').innerHTML = E.TYPE_LIST.map(t => `<div><b style="--c:${TYPE_HEX[t] || '#EDEBFF'}"><i>${E.TYPES[t].sym}</i> ${E.TYPES[t].ad}</b>${E.TYPES[t].d}</div>`).join('');

function select(p) { sel = p; refreshInsp(); }
function refreshInsp() {
  const box = $('insp');
  if (!sel || mode !== 'edit' || !S.plats.includes(sel)) { box.hidden = true; if (sel && !S.plats.includes(sel)) sel = null; return; }
  if (box.hidden) inspOpenedAt = performance.now();
  box.hidden = false;
  const p = sel, T = E.TYPES[p.t], hex = platHex(p), pitched = p.t !== 'davul' && p.t !== 'rampa';
  box.style.setProperty('--c', hex);
  $('iType').textContent = T.ad; $('iType').style.setProperty('--c', hex);
  $('iNote').textContent = p.t === 'davul' ? E.DRUMS[p.p || 0] : p.t === 'rampa' ? 'Sessiz' : E.noteName(p.m);
  $('iDesc').textContent = T.d;
  for (const b of $('iTypes').children) b.classList.toggle('on', b.dataset.t === p.t);
  $('piano').classList.toggle('off', !pitched);
  for (const b of $('piano').children) b.classList.toggle('on', pitched && +b.dataset.pc === ((p.m % 12) + 12) % 12);
  $('iOct').textContent = Math.floor(p.m / 12) - 1;
  $('iLen').textContent = p.L.toFixed(2).replace(/\.?0+$/, '');
  $('iAng').textContent = Math.round(-p.a * 180 / Math.PI) + '°';
  const idx = S.plats.indexOf(p);
  if (S.seq) $('iType').textContent = `${idx + 1}. ${T.ad}`;
  $('iAngStep').hidden = S.seq; $('iBeat').hidden = S.seq; $('iDup').hidden = S.seq;
  const fd = d => ({ 0.25: '¼', 0.5: '½', 0.75: '¾', 1.5: '1½' })[d] || String(d);
  $('iDurRow').innerHTML = S.seq ? `<span class="dlbl">Sonraki notaya<br><b>vuruş</b></span><div class="seg dur">${E.DURS.map(d => `<button type="button" data-dd="${d}" class="${p.d === d ? 'on' : ''}">${fd(d)}</button>`).join('')}</div>` : '';
  const pr = $('iParamRow');
  if (p.t === 'zaman') pr.innerHTML = `<div class="seg" style="flex:1">${E.HOLDS.map((h, i) => `<button type="button" data-pp="${i}" class="${(p.p ?? 1) === i ? 'on' : ''}">${h === 0.5 ? '½' : h} vuruş</button>`).join('')}</div>`;
  else if (p.t === 'davul') pr.innerHTML = `<div class="seg" style="flex:1">${E.DRUMS.map((d, i) => `<button type="button" data-pp="${i}" class="${(p.p || 0) === i ? 'on' : ''}">${d}</button>`).join('')}</div>`;
  else if (p.t === 'akor') pr.innerHTML = `<div class="seg" style="flex:1"><button type="button" data-pp="0" class="${!p.p ? 'on' : ''}">Majör (neşeli)</button><button type="button" data-pp="1" class="${p.p === 1 ? 'on' : ''}">Minör (hüzünlü)</button></div>`;
  else pr.innerHTML = '';
}
function preview(p) { snd.init(); snd.hit(p, snd.now + 0.02, 6, 0, 60 / S.bpm); }
/* panel parmağın altında açılınca aynı dokunuş paneldeki bir düğmeye basmasın */
let inspOpenedAt = 0;
$('insp').addEventListener('click', e => { if (performance.now() - inspOpenedAt < 450) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
$('insp').addEventListener('click', e => {
  if (!sel) return; const p = sel;
  const tb = e.target.closest('#iTypes button');
  if (tb) { pushHist(); p.t = tb.dataset.t; p.p = p.t === 'zaman' ? 1 : 0; E.qp(p); changed(); preview(p); return; }
  const kb = e.target.closest('#piano button');
  if (kb) { pushHist(); p.m = (Math.floor(p.m / 12)) * 12 + (+kb.dataset.pc); E.qp(p); lastNote = p.m; changed(); preview(p); buildPalette(); return; }
  const db = e.target.closest('[data-dd]');
  if (db) { pushHist(); p.d = +db.dataset.dd; E.qp(p); changed(); return; }
  const pb = e.target.closest('[data-pp]');
  if (pb) { pushHist(); p.p = +pb.dataset.pp; changed(); preview(p); return; }
  const ab = e.target.closest('[data-a]'); if (!ab) return;
  const a = ab.dataset.a;
  if (a === 'hear') return preview(p);
  if (a === 'beat') return snapToBeat(p);
  pushHist();
  if (a === 'oct-') p.m = Math.max(36, p.m - 12);
  else if (a === 'oct+') p.m = Math.min(96, p.m + 12);
  else if (a === 'len-') p.L = Math.max(0.5, p.L - 0.25);
  else if (a === 'len+') p.L = Math.min(6, p.L + 0.25);
  else if (a === 'rot-') p.a += Math.PI / 36 * 3;
  else if (a === 'rot+') p.a -= Math.PI / 36 * 3;
  else if (a === 'dup') { const q = { ...p, x: p.x + 1, y: p.y - 1 }; delete q._id; tag(E.qp(q)); S.plats.push(q); sel = q; }
  else if (a === 'del') { S.plats.splice(S.plats.indexOf(p), 1); sel = null; }
  E.qp(p); if (a.startsWith('oct')) lastNote = p.m;
  if (a.startsWith('rot')) lastAngle = p.a;
  changed(); if (a.startsWith('oct')) preview(p);
});
$('iClose').onclick = () => select(null);

/* Seçili platformu, bilye tam bir vuruşta (ya da yarım vuruşta) çarpacak yere taşır. */
function snapToBeat(p) {
  if (S.seq) return;
  if (dirty) recompute();
  const idx = S.plats.indexOf(p), spb = 60 / S.bpm, others = S.plats.filter(q => q !== p);
  let th = tl.hits.find(h => h.i === idx)?.t;
  if (th == null) {
    const t2 = E.runTimeline(others, S.start, S.bpm), P = t2.pts; let best = 1e9;
    for (let i = 0; i < P.length / 2; i++) { const d = Math.hypot(P[2 * i] - p.x, P[2 * i + 1] - p.y); if (d < best) { best = d; th = i / t2.hz; } }
    if (best > 3) return toast('Bilyenin yolu bu platformun yakınından geçmiyor. Önce yola yaklaştır.');
  }
  const half = spb / 2; let tq = E.LEAD + Math.round((th - E.LEAD) / half) * half; if (tq < E.LEAD) tq = E.LEAD;
  const kq = Math.round(tq / E.DT), s = new E.Sim(others, S.start, S.bpm);
  while (s.k < kq - 1) s.step();
  if (s.hold) return toast('Bilye o anda bir zamanlayıcıda bekliyor. Başka bir yere dene.');
  const pk = s.peek(); let nx = -Math.sin(p.a), ny = Math.cos(p.a);
  if (nx * pk.vx + ny * pk.vy > 0) { nx = -nx; ny = -ny; }
  if (nx * pk.vx + ny * pk.vy > -1.5) return toast('Bilye bu açıyla çarpamıyor. Açıyı biraz değiştirip tekrar dene.');
  pushHist(); const ox = p.x, oy = p.y;
  p.x = pk.x - nx * (E.RC - 0.003); p.y = pk.y - ny * (E.RC - 0.003); E.qp(p);
  const t3 = E.runTimeline(S.plats, S.start, S.bpm), h = t3.hits.find(q => q.i === idx);
  if (!h || Math.abs(h.t - tq) > 0.01) { p.x = ox; p.y = oy; hist.pop(); changed(); return toast('Buraya oturtunca bilyenin önceki yolu bozuluyor. Platformu biraz kaydırıp tekrar dene.'); }
  const bt = (tq - E.LEAD) / spb + 1, lbl = Number.isInteger(bt) ? `${bt}.` : `${Math.floor(bt)}½.`;
  changed(); toast(`Tamam, bilye ${lbl} vuruşta çarpacak`);
}

/* ---------- işaretçi ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hitV = new THREE.Vector3();
function world(cx, cy) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera); ray.ray.intersectPlane(plane, hitV); return { x: hitV.x, y: hitV.y };
}
const snapP = v => (snapOn || S.seq) ? Math.round(v * 2) / 2 : Math.round(v * 100) / 100;
const snapA = a => { const st = snapOn ? Math.PI / 36 : Math.PI / 180; return Math.round(a / st) * st; };
function platAt(w) {
  let best = null, bd = 0.32;
  for (const p of S.plats) {
    const e = E.ends(p), dx = e[2] - e[0], dy = e[3] - e[1], l2 = dx * dx + dy * dy;
    let s = ((w.x - e[0]) * dx + (w.y - e[1]) * dy) / l2; s = Math.max(0, Math.min(1, s));
    const d = Math.hypot(e[0] + dx * s - w.x, e[1] + dy * s - w.y);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
const ptrs = new Map(); let drag = null, pinch = null;
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (mode !== 'edit' || camTrans > 0) return;
  snd.init();
  if (ptrs.size === 2) { drag = null; const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; return; }
  const w = world(e.clientX, e.clientY), tol = Math.max(0.22, visH(camE.d) / innerHeight * 22);
  drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, w0: w, hist: false, alt: e.altKey };
  if (e.altKey) { e.preventDefault(); ghost.visible = false; canvas.style.cursor = 'grabbing'; return; }
  if (sel) {
    const en = E.ends(sel);
    for (let k = 0; k < 2; k++) if (Math.hypot(en[k * 2] - w.x, en[k * 2 + 1] - w.y) < tol) { drag.kind = 'rot'; drag.end = k; return; }
  }
  if (!S.seq && Math.hypot(S.start.x - w.x, S.start.y - w.y) < Math.max(0.4, tol)) { drag.kind = 'start'; return; }
  const p = platAt(w);
  if (p) { select(p); drag.kind = 'move'; drag.off = { x: p.x - w.x, y: p.y - w.y }; drag.k = S.plats.indexOf(p); if (S.seq && drag.k >= 1) computeZone(drag.k); return; }
  if (tool) {
    const cx = snapP(w.x), cy = snapP(w.y), last = S.plats[S.plats.length - 1];
    if (S.seq && last && !zoneSet.has(cx + ',' + cy)) { drag.blocked = true; toast(zoneSet.size ? 'Bilye oraya ulaşamaz. Parlayan alana koy.' : 'Buradan sonra yer kalmadı. Son platformun "sonraki notaya" süresini değiştir ya da onu taşı.'); return; }
    pushHist(); drag.hist = true;
    const base = { t: tool, x: cx, y: cy, a: S.seq ? 0 : lastAngle, L: tool === 'davul' || tool === 'zaman' ? 1 : 1.5, m: lastNote, p: tool === 'zaman' ? 1 : 0, d: last ? last.d : 1 };
    const q = tag(E.qp(base)); S.plats.push(q); select(q); changed(); preview(q);
    drag.kind = 'move'; drag.off = { x: q.x - w.x, y: q.y - w.y }; drag.placed = true;
  }
});
canvas.addEventListener('pointermove', e => {
  const pt = ptrs.get(e.pointerId);
  if (pt) { pt.x = e.clientX; pt.y = e.clientY; }
  if (mode !== 'edit') return;
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const wpp = visH(camE.d) / innerHeight;
    camE.x -= (mx - pinch.mx) * wpp; camE.y += (my - pinch.my) * wpp;
    camE.d = Math.max(5, Math.min(150, camE.d * pinch.d / Math.max(20, d)));
    pinch = { d, mx, my }; setEditCam(true); return;
  }
  if (!drag) { // hover hayaleti
    if (e.pointerType === 'mouse' && tool && !e.altKey) { const w = world(e.clientX, e.clientY); ghostAt(w); } else ghost.visible = false;
    return;
  }
  const w = world(e.clientX, e.clientY);
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 5) drag.moved = true;
  if (drag.kind === 'pan') {
    if (!drag.moved) return;
    const wpp = visH(camE.d) / innerHeight;
    camE.x -= (e.clientX - drag.lx) * wpp; camE.y += (e.clientY - drag.ly) * wpp; drag.lx = e.clientX; drag.ly = e.clientY;
    setEditCam(true); return;
  }
  if (!drag.moved && !drag.placed) return;
  if (!drag.hist) { pushHist(); drag.hist = true; }
  if (drag.kind === 'move' && sel) {
    const nx = snapP(w.x + drag.off.x), ny = snapP(w.y + drag.off.y);
    if (S.seq && drag.k >= 1 && !zoneSet.has(nx + ',' + ny)) return;
    if (nx === sel.x && ny === sel.y) return;
    sel.x = nx; sel.y = ny; E.qp(sel); changed();
  }
  else if (drag.kind === 'rot' && sel) {
    const dx = w.x - sel.x, dy = w.y - sel.y, len = Math.hypot(dx, dy);
    let a = Math.atan2(dy, dx); if (drag.end === 0) a += Math.PI;
    if (!S.seq) { sel.a = snapA(E.normAngle(a)); lastAngle = sel.a; } sel.L = Math.max(0.5, Math.min(6, Math.round(len * 2 * 4) / 4)); E.qp(sel); changed();
  } else if (drag.kind === 'start') { S.start = { x: snapP(w.x), y: snapP(w.y) }; changed(); }
});
function endPtr(e) {
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch = null;
  if (!drag) return;
  if (drag.kind === 'pan' && !drag.moved && !drag.alt && !drag.blocked) select(null);
  if (drag.alt) canvas.style.cursor = altDown ? 'grab' : '';
  const wasMove = drag.kind === 'move' && S.seq; drag = null; if (wasMove) dirty = true;
}
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('pointerleave', () => { ghost.visible = false; });
canvas.addEventListener('wheel', e => {
  e.preventDefault(); if (mode !== 'edit') return;
  const w0 = world(e.clientX, e.clientY);
  camE.d = Math.max(5, Math.min(150, camE.d * Math.exp(e.deltaY * 0.0012))); setEditCam(true);
  const w1 = world(e.clientX, e.clientY); camE.x += w0.x - w1.x; camE.y += w0.y - w1.y; setEditCam(true);
}, { passive: false });
function ghostAt(w) {
  ghost.visible = true; const L = tool === 'davul' || tool === 'zaman' ? 1 : 1.5;
  const gx = snapP(w.x), gy = snapP(w.y), okc = !S.seq || !S.plats.length || zoneSet.has(gx + ',' + gy);
  ghost.scale.set(L, 1, 1); ghost.position.set(gx, gy, 0); ghost.rotation.z = S.seq ? 0 : lastAngle;
  ghost.material.color.set(okc ? (tool === 'nota' ? NOTE_HEX[lastNote % 12] : TYPE_HEX[tool]) : 0xff3355); ghost.material.opacity = okc ? 0.4 : 0.22;
  zoneHover.visible = S.seq && okc && S.plats.length > 0; zoneHover.position.set(gx, gy, -0.02);
}
/* Alt basılı tut: elindeki platformu bırakmadan grid'i kaydır */
let altDown = false;
function setAlt(on) { altDown = on; if (!drag) canvas.style.cursor = on && mode === 'edit' ? 'grab' : ''; if (on) ghost.visible = false; }
addEventListener('keydown', e => { if (e.key === 'Alt') { e.preventDefault(); setAlt(true); } });
addEventListener('keyup', e => { if (e.key === 'Alt') { e.preventDefault(); setAlt(false); } });
addEventListener('blur', () => setAlt(false));
addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input,textarea')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
  if (e.key === ' ') { e.preventDefault(); togglePlay(); return; }
  if (mode !== 'edit') return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { pushHist(); S.plats.splice(S.plats.indexOf(sel), 1); sel = null; changed(); }
  if (e.key === 'Escape') { tool = null; buildPalette(); select(null); ghost.visible = false; }
  if (sel && (e.key === 'q' || e.key === 'e')) { pushHist(); sel.a += (e.key === 'q' ? 1 : -1) * Math.PI / 36; E.qp(sel); lastAngle = sel.a; changed(); }
});

/* ---------- oynatma ---------- */
let run = null;
function resetLooks() {
  for (const m of meshes.values()) { m.userData.flash = 0; m.userData.lit = 0; m.userData.broken = false; m.visible = true; }
}
function play(opts = {}) {
  snd.init();
  if (mode === 'play') stop(true);
  if (dirty) recompute();
  select(null); ghost.visible = false; tool = null; buildPalette();
  mode = 'play'; body.classList.add('playing'); $('bPlayT').textContent = 'Durdur';
  resetLooks();
  const spb = 60 / S.bpm, t0 = snd.now + 0.3;
  let prev = 0;
  // sesler çalmadan hemen önce kurulur; hepsini baştan kurmak uzun şarkılarda telefonu kilitliyordu
  run = { t0, sPrev: prev, sHi: 0, spb, hi: 0, rec: !!opts.rec, notes: 0, done: false, onEnd: opts.onEnd || null, hold: null, light: opts.light || 0, gray: !!opts.gray, back: 0, retS: 0 };
  pumpSound(); clearInterval(sndT); sndT = setInterval(pumpSound, 120);
  if (opts.loop) setupLoop();
  $('hud').hidden = false; trailReset = true;
  const cap = opts.caption;
  if (cap) { $('capT').textContent = cap[0]; $('capS').textContent = cap[1] || ''; $('capS').hidden = !cap[1]; $('caption').hidden = false; } else $('caption').hidden = true;
}
let sndT = 0;
function pumpSound() {
  if (!run || !tl) return clearInterval(sndT);
  const lim = snd.now - run.t0 + (document.hidden ? 2.5 : 0.8);
  while (run.sHi < tl.hits.length && tl.hits[run.sHi].t <= lim) { const h = tl.hits[run.sHi++], p = S.plats[h.i]; if (p) run.sPrev = snd.hit(p, Math.max(snd.now, run.t0 + h.t), h.imp, run.sPrev, run.spb); }
}
function stop(quiet) {
  if (mode !== 'play') return; clearInterval(sndT);
  snd.cut(); mode = 'edit'; body.classList.remove('playing'); $('bPlayT').textContent = 'Başlat';
  $('hud').hidden = true; $('caption').hidden = true; holdRing.material.opacity = 0;
  resetLooks(); camTrans = 0.8; run = null;
  if (!quiet) refreshInsp();
}
function togglePlay() { if (mode === 'play') { if (rec) finishRec(); else stop(); } else play(); }
$('bPlay').onclick = () => togglePlay();
function fxHit(h) {
  const p = S.plats[h.i], m = p && meshes.get(p._id); if (!m) return;
  const ud = m.userData; ud.flash = 1; ud.lit = 1; run.notes++;
  const o = sampleAt(h.t, { x: 0, y: 0 });
  lightCol.copy(ud.col); ballLight.color.copy(ud.col); ballLight.intensity = 6;
  let nx = -Math.sin(p.a), ny = Math.cos(p.a); if (nx * (o.x - p.x) + ny * (o.y - p.y) < 0) { nx = -nx; ny = -ny; }
  burst(o.x - nx * E.RB, o.y - ny * E.RB, ud.col, p.t === 'cam' ? 10 : 16, 2.2 + h.imp * 0.12, nx, ny);
  shock(o.x - nx * E.RB, o.y - ny * E.RB, ud.col);
  if (p.t === 'cam') { ud.broken = true; m.visible = false; burst(p.x, p.y, new THREE.Color(0xdff8ff), 60, 3.2); }
  if (p.t === 'zaman') run.hold = { t0: h.t, t1: h.t + (E.HOLDS[p.p] ?? 1) * 60 / S.bpm, col: ud.col };
}
function finish() {
  if (!run || run.done) return; run.done = true;
  const cb = run.onEnd, notes = run.notes, wasRec = !!rec; dispatchEvent(new CustomEvent('il',{detail:{sarki:1,nota:notes,_enn:notes,_bit:1}}));
  setTimeout(() => {
    if (rec) finishRec();
    else stop();
    if (cb) cb();
    else if (!guest && !wasRec) toast(`${notes} nota çaldı. Videosunu indirmek için ● Video'ya dokun.`);
  }, 900);
}

/* ---------- döngü ---------- */
const clock = new THREE.Clock(); const bp = { x: 0, y: 0 }, bq = { x: 0, y: 0 };
let trailReset = true, lastBX = 0, lastBY = 0;
let darkOn = 0;
const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function loop() {
  const rdt = clock.getDelta(), dt = Math.min(0.05, rdt), T = clock.elapsedTime; govern(rdt);
  darkOn += ((mode === 'play' && run && run.light ? 1 : 0) - darkOn) * Math.min(1, dt * 4);
  if (dirty && mode === 'edit') recompute();
  let vx = 0, vy = 0;
  if (mode === 'play' && run && tl) {
    const lat = run.rec ? 0 : ((snd.ctx.outputLatency || 0) + (snd.ctx.baseLatency || 0));
    let t = snd.now - run.t0 - lat; // ses saati basamaklı ilerler; bilye akıcı saatle gider, sese yavaşça hizalanır
    if (run.sm === undefined || Math.abs(t - run.sm - rdt) > .12) run.sm = t; else run.sm += rdt + (t - run.sm - rdt) * Math.min(1, rdt * 3);
    t = run.sm;
    if (run.loopE && t >= run.loopE) { t = run.loopE; run.endNow = true; }
    run.tNow = t;
    if (run.ret) { const s = Math.max(0, Math.min(1, (t - run.ret.t0) / run.ret.D)); run.retS = s; run.back = smoothstep(0.2, 1, s); }
    posAt(Math.max(0, t), bp); posAt(Math.max(0, t + 0.02), bq); vx = (bq.x - bp.x) / 0.02; vy = (bq.y - bp.y) / 0.02;
    while (run.hi < tl.hits.length && tl.hits[run.hi].t <= t) fxHit(tl.hits[run.hi++]);
    const tt = Math.max(0, t); $('hudT').textContent = `${Math.floor(tt / 60)}:${String(Math.floor(tt % 60)).padStart(2, '0')}`; $('hudN').textContent = `${run.notes} nota`;
    if (!run.loopE && t > tl.dur + 0.4) finish();
    if (run.hold) {
      const hd = run.hold; if (t >= hd.t0 && t <= hd.t1) { holdRing.position.set(bp.x, bp.y, 0.05); holdRing.rotation.z = -T * 6; holdRing.material.color.copy(hd.col); const ph = ((t - hd.t0) / (30 / S.bpm)) % 1; holdRing.material.opacity = 0.5 + 0.5 * (1 - ph); holdRing.scale.setScalar(1 + 0.2 * (1 - ph)); } else if (t > hd.t1) { holdRing.material.opacity = 0; run.hold = null; }
    }
    // kamera
    let k = 1 - Math.exp(-dt * 3);
    if (run.snapCam) { k = 1; run.snapCam = false; }
    if (run.ret) k = Math.max(k, smoothstep(0.5, 1, run.retS));   // dönüşün sonunda kamera tam yerine otursun
    tmpL.set(bp.x, bp.y - 0.5, 0);
    look.lerp(tmpL, k);
    const tn = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), wantW = camMode === 'follow' ? 9.5 : 15;
    const cd = Math.max(camMode === 'follow' ? 12 : 20, wantW / (tn * camera.aspect));
    if (camMode === 'follow') tmpV.set(look.x + cd * 0.2, look.y + cd * 0.34, cd); else tmpV.set(look.x, look.y + cd * 0.08, cd);
    camP.lerp(tmpV, k);
    camera.position.copy(camP); camera.up.set(0, 1, 0); camera.lookAt(look);
    startRing.visible = false;
  } else {
    bp.x = S.start.x; bp.y = S.start.y;
    if (camTrans > 0) {
      camTrans -= dt; const k = 1 - Math.exp(-dt * 7);
      look.lerp(tmpL.set(camE.x, camE.y, 0), k); camP.lerp(tmpV.set(camE.x, camE.y, camE.d), k);
      if (camTrans <= 0) { look.set(camE.x, camE.y, 0); camP.set(camE.x, camE.y, camE.d); }
      camera.up.lerp(tmpV.set(0, 1, 0), k); camera.position.copy(camP); camera.lookAt(look);
    } else setEditCam(false);
    startRing.visible = true; startRing.position.set(S.start.x, S.start.y, 0.02); startRing.scale.setScalar(1 + 0.12 * Math.sin(T * 3));
    ballLight.color.set(0xffffff); ballLight.intensity = 2.5;
  }
  const bz = mode === 'play' ? bp.z || 0 : 0;
  ball.position.set(bp.x, bp.y, bz); ball.rotation.z -= dt * (vx * 2); ball.rotation.x += dt * vy;
  if (mode === 'play' && run && run.ret && run.retS > 0) {   // dönüşte bilyenin dönüşü, ışığı ve rengi başlangıca gelsin
    const w = smoothstep(0.55, 1, run.retS);
    ball.rotation.z = wrapA(ball.rotation.z) + wrapA(run.rot0.z - wrapA(ball.rotation.z)) * w;
    ball.rotation.x = wrapA(ball.rotation.x) + wrapA(run.rot0.x - wrapA(ball.rotation.x)) * w;
    lightCol.lerp(LOOPC, run.back); ballLight.color.copy(lightCol);
  }
  if (mode === 'play') { core.material.color.copy(lightCol).lerp(WHITE, 0.45); halo.material.color.copy(lightCol).lerp(WHITE, 0.3); } else { core.material.color.set(0x9fc4ff); halo.material.color.set(0x5f7fbf); }
  ballLookFrame(dt, T);
  ballLight.position.set(bp.x, bp.y, 1.0 + bz);
  if (mode === 'play') ballLight.intensity += (4 - ballLight.intensity) * Math.min(1, dt * 3);

  // iz
  if (mode === 'play') {
    const tt = Math.max(0, run.tNow ?? (snd.now - run.t0 - (run.rec ? 0 : ((snd.ctx.outputLatency || 0) + (snd.ctx.baseLatency || 0)))));
    for (let i = 0; i < TRAIL; i++) { posAt(Math.max(0, tt - i * 0.009), bq); trailPos[i * 3] = bq.x; trailPos[i * 3 + 1] = bq.y; trailPos[i * 3 + 2] = bq.z; }
    const tf = 1 - smoothstep(0.6, 1, run.retS || 0);
    for (let i = 0; i < TRAIL; i++) { const f = Math.pow(1 - i / TRAIL, 1.6) * 0.9 * tf; trailCol[i * 3] = lightCol.r * f; trailCol[i * 3 + 1] = lightCol.g * f; trailCol[i * 3 + 2] = lightCol.b * f; }
    trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.color.needsUpdate = true; trail.visible = true;
  } else trail.visible = false;

  // platform parlaklığı
  const editing = mode === 'edit', gray = !editing && !!(run && run.gray), back = (!editing && run && run.back) || 0;
  for (let pi = 0; pi < S.plats.length; pi++) {
    const p = S.plats[pi], m = meshes.get(p._id); if (!m) continue; const ud = m.userData;
    ud.flash *= Math.exp(-dt * 5);
    let base;
    if (editing) base = hitSet.has(pi) ? 0.75 : 0.2;
    const litF = ud.lit ? 1 - back : 0;   // döngü videosunun sonunda boyalar başlangıçtaki haline döner
    if (!editing) base = (gray ? 0.32 : 0.1) + (0.8 - (gray ? 0.32 : 0.1)) * litF;
    if (p.t === 'rampa') base *= 0.5;
    // renksiz başla, bilye dokununca boyan ve öyle kal
    const tgt = gray && !ud.lit ? 0 : 1; ud.cm += (tgt - ud.cm) * Math.min(1, dt * (tgt ? 9 : 40));
    if (gray && back) ud.cm = Math.min(ud.cm, litF);
    if (ud.broken && back) m.visible = true;
    const bf = ud.broken ? back : 1;
    ud.mat.emissive.copy(GREY).lerp(ud.col, ud.cm); ud.edges.material.color.copy(GREY).lerp(ud.col, ud.cm);
    let lf = 1;
    if (darkOn > 0.001) { const dd = Math.hypot(p.x - ball.position.x, p.y - ball.position.y) - p.L * 0.3, R = run && run.light || 4; lf = 1 - darkOn * (1 - (0.03 + 0.97 * smoothstep(R, R * 0.3, dd))); }
    if (litF && gray) lf = Math.max(lf, 0.55 * litF + lf * (1 - litF));
    ud.mat.emissiveIntensity = (base + ud.flash * .5) * lf;
    ud.edges.material.opacity = (editing ? 0.9 : 0.35 + 0.6 * litF) * lf * bf;
    if (ud.spr) ud.spr.material.opacity = lf;
    if (ud.img) { ud.img.material.color.setScalar((0.3 + 0.7 * ud.cm) * lf * (1 + ud.flash * 0.5)); ud.img.material.opacity = bf; }
    ud.mat.color.copy(GREY_BODY).lerp(ud.bodyCol, ud.cm).multiplyScalar(lf); ud.mat.envMapIntensity = lf; if (p.t === 'cam') ud.mat.opacity = ud.op * lf * bf;
    if (ud.spr) ud.spr.visible = editing || p.t === 'zaman' || p.t === 'ziplat';
    const sc = 1 + ud.flash * 0.08; m.scale.set(1, sc, sc);
    if (editing && ud.broken) { m.visible = true; ud.broken = false; }
  }
  // seçim
  if (sel && editing && S.plats.includes(sel)) {
    selBox.visible = true; selBox.position.set(sel.x, sel.y, 0); selBox.rotation.z = sel.a; selBox.scale.set(sel.L + 0.16, E.TH + 0.16, DEPTH + 0.16);
    const en = E.ends(sel), ks = Math.max(1, camE.d / 17);
    knobs.forEach((k, i) => { k.visible = true; k.position.set(en[i * 2], en[i * 2 + 1], 0.4); k.scale.setScalar(ks); });
  } else { selBox.visible = false; knobs.forEach(k => k.visible = false); }
  if (!tool || !editing) ghost.visible = false;
  if (!ghost.visible) zoneHover.visible = false;
  // görüş alanı ve sıra numaraları
  const showZone = editing && S.seq && (tool || (drag && drag.kind === 'move' && drag.k >= 1)) && !altDown;
  zone.visible = showZone; zone.material.opacity = 0.7 + 0.3 * Math.sin(T * 3.2);
  zoneHover.material.opacity = 0.6 + 0.4 * Math.sin(T * 8);
  let ni = 0;
  if (editing && S.seq) for (let i = 0; i < S.plats.length; i++) {
    const p = S.plats[i], sp = numSprite(ni++); sp.visible = true; sp.material.map = numTex(i + 1);
    sp.position.set(p.x + Math.sin(p.a) * 0.42, p.y - Math.cos(p.a) * 0.42, 0.3);
  }
  for (let i = ni; i < nums.length; i++) nums[i].visible = false;
  // yol
  const sp = editing && showPath;
  pathLine.visible = beatPts.visible = halfPts.visible = barPts.visible = sp;
  const ps = Math.max(1, camE.d / 17); beatPts.material.size = 0.2 * ps; halfPts.material.size = 0.11 * ps; barPts.material.size = 0.34 * ps;
  // efektler
  updSparks(dt);
  for (const r of rings) { if (r.userData.life <= 0) { r.visible = false; continue; } r.userData.life -= dt * 2.4; const l = Math.max(0, r.userData.life); r.scale.setScalar(0.15 + (1 - l) * 0.9); r.material.opacity = l * 0.5; }
  // grid
  const cx = editing ? camE.x : look.x, cy = editing ? camE.y : look.y;
  for (const g of [grid, grid2]) { g.position.x = Math.round(cx / 4) * 4; g.position.y = Math.round(cy / 4) * 4; g.material.uniforms.uCtr.value.set(cx, cy); }
  grid.material.uniforms.uR.value = editing ? Math.max(12, camE.d * 1.1) : 11;
  grid.material.uniforms.uA.value += ((editing ? 1 : 0.6) - grid.material.uniforms.uA.value) * Math.min(1, dt * 3);
  grid2.material.uniforms.uR.value = editing ? Math.max(20, camE.d * 1.5) : 22;

  // karanlık mod ve gökyüzü
  sky.position.copy(camera.position);
  if (mode === 'play' && run && run.loopE) { const L = run.loopE + run.pre, tv = Math.max(0, (run.tNow || 0) + run.pre); sky.material.uniforms.uT.value = run.skyT0 + L / (2 * Math.PI) * Math.sin(2 * Math.PI * tv / L); }
  else sky.material.uniforms.uT.value = T;
  sky.material.uniforms.uDim.value = 1 - darkOn * 0.45;
  amb.intensity = 0.7 - darkOn * 0.6; dir.intensity = 0.6 - darkOn * 0.55;
  ballLight.distance = 9 + (((run && run.light) || 4) * 1.4 - 9) * darkOn;
  for (const g of [grid, grid2]) { const u = g.material.uniforms; u.uLOn.value = darkOn; u.uLR.value = (run && run.light) || 4; u.uBall.value.set(ball.position.x, ball.position.y); }
  fitBg(); drawSky();
  composer.render();
  if (rec) recFrame();
  if (rec && rec.pending) { rec.pending = false; rec.mr.start(250); rec.a0 = snd.now; rec.t0 = performance.now(); if (run && run.ret) loopTiming(); }
  if (mode === 'play' && run && run.endNow) { if (rec) finishRec(true); else stop(); }
  requestAnimationFrame(loop);
}

/* ---------- boyut ---------- */
let rec = null;
function resize() {
  if (rec) return;
  const w = innerWidth, h = innerHeight;
  setSize(w, h, Math.min(DPR, Q().d));
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
function setSize(w, h, d) {
  const q = Q(), W = Math.round(w * d), H = Math.round(h * d);
  renderer.setPixelRatio(d); renderer.setSize(w, h, false); composer.setPixelRatio(d); composer.setSize(w, h);
  bloom.enabled = q.bloom > 0; if (q.bloom) bloom.setSize(Math.round(W * q.bloom), Math.round(H * q.bloom));
  if (q.sky < 1) skyRT.setSize(Math.max(2, Math.round(W * q.sky)), Math.max(2, Math.round(H * q.sky))); skyN = 0;
}
/* Akıcılık denetçisi: kare hızı düşerse kaliteyi bir kademe indirir; indirmek işe yaramazsa (ör. pil tasarrufunda 30 fps sınırı) geri alıp bırakır. */
function makeGov(level, apply, busy) {
  let n = 0, s = 0, prev = 0, lock = false, warm = 40;
  return dt => {
    if (lock || dt <= 0) return;
    if (busy() || dt > 0.3) { n = s = 0; return; }
    if (warm-- > 0) return;
    s += dt; n++; if (s < 1.4) return;
    const f = n / s; n = s = 0;
    if (prev) { if (f < prev * 1.06) { lock = true; apply(++level); return; } prev = 0; }
    if (f < 45 && level > 0) { prev = f; warm = 15; apply(--level); }
  };
}
const govern = makeGov(ql, l => { ql = l; resize(); applyBg(); }, () => !!rec || document.hidden);

/* ---------- video kaydı ---------- */
const RW = 720, RH = 1280;
function pickMime() {
  const c = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  for (const m of c) if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}
async function startRec(capMode) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return toast('Bu tarayıcı video kaydını desteklemiyor. Chrome ya da Safari\'nin güncel sürümüyle dene.');
  if (!S.plats.length) return toast('Önce birkaç platform yerleştir ya da Şarkılar\'dan birini kur.');
  closeModals(); snd.init(); if (mode === 'play') stop(true);
  try { await document.fonts.load('700 40px "Figtree"'); await document.fonts.load('700 40px "Chakra Petch"'); } catch (e) { }
  const mime = pickMime();
  const rc = document.createElement('canvas'); rc.width = RW; rc.height = RH; const rx = rc.getContext('2d');
  body.classList.add('rec');
  setSize(RW, RH, 1);
  camera.aspect = RW / RH; camera.updateProjectionMatrix();
  const stream = rc.captureStream(30);
  snd.rec.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  const mr = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 7e6, audioBitsPerSecond: 160000 } : undefined);
  const chunks = []; mr.ondataavailable = e => e.data.size && chunks.push(e.data);
  const name = songName();
  rec = { mr, rx, rc, chunks, capMode, mime: mr.mimeType || mime, t0: performance.now(), name, pending: vid.loop };
  if (!vid.loop) { mr.start(250); rec.a0 = snd.now; }   // döngüde kayıt, ilk kare çizildikten sonra başlar (siyah kare olmasın)
  $('recbar').hidden = false;
  rec.tick = setInterval(() => { const s = Math.floor((performance.now() - rec.t0) / 1000); $('recT').textContent = `Kaydediliyor ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 500);
  const go = () => play({ rec: true, caption: null, light: vid.dark ? vid.r : 0, gray: vid.gray, loop: vid.loop });
  if (vid.loop) go(); else setTimeout(go, 350);
}
function songName() { return S.ans || (E.SONGS.find(s => s.id === S.song) || {}).ad || ''; }
function recFrame() {
  const { rx, capMode } = rec;
  rx.drawImage(renderer.domElement, 0, 0, RW, RH);
  const box = (txt, y, size) => {
    rx.font = `700 ${size}px Figtree, system-ui, sans-serif`; const w = rx.measureText(txt).width;
    rx.fillStyle = 'rgba(0,0,0,.85)'; roundRect(rx, RW / 2 - w / 2 - 14, y - size * 0.82, w + 28, size * 1.24, 10); rx.fill();
    rx.fillStyle = '#fff'; rx.textAlign = 'center'; rx.textBaseline = 'alphabetic'; rx.fillText(txt, RW / 2, y + size * 0.16);
  };
  if (capMode === 'guess') { box('şarkıyı tahmin et', 350, 54); box(`zorluk: ${S.zor || 'ORTA'}`, 420, 40); }
  else if (capMode === 'name' && rec.name) box(rec.name, 350, 52);
  rx.save(); rx.textAlign = 'center'; rx.shadowColor = '#8B5CFF'; rx.shadowBlur = 18; rx.fillStyle = '#fff';
  rx.font = '700 34px "Chakra Petch", system-ui, sans-serif'; rx.fillText('SEKEN NOTA', RW / 2, RH - 92);
  rx.shadowBlur = 0; rx.fillStyle = 'rgba(200,230,255,.8)'; rx.font = '600 20px Figtree, system-ui, sans-serif'; rx.fillText('tassamet47.github.io/seken-nota', RW / 2, RH - 60);
  rx.restore();
}
function roundRect(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
function finishRec(now) {
  if (!rec) return; const r = rec; rec = null;
  clearInterval(r.tick); $('recbar').hidden = true;
  if (r.pending) { stop(true); body.classList.remove('rec'); resize(); return; }   // kayıt hiç başlamadan durduruldu
  if (now) { r.mr.onstop = recDone(r); r.mr.stop(); stop(true); return; }   // döngü: tam son karede kes
  stop(true);
  setTimeout(() => { r.mr.onstop = recDone(r); r.mr.stop(); }, 300);
}
function recDone(r) {
  return () => {
      body.classList.remove('rec'); resize();
      const type = (r.mime || 'video/webm').split(';')[0], ext = type.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(r.chunks, { type }), url = URL.createObjectURL(blob);
      const v = $('vOut'); v.src = url; v.play().catch(() => { });
      $('vDl').href = url; $('vDl').download = `seken-nota.${ext}`;
      $('vInfo').textContent = `${(blob.size / 1048576).toFixed(1)} MB · ${ext.toUpperCase()}` + (ext === 'webm' ? ' · Instagram MP4 istiyorsa Safari ya da güncel Chrome ile kaydet.' : '');
      dispatchEvent(new CustomEvent('il',{detail:{video:1}})); lastVideo = new File([blob], `seken-nota.${ext}`, { type });
      openModal('mVideo');
  };
}
let lastVideo = null;
$('bRecStop').onclick = () => finishRec();
$('vShare').onclick = () => {
  if (!lastVideo) return;
  HG1X.share({ heading: 'Videonu paylaş', title: 'Seken Nota', text: 'Bu şarkıyı tahmin edebilir misin? 🎵', url: location.origin + location.pathname, file: lastVideo });
};

/* ---------- şarkılar ---------- */
const seeds = {};
$('songList').innerHTML = E.SONGS.map(s => {
  const notes = E.parseSong(s.n).slice(0, 9);
  return `<button class="song" type="button" data-id="${s.id}"><span class="dots">${notes.map(n => `<i style="--c:${NOTE_HEX[n.m % 12]}"></i>`).join('')}</span><div><b>${s.ad}</b><small>${s.alt} · ${E.parseSong(s.n).length} nota</small></div><span class="z ${s.zor}">${s.zor}</span></button>`;
}).join('');
$('songList').addEventListener('click', e => {
  const b = e.target.closest('.song'); if (!b) return;
  const s = E.SONGS.find(x => x.id === b.dataset.id); closeModals(); buildSong(s, { autoplay: true });
});
async function buildSong(song, o = {}) {
  snd.init(); if (mode === 'play') stop(true);
  if (!o.silent) { pushHist(); $('busy').hidden = false; $('busyT').textContent = `${song.ad} diziliyor…`; $('busyBar').style.width = '0%'; }
  const notes = song.notes || E.parseSong(song.n);
  let best = null, bpm = o.bpm || song.bpm; const base = (seeds[song.id] = (seeds[song.id] || 0) + 1);
  if (S.seq) for (let at = 0; at < 8; at++) {
    const r = E.buildSeq(notes, { bpm, seed: base * 10 + at, up: !!song.up }), bad = E.seqTimeline(r.plats, bpm).bad.length;
    $('busyBar').style.width = Math.round((at + 1) / 8 * 100) + '%';
    if (!best || bad < best.bad) best = { ...r, bpm, bad };
    if (!bad) break;
    await new Promise(res => setTimeout(res, 0));
  }
  else for (let at = 0; at < 6; at++) {
    const r = await E.buildSong(notes, { bpm, seed: base * 10 + at, start: S.start, onProgress: (a, n) => { $('busyBar').style.width = Math.round(a / n * 100) + '%'; } });
    if (!best || r.placed > best.placed) best = { ...r, bpm };
    if (r.placed === r.total) break;
    if (at % 2 === 1) bpm = Math.round(bpm * 0.9);
  }
  S.plats = best.plats.map(tag); S.bpm = best.bpm; S.song = song.id; S.ans = song.ad; S.zor = song.zor;
  sel = null; pristine = true; changed(true); recompute(); updTransport();
  $('busy').hidden = true;
  frameStart(); if (o.silent) { look.set(camE.x, camE.y, 0); camP.set(camE.x, camE.y, camE.d); camTrans = 0; }
  if (best.placed < best.total) toast(`${best.total} notanın ${best.placed} tanesi sığdı`);
  else if (!o.silent) toast(`${best.total} platform dizildi${best.bpm !== song.bpm ? ` (tempo ${best.bpm})` : ''}`);
  if (o.autoplay) setTimeout(() => play(), 250);
}

/* ---------- üst ve alt düğmeler ---------- */
function updTransport() { $('tVal').textContent = S.bpm; $('bInstT').textContent = INSTS[S.inst]; $('bCamT').textContent = camMode === 'follow' ? 'Takip' : 'Geniş'; snd.inst = S.inst; }
let tempoT = 0;
function tempo(d) {
  if (mode !== 'edit') return;
  S.bpm = Math.max(40, Math.min(240, S.bpm + d)); updTransport();
  const song = E.SONGS.find(s => s.id === S.song) || (aiSong && aiSong.id === S.song ? aiSong : null);
  if (pristine && song) { clearTimeout(tempoT); tempoT = setTimeout(() => buildSong(song, { bpm: S.bpm }), 650); }
  else changed(true);
}
$('tMinus').onclick = () => tempo(-5); $('tPlus').onclick = () => tempo(5);
$('bInst').onclick = () => { S.inst = (S.inst + 1) % INSTS.length; updTransport(); save(); snd.init(); snd.voice(72, snd.now + 0.02, 1.5); snd.voice(76, snd.now + 0.14, 1.5); snd.voice(79, snd.now + 0.26, 1.5); };
$('bCam').onclick = () => { camMode = camMode === 'follow' ? 'wide' : 'follow'; updTransport(); };
$('bUndo').onclick = undo;
$('bSongs').onclick = () => openModal('mSongs');
$('bAi').onclick = () => { openModal('mAi'); aiPrompt(); };
$('bMenu').onclick = () => { $('mFree').checked = !S.seq; openModal('mMenu'); };
$('mFree').onchange = e => {
  if (mode !== 'edit') return;
  pushHist(); S.seq = !e.target.checked; pristine = false; sel = null; changed(); setHintText();
  toast(S.seq ? 'Sıralı mod: bilye platformlara koyduğun sırayla seker' : 'Serbest mod: bilye gerçek fizikle düşer, çarptığı her platform çalar');
};
function setHintText() {
  $('hintBody').innerHTML = S.seq
    ? '<p>Aşağıdan bir platform seç ve grid\'e koy. Bilye platformlara <em>koyduğun sırayla</em> seker.</p><p>Sonrakini koyarken <em>parlayan alan</em> bilyenin oraya ulaşabileceği yerleri gösterir. Bir platforma dokunup <em>sonraki notaya</em> süresini seçerek ritmi belirlersin.</p><p>Hazır bir şarkıyla başlamak istersen <em>Şarkılar</em>\'a dokun.</p>'
    : '<p>Serbest modda bilye gerçek fizikle düşer. Platformu nereye koyarsan oraya çarpar. Kesik çizgi bilyenin yolunu, üstündeki noktalar vuruşları gösterir.</p><p>Sıralı moda dönmek için menüden <em>Serbest mod</em>\'u kapat.</p>';
}
$('bVideo').onclick = () => { openShare(); setTimeout(() => $('vGo').scrollIntoView({ behavior: 'smooth', block: 'center' }), 200); };
$('bShare').onclick = () => openShare();
$('mPath').onchange = e => { showPath = e.target.checked; };
$('mSnap').onchange = e => { snapOn = e.target.checked; };
$('mFrame').onclick = () => { closeModals(); frameAll(); };
$('mHelp').onclick = () => { closeModals(); setHintText(); $('hint').hidden = false; };
$('bHintX').onclick = () => { $('hint').hidden = true; try { localStorage.setItem('bilye:hint', '1'); } catch (e) { } };
$('mClear').onclick = () => { closeModals(); if (!S.plats.length) return; pushHist(); S.plats = []; S.song = ''; S.ans = ''; sel = null; changed(); toast('Temizlendi. Geri al ile dönebilirsin.'); };

function openModal(id) { closeModals(); $(id).hidden = false; }
function closeModals() { document.querySelectorAll('.modal').forEach(m => m.hidden = true); }
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) { m.hidden = true; if (m.id === 'mVideo') $('vOut').pause(); } }));

/* paylaş */
let shZor = 'ORTA', vCap = 'guess';
function openShare() {
  $('shAns').value = songName(); shZor = S.zor || 'ORTA';
  for (const b of $('shZor').children) b.classList.toggle('on', b.dataset.z === shZor);
  openModal('mShare');
}
$('shGuess').onchange = e => { $('shGuessBox').style.display = e.target.checked ? '' : 'none'; };
$('shZor').onclick = e => { const b = e.target.closest('button'); if (!b) return; shZor = b.dataset.z; S.zor = shZor; for (const x of $('shZor').children) x.classList.toggle('on', x === b); save(); };
$('vCap').onclick = e => { const b = e.target.closest('button'); if (!b) return; vCap = b.dataset.c; for (const x of $('vCap').children) x.classList.toggle('on', x === b); };
async function shareLink() {
  if (!S.plats.length) { toast('Paylaşmadan önce birkaç platform yerleştir'); return null; }
  const guessOn = $('shGuess').checked, ans = $('shAns').value.trim();
  if (guessOn && ans) S.ans = ans;
  const code = await E.encode({ ...S, ans: guessOn ? ans : '', zor: guessOn ? shZor : '' });
  return location.origin + location.pathname + '#p=' + code;
}
$('shGo').onclick = async () => {
  const url = await shareLink(); if (!url) return;
  const text = $('shGuess').checked ? 'Bilye bu şarkıyı çalıyor. Tahmin edebilir misin? 🎵' : 'Seken Nota\'da kurduğum parkuru dinle 🎵';
  HG1X.share({ heading: 'Parkurunu paylaş', title: 'Seken Nota', text, url });
};
$('shCopy').onclick = async () => { const url = await shareLink(); if (url) copy(url); };
$('shWa').onclick = async e => { e.preventDefault(); const url = await shareLink(); if (!url) return; window.open('https://wa.me/?text=' + encodeURIComponent('Bilye bu şarkıyı çalıyor. Tahmin edebilir misin? 🎵 ' + url), '_blank'); };
function copy(t) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Bağlantı kopyalandı'), () => { prompt('Bağlantıyı kopyala:', t); }); }
const vid = (() => { try { return { dark: true, r: 4.5, gray: true, loop: true, ...JSON.parse(localStorage.getItem('bilye:vid') || '{}') }; } catch (e) { return { dark: true, r: 4.5, gray: true, loop: true }; } })();
const saveVid = () => { try { localStorage.setItem('bilye:vid', JSON.stringify(vid)); } catch (e) { } };
function vidUI() { $('vLoop').checked = vid.loop; $('vGray').checked = vid.gray; $('vDark').checked = vid.dark; $('vRad').value = vid.r; $('vRadV').textContent = vid.r; $('vDarkBox').style.opacity = vid.dark ? 1 : 0.35; $('vRad').disabled = !vid.dark; }
$('vGray').onchange = e => { vid.gray = e.target.checked; saveVid(); };
$('vLoop').onchange = e => { vid.loop = e.target.checked; saveVid(); };
$('vDark').onchange = e => { vid.dark = e.target.checked; saveVid(); vidUI(); };
$('vRad').oninput = e => { vid.r = +e.target.value; saveVid(); vidUI(); if (mode === 'play' && run && run.light) run.light = vid.r; };
$('vPrev').onclick = () => { if (!S.plats.length) return toast('Önce birkaç platform yerleştir'); closeModals(); play({ light: vid.dark ? vid.r : 0, gray: vid.gray, loop: vid.loop }); };
vidUI();
$('vGo').onclick = () => startRec(vCap);

/* ---------- tahmin modu ---------- */
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; }
function guessFlow() {
  const hasAns = !!S.ans;
  $('gTitle').textContent = hasAns ? 'Biri sana bir bilye şarkısı gönderdi' : 'Biri sana bir bilye parkuru gönderdi';
  $('gSub').textContent = hasAns ? 'Bilye platformlara çarptıkça bir şarkı çalacak. Bakalım hangisi olduğunu bulabilecek misin?' : 'Bilyeyi bırak, platformlar sırayla çalsın.';
  $('gZor').hidden = !hasAns; $('gZor').textContent = `zorluk: ${S.zor || 'ORTA'}`;
  $('gOpts').hidden = true; $('gActs').innerHTML = '<button class="btn primary wide" id="gPlay" type="button">▶ Dinle</button>';
  $('gPlay').onclick = () => { closeModals(); frameStart(); camTrans = 0; play({ caption: hasAns ? ['şarkıyı tahmin et', `zorluk: ${S.zor || 'ORTA'}`] : null, onEnd: () => setTimeout(hasAns ? askGuess : afterGuest, 300) }); };
  openModal('mGuess');
}
function askGuess() {
  const others = shuffle(E.SONGS.map(s => s.ad).filter(n => n.toLocaleLowerCase('tr') !== S.ans.toLocaleLowerCase('tr'))).slice(0, 3);
  const opts = shuffle([S.ans, ...others]);
  $('gTitle').textContent = 'Hangi şarkıydı?'; $('gSub').textContent = 'Bir tahminde bulun.'; $('gZor').hidden = true;
  $('gOpts').hidden = false; $('gOpts').innerHTML = opts.map(o => `<button type="button">${esc(o)}</button>`).join('');
  $('gActs').innerHTML = '';
  $('gOpts').onclick = e => {
    const b = e.target.closest('button'); if (!b || $('gOpts').dataset.done) return; $('gOpts').dataset.done = '1';
    const ok = b.textContent === S.ans;
    for (const x of $('gOpts').children) { if (x.textContent === S.ans) x.classList.add('ok'); else if (x === b) x.classList.add('no'); }
    $('gTitle').textContent = ok ? 'Bildin! 🎉' : `Olmadı, doğru cevap: ${S.ans}`;
    $('gSub').textContent = ok ? 'Kulağın sağlam. Şimdi sen birine kur.' : 'Bir daha dinlersen tanırsın. Ya da sen birine kur.';
    if (ok) for (let i = 0; i < 6; i++) setTimeout(() => burst(ball.position.x + (Math.random() - 0.5) * 3, ball.position.y + 1, new THREE.Color(NOTE_HEX[i * 2]), 30, 4), i * 90);
    guestActs();
  };
  delete $('gOpts').dataset.done;
  openModal('mGuess');
}
function afterGuest() { $('gTitle').textContent = 'Nasıldı?'; $('gSub').textContent = 'Sen de bir parkur kurup birine gönderebilirsin.'; $('gZor').hidden = true; $('gOpts').hidden = true; guestActs(); openModal('mGuess'); }
function guestActs() {
  $('gActs').innerHTML = '<button class="btn" id="gAgain" type="button">↻ Tekrar dinle</button><button class="btn primary" id="gMine" type="button">Kendi parkurunu kur</button>';
  $('gAgain').onclick = () => { closeModals(); frameStart(); camTrans = 0; play({ caption: S.ans ? ['şarkıyı tahmin et', `zorluk: ${S.zor || 'ORTA'}`] : null, onEnd: () => setTimeout(afterGuest, 300) }); };
  $('gMine').onclick = () => {
    closeModals(); guest = false; history.replaceState(null, '', location.pathname);
    const saved = localStorage.getItem('bilye:cur');
    if (saved) { restore(saved); hist.length = 0; } else { S.ans = ''; save(); }
    frameStart(); if (!localStorage.getItem('bilye:hint')) $('hint').hidden = false;
  };
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- yapay zekayla şarkı ----------
   Bağlantı: ?ad=Şarkı&bpm=120&ses=marimba&n=E4,E4,F4,G4:2,R,C4  (ya da aynısı # ile)
   Ayrıntılı tarif: yapayzeka.md. Yapay zeka koordinat hesaplamaz, platformları site dizer. */
const SITE = 'https://tassamet47.github.io/seken-nota/';
let aiSong = null;
function readAiLink() {
  // "?n=E5,D#5" yazılırsa tarayıcı # sonrasını hash'e atar; ikisini birleştirince notalar geri gelir
  let raw = location.search.slice(1) + (location.hash.startsWith('#p=') ? '' : location.hash);
  raw = raw.replace(/^#/, '').replace(/&amp;/gi, '&');  // HTML'den kopyalanan &amp; da olur
  const q = {};
  for (const part of raw.split('&')) {
    const i = part.indexOf('='); if (i < 1) continue;
    let v = part.slice(i + 1).replace(/\+/g, ' ');
    try { v = decodeURIComponent(v); } catch (e) { try { v = decodeURIComponent(v.replace(/%(?![0-9a-f]{2})/gi, '%25')); } catch (e2) { } }
    q[part.slice(0, i).toLowerCase().replace(/^amp;/, '')] = v;
  }
  const n = q.n || q.notalar || q.nota || q.notes || q.melodi;
  if (!n) return null;
  const notes = E.parseLoose(n, 400);
  if (notes.length < 2) return null;
  let bpm = Math.max(40, Math.min(240, Math.round(parseFloat(q.bpm || q.tempo) || 120)));
  // Bilye 0.22 sn'den kısa sekişlerde platformların içinden geçer: notaların çoğu çok hızlıysa tempoyu düşür (en fazla %40)
  const gaps = notes.slice(1).map((x, i) => x.b - notes[i].b).sort((a, c) => a - c);
  const g10 = gaps[Math.floor(gaps.length * 0.1)] || 1, want = bpm;
  if (g10 * 60 / bpm < 0.22) bpm = Math.max(40, Math.round(Math.max(g10 * 60 / 0.22, want * 0.6)));
  // 2.2 sn'den uzun boşluklar (uzun esler) bilyeyi uçurur: kısalt
  const maxB = 2.2 * bpm / 60; let cut = 0;
  for (let i = 1; i < notes.length; i++) { const gap = notes[i].b - cut - notes[i - 1].b; if (gap > maxB) cut += gap - maxB; notes[i].b -= cut; }
  const si = String(q.ses || q.inst || q.enstruman || '').toLowerCase();
  const inst = /marimba/.test(si) ? 1 : /8|bit|retro|chip/.test(si) ? 2 : /kristal|crystal/.test(si) ? 0 : -1;
  const up = /yukar|up|cik|çık|yuksel|yüksel/.test(String(q.yon || q.yön || q.dir || '').toLowerCase());
  return { id: 'ai', up, ad: String(q.ad || q.name || q.title || q.sarki || '').trim().slice(0, 40), alt: '', zor: 'ORTA', bpm, want, notes, inst };
}
async function openAiSong(song) {
  aiSong = song; guest = true; S.seq = true; S.start = { x: 0, y: 0 };
  if (song.inst >= 0) S.inst = song.inst;
  $('busy').hidden = false; $('busyT').textContent = `${song.ad || 'Melodi'} diziliyor…`; $('busyBar').style.width = '0%';
  await buildSong(song, { silent: true }); hist.length = 0;
  setTimeout(aiFlow, document.getElementById('hgi') ? 2600 : 200);
}
function aiFlow() {
  const nm = aiSong.ad;
  $('gTitle').textContent = nm ? `Yapay zeka senin için kurdu: ${nm}` : 'Yapay zeka senin için bir melodi kurdu';
  $('gSub').textContent = `${aiSong.notes.length} nota, ${S.bpm} BPM${aiSong.want !== S.bpm ? ` (notalar çok hızlıydı, bilye rahat seksin diye ${aiSong.want}'den düşürüldü)` : ''}. Bilyeyi bırak, platformlar sırayla çalsın.`;
  $('gZor').hidden = true; $('gOpts').hidden = true;
  $('gActs').innerHTML = '<button class="btn primary wide" id="gPlay" type="button">▶ Dinle</button>';
  $('gPlay').onclick = aiListen;
  openModal('mGuess');
}
function aiListen() { closeModals(); frameStart(); camTrans = 0; play({ onEnd: () => setTimeout(aiAfter, 300) }); }
function aiKeep() { guest = false; history.replaceState(null, '', location.pathname); save(); }
function aiAfter() {
  $('gTitle').textContent = 'Nasıldı?';
  $('gSub').textContent = 'Videosunu indirebilir, arkadaşına "şarkıyı tahmin et" diye gönderebilir ya da platformları kendin düzeltebilirsin.';
  $('gZor').hidden = true; $('gOpts').hidden = true;
  $('gActs').innerHTML = '<button class="btn" id="gAgain" type="button">↻ Tekrar</button><button class="btn" id="gEdit" type="button">✎ Düzenle</button><button class="btn primary" id="gSh" type="button">Video / Paylaş</button>';
  $('gAgain').onclick = aiListen;
  $('gEdit').onclick = () => { closeModals(); aiKeep(); toast('Bir platforma dokunup notasını değiştirebilirsin'); };
  $('gSh').onclick = () => { aiKeep(); openShare(); };
  openModal('mGuess');
}
function aiText(song) {
  const s = song || 'ŞARKI ADI';
  return `"${s}" şarkısının en sevilen kısmının melodisini Seken Nota sitesinde çalacak bir bağlantı hazırla. Seken Nota ücretsiz, reklamsız, kişisel kullanım için bir müzik oyuncağı: sadece birkaç ölçülük tek sesli melodiyi tek tek notalarla çalar, söz ya da ses kaydı kullanmaz. Söz yazma, sadece kısa melodiyi ver.\n\n` +
    `Önce şarkıyı iyice araştır: internette şarkının piyano notalarını bul ("piano notes", "piano letter notes", "piyano notaları"), birkaç kaynağı karşılaştır ve piyanonun sağ el melodisini kullan. Şarkının en sevilen, herkesin tanıdığı kısmını seç (genelde nakarat ya da meşhur giriş), sadece ilk kıtayı değil. Ritmi de notalardan kontrol et.\n\n` +
    `Biçim: ${SITE}?n=NOTALAR&bpm=TEMPO&ad=ŞARKI_ADI\n` +
    `- NOTALAR virgülle ayrılır, boşluk yok. Her nota: harf + oktav (C4, A4, E5).\n` +
    `- Diyez için s yaz (Fs4 = Fa diyez 4), bemol için b (Bb4). # kullanma.\n` +
    `- Süre vuruş cinsinden, iki noktadan sonra: G4:2 = 2 vuruş, E4:0.5 = yarım vuruş. Yazılmazsa 1 vuruş.\n` +
    `- Es (sessizlik) için R yaz: R:1, R:0.5.\n` +
    `- Platform türleri (notanın önüne nokta ile): akor.C4 (majör akor), akor.Am3 (minör akor), oktav.E5 (parlak), yanki.G4 (yankı), kayma.C5 (kayarak geçiş), ziplat.D5 (boing), zaman.C5:3 (uzun notada bilye bekler), cam.E6 (cam sesi), davul.bas / davul.trampet / davul.zil / davul.alkis (davul, kendi vuruşunu alır), rampa (sessiz sekme). Çoğunlukla düz nota kullan, türleri süs gibi kullan: nakarat başına akor, uzun notaya zaman, en yüksek notaya oktav, sona yankı ya da akor, aralara davul.\n` +
    `- Tek ses (piyanonun sağ eli), 8-16 ölçü, en fazla 150 nota. Ritmi doğru yaz, tanınabilirlik süreden gelir.\n` +
    `- ad içindeki boşlukları %20 yap. bpm 40-240 arası.\n` +
    `Örnek: ${SITE}?n=E4,E4,F4,G4,G4,F4,E4,D4,C4,C4,D4,E4,E4:1.5,D4:0.5,D4:2&bpm=120&ad=Ne%C5%9Feye%20%C3%96vg%C3%BC\n\n` +
    `Sonunda bağlantıyı kod bloğuna koymadan, tek bir tıklanabilir bağlantı olarak ver. Ayrıntılı tarif: ${SITE}yapayzeka.md`;
}
function aiPrompt() {
  const t = aiText($('aiSong').value.trim()), q = encodeURIComponent(t);
  $('aiGpt').href = 'https://chatgpt.com/?hints=search&q=' + q;
  $('aiClaude').href = 'https://claude.ai/new?q=' + q;
  $('aiGrok').href = 'https://grok.com/?q=' + q;
}
$('aiSong').oninput = aiPrompt;
for (const id of ['aiGpt', 'aiClaude', 'aiGrok']) $(id).addEventListener('click', e => { if (!$('aiSong').value.trim()) { e.preventDefault(); $('aiSong').focus(); toast('Önce şarkının adını yaz'); } });
$('aiGemini').onclick = () => {
  if (!$('aiSong').value.trim()) { $('aiSong').focus(); return toast('Önce şarkının adını yaz'); }
  const t = aiText($('aiSong').value.trim()), go = () => window.open('https://gemini.google.com/app', '_blank', 'noopener');
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { toast('İstem kopyalandı, Gemini\'ye yapıştır'); go(); }, () => { prompt('İstemi kopyala, sonra Gemini\'ye yapıştır:', t); go(); });
};
$('aiCopy').onclick = () => { const t = aiText($('aiSong').value.trim()); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('İstem kopyalandı. İstediğin yapay zekaya yapıştır.'), () => prompt('İstemi kopyala:', t)); };

/* ---------- toast ---------- */
let toastT = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }

/* ---------- açılış ---------- */
async function boot() {
  resize(); buildPalette(); updTransport();
  const h = location.hash;
  const ai = !h.startsWith('#p=') && readAiLink();
  if (ai) { await openAiSong(ai); return; }
  if (h.startsWith('#p=')) {
    try {
      const st = await E.decode(h.slice(3)); guest = true;
      S.plats = st.plats.map(tag); S.start = st.start; S.bpm = st.bpm; S.inst = st.inst; S.ans = st.ans; S.zor = st.zor || 'ORTA'; S.song = st.song; S.seq = st.seq;
      changed(true); recompute(); updTransport(); frameStart(); look.set(camE.x, camE.y, 0); camP.set(camE.x, camE.y, camE.d); camTrans = 0;
      setTimeout(guessFlow, document.getElementById('hgi') ? 2600 : 200);
      return;
    } catch (e) { toast('Bağlantı açılamadı, kendi parkurun yüklendi'); }
  }
  setHintText();
  const saved = localStorage.getItem('bilye:cur');
  let old = null; try { old = saved && JSON.parse(saved); } catch (e) { }
  if (old && !old.md && old.pr && old.g && E.SONGS.find(s => s.id === old.g)) { S.seq = true; await buildSong(E.SONGS.find(s => s.id === old.g), { silent: true }); hist.length = 0; }
  else if (old && !old.md && old.pr) { S.seq = true; await buildSong(E.DEMO, { silent: true }); hist.length = 0; }
  else if (saved) {
    try { restore(saved); if (old && !old.md && !S.seq) setTimeout(() => toast('Yeni: Sıralı mod! Menüden Serbest mod\'u kapatınca bilye platformlara sırayla seker.'), 3200); pristine = !!JSON.parse(saved).pr; recompute(); frameStart(); look.set(camE.x, camE.y, 0); camP.set(camE.x, camE.y, camE.d); camTrans = 0; }
    catch (e) { S.seq = true; await buildSong(E.DEMO, { silent: true }); }
  } else {
    await buildSong(E.DEMO, { silent: true }); hist.length = 0;
  }
  if (!localStorage.getItem('bilye:hint')) setTimeout(() => { setHintText(); $('hint').hidden = false; }, document.getElementById('hgi') ? 2900 : 300);
}
/* ---------- GÖRÜNÜM: bilye, arka plan, nota şekli ve renkleri (her şey bu cihazda) ---------- */
const lkGlass = ball.children[0];
const fireTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#fff3a0'); g.addColorStop(0.35, '#ffb52a'); g.addColorStop(0.7, '#ff5a12'); g.addColorStop(1, '#c4160a');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(255,${200 + Math.random() * 55 | 0},120,${Math.random() * 0.35})`; x.beginPath(); x.arc(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 9, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t; })();
const lkFire = new THREE.Mesh(new THREE.SphereGeometry(E.RB, 40, 28), new THREE.MeshBasicMaterial({ map: fireTex, color: 0xffffff }));
const lkDisco = new THREE.Mesh(new THREE.IcosahedronGeometry(E.RB, 2), new THREE.MeshStandardMaterial({ color: 0xdfe4ff, metalness: 1, roughness: 0.18, flatShading: true, emissive: 0x2a2f55, emissiveIntensity: 0.6, envMapIntensity: 3 }));
const lkSpr = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
lkSpr.scale.set(E.RB * 2.3, E.RB * 2.3, 1);
for (const m of [lkFire, lkDisco, lkSpr]) { m.visible = false; ball.add(m); }
const lkImgCache = {};
function lkImg(src) { return lkImgCache[src] || (lkImgCache[src] = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; })); }

function applyBallLook() {
  const k = LOOK.ball === 'img' && !LOOK.ballImg ? 'cam' : LOOK.ball;
  lkGlass.visible = core.visible = k === 'cam';
  lkFire.visible = k === 'ates'; lkDisco.visible = k === 'disko'; lkSpr.visible = k === 'img';
  if (k === 'img') lkImg(LOOK.ballImg).then(i => { const t = new THREE.Texture(i); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; if (lkSpr.material.map) lkSpr.material.map.dispose(); lkSpr.material.map = t; lkSpr.material.needsUpdate = true; }).catch(() => { });
}
function ballLookFrame(dt, T) {
  if (lkFire.visible) { fireTex.offset.x = (fireTex.offset.x + dt * 0.35) % 1; lkFire.scale.setScalar(1 + 0.05 * Math.sin(T * 17)); halo.material.color.set(0xff8a2a); halo.scale.set(1.25, 1.25, 1); }
  else if (lkSpr.visible) { lkSpr.material.rotation = ball.rotation.z; halo.scale.set(0.75, 0.75, 1); }
  else halo.scale.set(0.9, 0.9, 1);
  if (lkDisco.visible) lkDisco.rotation.y += dt * 1.5;
}

/* arka plan */
const LK_BG_COL = { anomali: 0x06050d, gunbatimi: 0x1a0826, okyanus: 0x021522, sade: 0x050507, img: 0x050507 };
function paintBg(kind) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1820; const x = c.getContext('2d'), W = c.width, H = c.height;
  if (kind === 'gunbatimi') {
    let g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#12052a'); g.addColorStop(0.45, '#4a0f5c'); g.addColorStop(0.62, '#b0235e'); g.addColorStop(0.64, '#1a0826'); g.addColorStop(1, '#0a0414');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 140; i++) { x.fillStyle = `rgba(255,255,255,${Math.random() * 0.6})`; x.fillRect(Math.random() * W, Math.random() * H * 0.5, 2, 2); }
    const cy = H * 0.6, r = 300; x.save(); x.beginPath(); x.rect(0, 0, W, cy + 4); x.clip();
    g = x.createLinearGradient(0, cy - r, 0, cy); g.addColorStop(0, '#ffe76a'); g.addColorStop(1, '#ff3d7f'); x.fillStyle = g; x.beginPath(); x.arc(W / 2, cy, r, 0, 7); x.fill();
    x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 7; i++) x.fillRect(0, cy - 30 - i * 34, W, 5 + i * 1.6); x.restore();
    x.strokeStyle = 'rgba(255,61,203,.55)'; x.lineWidth = 2;
    for (let i = 1; i < 16; i++) { const y = cy + Math.pow(i / 16, 2) * (H - cy); x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
    for (let i = -12; i <= 12; i++) { x.beginPath(); x.moveTo(W / 2 + i * 14, cy); x.lineTo(W / 2 + i * 150, H); x.stroke(); }
  } else if (kind === 'okyanus') {
    let g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#06465a'); g.addColorStop(0.35, '#032a40'); g.addColorStop(1, '#01070f');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) { const sx = W * (0.1 + Math.random() * 0.8), w = 30 + Math.random() * 90; g = x.createLinearGradient(0, 0, 0, H * 0.85); g.addColorStop(0, 'rgba(150,240,255,.09)'); g.addColorStop(1, 'rgba(150,240,255,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(sx, 0); x.lineTo(sx + w, 0); x.lineTo(sx + w * 3 + 200, H * 0.85); x.lineTo(sx - 120, H * 0.85); x.fill(); }
    for (let i = 0; i < 90; i++) { const r = 2 + Math.random() * 10; x.strokeStyle = `rgba(190,245,255,${0.1 + Math.random() * 0.35})`; x.lineWidth = 1.5; x.beginPath(); x.arc(Math.random() * W, Math.random() * H, r, 0, 7); x.stroke(); }
  } else { x.fillStyle = '#050507'; x.fillRect(0, 0, W, H); }
  return c;
}
let lkBgTex = null, lkBgTok = 0;
function setBgTex(src) {
  if (lkBgTex) lkBgTex.dispose();
  lkBgTex = new THREE.CanvasTexture(src); lkBgTex.colorSpace = THREE.SRGBColorSpace; scene.background = lkBgTex;
}
async function applyBg() {
  const tok = ++lkBgTok, k = LOOK.bg === 'img' && !LOOK.bgImg ? 'anomali' : LOOK.bg;
  sky.visible = k === 'anomali';
  scene.fog.color.setHex(LK_BG_COL[k]);
  stars.visible = k === 'anomali' && Q().sky < 1;
  if (k === 'anomali') { if (lkBgTex) { lkBgTex.dispose(); lkBgTex = null; }
    const low = Q().sky < 1; (low ? skyScene : scene).add(sky); sky.material.uniforms.uStar.value = low ? 0 : 1; skyN = 0; scene.backgroundIntensity = 1;
    scene.background = low ? skyRT.texture : new THREE.Color(0x06050d); return; }
  if (k !== 'img') return setBgTex(paintBg(k));
  try {
    const i = await lkImg(LOOK.bgImg); if (tok !== lkBgTok) return;
    const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const x = c.getContext('2d');
    x.drawImage(i, 0, 0); x.fillStyle = `rgba(0,0,0,${LOOK.dim / 100})`; x.fillRect(0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data; let r = 0, g = 0, b = 0, n = 0; for (let j = 0; j < d.length; j += 4 * 97) { r += d[j]; g += d[j + 1]; b += d[j + 2]; n++; }
    scene.fog.color.setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
    setBgTex(c);
  } catch (e) { }
}
const lkSize = new THREE.Vector2();
function fitBg() {
  const t = scene.background; if (!t || !t.isTexture || !t.image || t === skyRT.texture) return;
  renderer.getSize(lkSize); const ca = lkSize.x / lkSize.y, ia = t.image.width / t.image.height;
  if (ca > ia) { t.repeat.set(1, ia / ca); t.offset.set(0, (1 - ia / ca) / 2); } else { t.repeat.set(ca / ia, 1); t.offset.set((1 - ca / ia) / 2, 0); }
  scene.backgroundIntensity = 1 - darkOn * 0.6;
}

let lkNoteSrc = '';
function applyNoteImg() {
  if (!LOOK.noteImg) { if (LK_NOTE_TEX) { LK_NOTE_TEX.dispose(); LK_NOTE_TEX = null; LK_NOTE_V++; } lkNoteSrc = ''; return; }
  if (lkNoteSrc === LOOK.noteImg) return; lkNoteSrc = LOOK.noteImg;
  lkImg(LOOK.noteImg).then(i => { if (lkNoteSrc !== LOOK.noteImg) return; if (LK_NOTE_TEX) LK_NOTE_TEX.dispose();
    LK_NOTE_TEX = new THREE.Texture(i); LK_NOTE_TEX.colorSpace = THREE.SRGBColorSpace; LK_NOTE_TEX.needsUpdate = true; LK_NOTE_V++; syncMeshes(); }).catch(() => { });
}
function applyLook() {
  applyBallLook(); applyBg(); applyNoteImg();
  grid.visible = grid2.visible = LOOK.grid;
  syncMeshes();
}
function saveLook() {
  const { ballImg, bgImg, noteImg, ...rest } = LOOK;
  try { localStorage.setItem('bilye:look', JSON.stringify(rest)); } catch (e) { }
  for (const [k, v] of [['bilye:lookBall', ballImg], ['bilye:lookBg', bgImg], ['bilye:lookNote', noteImg]]) {
    try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { toast('Görsel bu cihazın hafızasına sığmadı; sayfa açık kaldıkça kullanılacak.'); }
  }
}

/* dosyadan görsel: hiçbir yere yüklenmez, tarayıcıda küçültülür */
function fileImg(file) { return new Promise((ok, no) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1000); }; i.onerror = () => { no(); URL.revokeObjectURL(u); }; i.src = u; }); }
async function ballFromFile(file) {
  const i = await fileImg(file), S2 = 256, c = document.createElement('canvas'); c.width = c.height = S2; const x = c.getContext('2d');
  const s = Math.min(i.naturalWidth, i.naturalHeight);
  x.beginPath(); x.arc(S2 / 2, S2 / 2, S2 / 2 - 2, 0, 7); x.clip();
  x.drawImage(i, (i.naturalWidth - s) / 2, (i.naturalHeight - s) / 2, s, s, 0, 0, S2, S2);
  let g = x.createRadialGradient(S2 * 0.36, S2 * 0.3, 4, S2 / 2, S2 / 2, S2 / 2); g.addColorStop(0, 'rgba(255,255,255,.45)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); g.addColorStop(0.85, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.45)');
  x.fillStyle = g; x.fillRect(0, 0, S2, S2);
  return c.toDataURL('image/png');
}
async function noteFromFile(file) {   // saydamlık korunur; en uzun kenar 512 px
  const i = await fileImg(file), k = Math.min(1, 512 / Math.max(i.naturalWidth, i.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
  c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
  const w = c.toDataURL('image/webp', 0.88); return w.startsWith('data:image/webp') ? w : c.toDataURL('image/png');
}
async function bgFromFile(file) {
  const i = await fileImg(file), m = 1440, k = Math.min(1, m / Math.max(i.naturalWidth, i.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
  c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

/* panel */
const IMGK = { ball: 'ballImg', bg: 'bgImg', shape: 'noteImg' };
function lookUI() {
  for (const [id, key] of [['lkBall', 'ball'], ['lkBg', 'bg'], ['lkShape', 'shape'], ['lkPal', 'pal']])
    $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === LOOK[key] && (b.dataset.v !== 'img' || !!LOOK[IMGK[key]])));
  const bi = $('lkBall').querySelector('[data-v=img] i'), gi = $('lkBg').querySelector('[data-v=img] i');
  bi.style.backgroundImage = LOOK.ballImg ? `url(${LOOK.ballImg})` : ''; bi.classList.toggle('has', !!LOOK.ballImg);
  gi.style.backgroundImage = LOOK.bgImg ? `url(${LOOK.bgImg})` : ''; gi.classList.toggle('has', !!LOOK.bgImg);
  const ni = $('lkShape').querySelector('[data-v=img] i'); ni.style.backgroundImage = LOOK.noteImg ? `url(${LOOK.noteImg})` : ''; ni.classList.toggle('has', !!LOOK.noteImg);
  $('lkDimBox').hidden = !(LOOK.bg === 'img' && LOOK.bgImg);
  $('lkNoteTip').hidden = !(LOOK.shape === 'img' && LOOK.noteImg);
  $('lkDim').value = LOOK.dim; $('lkDimV').textContent = LOOK.dim; $('lkGrid').checked = LOOK.grid;
}
function lookSet(patch) { Object.assign(LOOK, patch); saveLook(); applyLook(); lookUI(); }
const lkPick = (id, key, fileId) => $(id).addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.v === 'img') { const img = LOOK[IMGK[key]]; if (!img || LOOK[key] === 'img') return $(fileId).click(); }
  lookSet({ [key]: b.dataset.v });
});
lkPick('lkBall', 'ball', 'lkBallFile'); lkPick('lkBg', 'bg', 'lkBgFile'); lkPick('lkShape', 'shape', 'lkNoteFile'); lkPick('lkPal', 'pal');
$('lkBallFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { lookSet({ ball: 'img', ballImg: await ballFromFile(f) }); toast('Bilyen hazır!'); } catch (er) { toast('Bu görsel açılamadı. JPG ya da PNG dene.'); } };
$('lkBgFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { lookSet({ bg: 'img', bgImg: await bgFromFile(f) }); toast('Arka planın hazır!'); } catch (er) { toast('Bu görsel açılamadı. JPG ya da PNG dene.'); } };
$('lkNoteFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { lookSet({ shape: 'img', noteImg: await noteFromFile(f) }); toast('Notaların artık senin görselin! Bilye üst kenarına çarpar.'); } catch (er) { toast('Bu görsel açılamadı. JPG ya da PNG dene.'); } };
let lkDimT; $('lkDim').oninput = e => { LOOK.dim = +e.target.value; $('lkDimV').textContent = LOOK.dim; clearTimeout(lkDimT); lkDimT = setTimeout(() => { saveLook(); applyBg(); }, 120); };
$('lkGrid').onchange = e => lookSet({ grid: e.target.checked });
$('lkReset').onclick = () => { lookSet({ ...LOOK_DEF, ballImg: '', bgImg: '', noteImg: '' }); toast('Varsayılan görünüme dönüldü.'); };
const openLook = () => { lookUI(); openModal('mLook'); };
$('mLook0').onclick = openLook; $('vLook').onclick = openLook;
applyLook();

setEditCam(true);
requestAnimationFrame(loop);
boot();

/* test kancaları */
window.__bm = { S, E, get zone() { return zoneSet; }, computeZone, screen: (x, y) => { const v = new THREE.Vector3(x, y, 0).project(camera), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, play, stop, buildSong, readAiLink, posAt, get run() { return run; }, get tl() { return tl; }, get mode() { return mode; }, recompute, frameAll, select: i => select(S.plats[i]), snapToBeat: i => snapToBeat(S.plats[i]), setCam: m => { camMode = m; updTransport(); } };
