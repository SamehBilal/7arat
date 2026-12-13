import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CATEGORIES } from './data.js';

// ───────────────────────── helpers
const $ = (s) => document.querySelector(s);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rng = ((seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(11);
const pick = (a) => a[Math.floor(rng() * a.length)];
const col = (h) => new THREE.Color(h);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

await Promise.race([
  Promise.all([
    document.fonts.load('900 80px "Big Shoulders Display"'),
    document.fonts.load('700 60px "Reem Kufi"'),
    document.fonts.load('600 40px "IBM Plex Sans Arabic"'),
  ]),
  new Promise((r) => setTimeout(r, 3000)),
]);

// ───────────────────────── layout constants
const SPREAD_X = 1.28;   // keys move apart sideways → alleys
const PITCH_Z = 2.8;     // row spacing in the city → streets between rows
const STREETS = Math.min(CATEGORIES.length, 5);
const streetZ = (k) => (2 - k) * PITCH_Z; // street 0 is the front one (nearest the viewer)

const K = (l, a = '', w = 1, kind = 'key') => ({ l, a, w, kind });
const ROWS = [
  [K('esc', '', 1.5), ...Array.from({ length: 12 }, (_, i) => K('F' + (i + 1))), K('del', '', 1.5)],
  [K('`', 'ذ'), ...'1234567890-='.split('').map((c) => K(c)), K('⌫', '', 2)],
  [K('tab', '', 1.5), ...'QWERTYUIOP[]'.split('').map((c, i) => K(c, 'ضصثقفغعهخحجد'[i])), K('\\', '', 1.5)],
  [K('caps', '', 1.75), ...'ASDFGHJKL;\''.split('').map((c, i) => K(c, 'شسيبلاتنمكط'[i])), K('enter', '', 2.25)],
  [K('shift', '', 2.25), ...'ZXCVBNM,./'.split('').map((c, i) => K(c, ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ'][i])), K('shift', '', 2.75)],
  [K('ctrl', '', 1.25), K('fn', '', 1.25), K('alt', '', 1.25), K('', '', 6.25, 'park'), K('alt', '', 1.25), K('cmd', '', 1.25), K('menu', '', 1.25), K('ctrl', '', 1.25)],
];

// ───────────────────────── renderer / scene
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 600);
scene.fog = new THREE.Fog(0x000000, 30, 90);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.8, 0.5, 0.84);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// palettes: A = desk at night, lamp on.  B = the city under the moon.
const PAL = {
  skyTopA: col('#0f0b13'), skyBotA: col('#2b1f29'), skyTopB: col('#06041a'), skyBotB: col('#2d2266'),
  fogA: col('#21181f'), fogB: col('#1c1645'),
  deskA: col('#3b2a33'), deskB: col('#110d26'),
  caseA: col('#575b68'), caseB: col('#1b1733'),
  capA: col('#26272f'),
  roofA: col('#ffffff'), roofB: col('#8c83cf'),
  hemiSkyA: col('#ffe8cf'), hemiGndA: col('#2a1d22'), hemiSkyB: col('#6c66d6'), hemiGndB: col('#120d26'),
};
const CITY = ['#2b2552', '#2f2a5e', '#272347', '#35295a', '#22304f', '#2d2142'].map(col);

// sky dome
const skyU = { t: { value: 0 }, aTop: { value: PAL.skyTopA }, aBot: { value: PAL.skyBotA }, bTop: { value: PAL.skyTopB }, bBot: { value: PAL.skyBotB } };
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(400, 32, 16),
  new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform float t; uniform vec3 aTop,aBot,bTop,bBot; varying vec3 vP;
      void main(){ float h = clamp(vP.y * 1.5 + .12, 0., 1.);
        vec3 a = mix(aBot, aTop, h); vec3 b = mix(bBot, bTop, pow(h, .7));
        gl_FragColor = vec4(mix(a, b, t), 1.); }`,
  })
);
sky.renderOrder = -1;
scene.add(sky);

// lights
const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.6);
scene.add(hemi);
const lamp = new THREE.SpotLight(0xffd29a, 520, 0, 0.62, 0.85, 2);
lamp.position.set(-7, 11, 6);
lamp.target.position.set(0.5, 0, 0);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
lamp.shadow.bias = -0.0004;
scene.add(lamp, lamp.target);
const moonLight = new THREE.DirectionalLight(0x9fb0ff, 0);
moonLight.position.set(16, 22, -30);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
Object.assign(moonLight.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
moonLight.shadow.bias = -0.0006;
scene.add(moonLight);

// ───────────────────────── canvas textures
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; }

// people & things in windows (silhouettes), drawn into a window rect
const SIL = '#130b19';
function silhouette(g, x, y, w, h) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = SIL;
  const person = (cx, s = 1) => {
    g.beginPath(); g.arc(cx, y + h * 0.42, w * 0.13 * s, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(cx - w * 0.27 * s, y + h); g.quadraticCurveTo(cx - w * 0.25 * s, y + h * 0.6, cx, y + h * 0.6);
    g.quadraticCurveTo(cx + w * 0.25 * s, y + h * 0.6, cx + w * 0.27 * s, y + h); g.fill();
  };
  const r = rng();
  if (r < 0.34) person(x + w * (0.35 + rng() * 0.3));
  else if (r < 0.5) { person(x + w * 0.34, 0.9); person(x + w * 0.64, 0.95); }
  else if (r < 0.64) { // cat on the sill
    const cx = x + w * (0.3 + rng() * 0.4), by = y + h;
    g.beginPath(); g.ellipse(cx, by - h * 0.1, w * 0.2, h * 0.11, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx + w * 0.16, by - h * 0.25, w * 0.1, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(cx + w * 0.09, by - h * 0.3); g.lineTo(cx + w * 0.11, by - h * 0.42); g.lineTo(cx + w * 0.16, by - h * 0.33); g.fill();
    g.beginPath(); g.moveTo(cx + w * 0.17, by - h * 0.33); g.lineTo(cx + w * 0.23, by - h * 0.42); g.lineTo(cx + w * 0.25, by - h * 0.28); g.fill();
  } else if (r < 0.78) { // plant
    const cx = x + w * (0.25 + rng() * 0.5);
    g.fillRect(cx - w * 0.1, y + h * 0.8, w * 0.2, h * 0.2);
    for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(cx + (i - 2) * w * 0.06, y + h * 0.66, w * 0.05, h * 0.16, (i - 2) * 0.35, 0, Math.PI * 2); g.fill(); }
  } else if (r < 0.9) { // floor lamp
    const cx = x + w * (0.3 + rng() * 0.4);
    g.beginPath(); g.moveTo(cx - w * 0.14, y + h * 0.42); g.lineTo(cx + w * 0.14, y + h * 0.42); g.lineTo(cx + w * 0.08, y + h * 0.22); g.lineTo(cx - w * 0.08, y + h * 0.22); g.fill();
    g.fillRect(cx - 1.5, y + h * 0.42, 3, h * 0.58);
  } else { // someone reading in a chair
    const cx = x + w * 0.45;
    g.beginPath(); g.arc(cx, y + h * 0.5, w * 0.11, 0, Math.PI * 2); g.fill();
    g.fillRect(cx - w * 0.3, y + h * 0.66, w * 0.6, h * 0.34);
    g.save(); g.translate(cx + w * 0.16, y + h * 0.6); g.rotate(-0.4); g.fillRect(-w * 0.09, -h * 0.07, w * 0.18, h * 0.12); g.restore();
  }
  g.restore();
}

const WARM = ['#ffd98a', '#ffc970', '#ffb978', '#fff0c4', '#ffe1a8', '#ff9f6e', '#ffd98a'];
const COOL = ['#9fd8ff', '#8fb6ff', '#ff7d6e'];
function facadeTexture() {
  const [c, g] = cnv(512, 768); // 8 columns × 12 floors
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 768);
  for (let r = 0; r < 12; r++) for (let q = 0; q < 8; q++) {
    const x = q * 64 + 15, y = r * 64 + 13, w = 34, h = 40;
    const roll = rng();
    if (roll < 0.4) {
      const lit = rng() < 0.85 ? pick(WARM) : pick(COOL);
      const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, lit); gr.addColorStop(1, '#000');
      g.fillStyle = lit; g.fillRect(x, y, w, h);
      g.globalAlpha = 0.35; g.fillStyle = gr; g.fillRect(x, y, w, h); g.globalAlpha = 1;
      if (rng() < 0.3) silhouette(g, x, y, w, h);
      else if (rng() < 0.3) { g.fillStyle = 'rgba(30,10,20,.55)'; g.fillRect(x, y, w * 0.28, h); g.fillRect(x + w * 0.72, y, w * 0.28, h); } // curtains
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x + w / 2 - 1.5, y, 3, h); g.fillRect(x, y + h * 0.42, w, 3);
    } else {
      g.fillStyle = rng() < 0.5 ? '#121a3b' : '#0d1230'; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(255,255,255,.04)'; g.fillRect(x + 3, y + 3, w * 0.35, h * 0.5);
    }
    g.fillStyle = '#0a0a14'; g.fillRect(x - 3, y + h, w + 6, 4); // sill
  }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const FACADES = Array.from({ length: 5 }, facadeTexture);

function legendTexture(k, w, d) {
  const s = 170, W = Math.round(s * w), H = Math.round(s * d);
  const [c, g] = cnv(W, H);
  g.fillStyle = '#25262e'; g.fillRect(0, 0, W, H);
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,255,255,.07)'); gr.addColorStop(1, 'rgba(0,0,0,.15)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const long = k.l.length > 1;
  g.fillStyle = '#ece6da';
  g.font = `${long ? 700 : 800} ${long ? s * 0.2 : s * 0.36}px "Big Shoulders Display"`;
  g.textBaseline = 'top';
  g.fillText(long ? k.l.toUpperCase() : k.l, s * 0.14, s * 0.1);
  if (k.a) {
    g.fillStyle = '#ffd400'; g.font = `700 ${s * 0.3}px "Reem Kufi"`;
    g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText(k.a, W - s * 0.14, H - s * 0.16);
  }
  return tex(c);
}

function glowTexture() {
  const [c, g] = cnv(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return tex(c);
}
const GLOW = glowTexture();

function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function signTexture(app, color) {
  const [c, g] = cnv(720, 250);
  g.shadowColor = color; g.shadowBlur = 26;
  roundRect(g, 26, 26, 668, 198, 34); g.fillStyle = 'rgba(12,8,26,.9)'; g.fill();
  g.lineWidth = 8; g.strokeStyle = color; g.stroke();
  g.shadowBlur = 18; g.fillStyle = '#fffaf0'; g.textAlign = 'center';
  g.font = '900 86px "Big Shoulders Display"'; g.textBaseline = 'alphabetic';
  g.fillText(app.name.toUpperCase(), 360, 122);
  g.fillStyle = color; g.font = '700 54px "Reem Kufi"';
  g.fillText(app.ar, 360, 196);
  return tex(c);
}

// ───────────────────────── keyboard → city
const desk = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: PAL.deskA, roughness: 0.92 }));
desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; scene.add(desk);

const kbCase = new THREE.Mesh(new RoundedBoxGeometry(1, 0.45, 1, 3, 0.2), new THREE.MeshStandardMaterial({ color: PAL.caseA, roughness: 0.6, metalness: 0.2 }));
kbCase.receiveShadow = true; kbCase.castShadow = true; kbCase.position.y = -0.225; scene.add(kbCase);

const capGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.06);
const keys = [];
const byLabel = {};
ROWS.forEach((row, r) => {
  let cx = -7.5;
  const z0 = r === 0 ? -2.65 : (r - 2.5) * 1.0;
  row.forEach((k) => {
    const x0 = cx + k.w / 2; cx += k.w;
    const park = k.kind === 'park';
    let h1 = r === 0 ? 2.8 + rng() * 2.8 : 1.3 + rng() * 2.6;
    if (k.w >= 1.75) h1 = 1.1 + rng() * 1.3;
    if (park) h1 = 0.08;
    const key = {
      ...k, r, park,
      x0, z0, w0: k.w - 0.12, d0: r === 0 ? 0.66 : 0.88, h0: r === 0 ? 0.3 : 0.42,
      x1: x0 * SPREAD_X, z1: (r - 2.5) * PITCH_Z, w1: k.w * SPREAD_X - 0.4, d1: 1.15, h1,
      delay: rng(), press: 0, lit: 0, city: pick(CITY),
    };
    keys.push(key);
    if (k.l.length === 1) byLabel[k.l.toUpperCase()] = key;
  });
});

// put each app on a building that faces its street
const signs = [];
CATEGORIES.slice(0, STREETS).forEach((cat, k) => {
  const north = 4 - k, south = 5 - k, n = cat.apps.length;
  cat.apps.forEach((app, i) => {
    const tx = -7.4 + 14.8 * (i + 0.5) / n;
    const free = (row) => keys.filter((q) => q.r === row && !q.park && !q.app);
    let cand = free(i % 2 === 0 ? north : south);
    if (!cand.length) cand = [...free(north), ...free(south)];
    if (!cand.length) return;
    const b = cand.reduce((a, q) => (Math.abs(q.x1 - tx) < Math.abs(a.x1 - tx) ? q : a));
    b.app = app; b.cat = cat; b.side = b.r === north ? 1 : -1; b.h1 = Math.max(b.h1, 2.1);
    if (b.r === 0) b.h1 = Math.min(b.h1, 3.6);
  });
});

for (const key of keys) {
  const fac = pick(FACADES);
  const side = (cols) => {
    const t = fac.clone();
    t.repeat.set(Math.max(1, Math.round(cols * 2.2)) / 8, Math.max(1, Math.round(key.h1 * 2.5)) / 12);
    t.offset.set(Math.floor(rng() * 8) / 8, Math.floor(rng() * 12) / 12);
    t.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ color: PAL.capA.clone(), roughness: 0.8, metalness: 0.05, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0 });
  };
  const front = side(key.w1), depth = side(key.d1);
  const top = new THREE.MeshStandardMaterial({ map: key.park ? null : legendTexture(key, key.w0, key.d0), color: key.park ? PAL.capA.clone() : 0xffffff, roughness: 0.55, emissive: 0xffd400, emissiveIntensity: 0 });
  const bottom = new THREE.MeshStandardMaterial({ color: 0x111111 });
  key.mats = { front, depth, top };
  key.mesh = new THREE.Mesh(capGeo, [depth, depth, top, bottom, front, front]);
  key.mesh.castShadow = key.mesh.receiveShadow = true;
  scene.add(key.mesh);

  if (key.app) {
    const color = key.cat.color;
    const sm = new THREE.SpriteMaterial({ map: signTexture(key.app, color), transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    const sp = new THREE.Sprite(sm);
    sp.center.set(0.5, 0);
    sp.userData = { key, base: 1 };
    scene.add(sp);
    key.sign = sp; signs.push(sp);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: col(color).multiplyScalar(1.6), toneMapped: false, transparent: true, opacity: 0 }));
    scene.add(band); key.band = band;
  }
}

// trees in the space-bar park
const park = keys.find((k) => k.park);
const trees = new THREE.Group();
for (let i = 0; i < 9; i++) {
  const tr = new THREE.Mesh(new THREE.ConeGeometry(0.2 + rng() * 0.08, 0.6 + rng() * 0.3, 7), new THREE.MeshStandardMaterial({ color: '#1f6b4f', roughness: 0.9, emissive: '#0c2a20', emissiveIntensity: 0.6 }));
  tr.position.set((i / 8 - 0.5) * (park.w1 - 0.6) + (rng() - 0.5) * 0.2, 0.4, (rng() - 0.5) * 0.5);
  tr.castShadow = true; trees.add(tr);
}
scene.add(trees);

// a mosque on the Islam street
const islamK = CATEGORIES.slice(0, STREETS).findIndex((c) => c.id === 'islam');
let mosque = null;
if (islamK >= 0) {
  const row = 4 - islamK;
  const host = keys.filter((q) => q.r === row && !q.app && !q.park).sort((a, b) => Math.abs(a.x1) - Math.abs(b.x1))[0];
  if (host) {
    host.h1 = 1.3; host.isMosque = true;
    const g = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: '#3a3366', roughness: 0.7 });
    const domeMat = new THREE.MeshStandardMaterial({ color: '#2fae8a', roughness: 0.35, metalness: 0.3, emissive: '#0f5c48', emissiveIntensity: 0.6 });
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.22, 24), stone); drum.position.y = 0.11;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.38, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), domeMat); dome.position.y = 0.22;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false })); tip.position.y = 0.66;
    const min = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.6, 12), stone); min.position.set(host.w1 / 2 - 0.15, 0.8, -0.3);
    const balc = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12), new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false })); balc.position.set(min.position.x, 1.2, -0.3);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 12), domeMat); cap.position.set(min.position.x, 1.75, -0.3);
    [drum, dome, min, cap].forEach((m) => { m.castShadow = true; });
    g.add(drum, dome, tip, min, balc, cap);
    scene.add(g);
    mosque = { g, host };
  }
}

// streets: dashed centre lines, lamps, glow
const dashTex = (() => { const [c, g] = cnv(256, 16); g.fillStyle = '#ffe9b0'; g.fillRect(0, 5, 150, 6); const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(22, 1); return t; })();
const cityW = 15 * SPREAD_X + 0.6;
const dashes = [];
const lampPos = [];
for (let k = 0; k < 5; k++) {
  const z = streetZ(k);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(cityW, 0.05), new THREE.MeshBasicMaterial({ map: dashTex, transparent: true, opacity: 0, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.006, z); scene.add(m); dashes.push(m);
  for (let x = -cityW / 2 + 0.6, j = 0; x < cityW / 2; x += 1.55, j++) lampPos.push(new THREE.Vector3(x, 0, z + (j % 2 ? 0.62 : -0.62)));
}
const poleGeo = new THREE.CylinderGeometry(0.022, 0.028, 1, 6); poleGeo.translate(0, 0.5, 0);
const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: '#1a1530' }), lampPos.length);
lampPos.forEach((p, i) => poles.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, 0, p.z)));
const lampsGroup = new THREE.Group(); lampsGroup.add(poles); scene.add(lampsGroup);
const glowGeo = new THREE.BufferGeometry().setFromPoints(lampPos.map((p) => new THREE.Vector3(p.x, 1.0, p.z)));
const lampGlow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ map: GLOW, color: '#ffc77a', size: 0.42, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
scene.add(lampGlow);

// stars + moon
const starPts = [];
for (let i = 0; i < 900; i++) { const th = rng() * Math.PI * 2, ph = Math.acos(rng() * 0.92); starPts.push(new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)).multiplyScalar(300)); }
const stars = new THREE.Points(new THREE.BufferGeometry().setFromPoints(starPts), new THREE.PointsMaterial({ map: GLOW, color: '#d9d4ff', size: 2.2, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
scene.add(stars);
const moon = new THREE.Group();
const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(6, 64), new THREE.MeshBasicMaterial({ color: '#fff6e2', fog: false, transparent: true, toneMapped: false }));
const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: '#bfb6ff', fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
moonHalo.scale.set(40, 40, 1);
moon.add(moonHalo, moonDisc);
moon.position.set(14, 13, -70);
scene.add(moon);

// ───────────────────────── camera path (keyframes in "screens" of scroll)
const aspect = () => innerWidth / innerHeight;
const KF = [];
const kf = (u, p, t) => KF.push({ u, p: new THREE.Vector3(...p), t: new THREE.Vector3(...t) });
function buildPath() {
  KF.length = 0;
  const m = aspect() < 0.8 ? 1.75 : aspect() < 1.2 ? 1.3 : 1;
  const ox = aspect() > 1.2 ? -3.6 : 0;      // wide screens: keyboard sits right of the title
  kf(0, [ox * 0.6, 10.5 * m, 12.8 * m], [ox, -0.6, -1.4]);
  kf(1, [ox * 0.5, 9.0 * m, 11 * m], [ox * 0.8, -0.6, -1.0]);
  kf(2.0, [-1.5, 4.8, 10.6], [-3, 0.8, 4.8]);
  kf(2.7, [-8.8, 3.0, 9.6], [-7, 1.2, 5.6]);
  const S0 = 3.2;
  for (let k = 0; k < STREETS; k++) {
    const d = k % 2 === 0 ? 1 : -1, z = streetZ(k), s = S0 + 2 * k;
    kf(s, [-d * 11.8, 1.7, z], [-d * 5, 1.45, z]);
    kf(s + 1.3, [d * 5.6, 1.9, z], [d * 11.5, 1.7, z]);
    if (k < STREETS - 1) kf(s + 1.65, [d * 12, 6.5, z - PITCH_Z / 2], [d * 3, 0.4, z - PITCH_Z]);
  }
  const last = S0 + 2 * (STREETS - 1) + 1.3, dl = (STREETS - 1) % 2 === 0 ? 1 : -1;
  kf(last + 0.7, [dl * 11, 7, streetZ(STREETS - 1) + 3], [0, 1, -2]);
  kf(last + 1.6, [0, 15 * m, 25 * m], [0, 1.2, -6]);
  return { S0, END: last + 1.6 };
}
let PATH = buildPath();
const posCurve = () => new THREE.CatmullRomCurve3(KF.map((k) => k.p), false, 'centripetal');
const tgtCurve = () => new THREE.CatmullRomCurve3(KF.map((k) => k.t), false, 'centripetal');
let curveP = posCurve(), curveT = tgtCurve();
function cameraAt(u, outP, outT) {
  let i = 0; while (i < KF.length - 2 && u > KF[i + 1].u) i++;
  const f = clamp((u - KF[i].u) / (KF[i + 1].u - KF[i].u));
  const s = (i + f) / (KF.length - 1);
  curveP.getPoint(s, outP); curveT.getPoint(s, outT);
}
const streetStart = (k) => PATH.S0 + 2 * k;

// ───────────────────────── UI
document.body.style.setProperty('--accent', '#ffd400');
const nav = $('#streets');
nav.innerHTML = CATEGORIES.slice(0, STREETS).map((c, k) => `<button data-k="${k}" style="--c:${c.color}"><i></i>${c.ar.replace('حارة ', '')}</button>`).join('');
const scrollEl = $('#scroll');
function setHeight() { scrollEl.style.height = `${(PATH.END + 1) * 100}vh`; }
setHeight();
const goTo = (u) => window.scrollTo({ top: u * innerHeight, behavior: reduced ? 'auto' : 'smooth' });
nav.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) goTo(streetStart(+b.dataset.k) + 0.15); });
document.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); goTo(+el.dataset.go); }));

const panel = $('#panel');
let activeStreet = -1;
function renderPanel(k) {
  const c = CATEGORIES[k];
  panel.style.setProperty('--accent', c.color);
  panel.innerHTML = `
    <p class="p-num"><span>Street <b>${String(k + 1).padStart(2, '0')}</b> / ${String(STREETS).padStart(2, '0')}</span><span>${c.apps.length} apps</span></p>
    <h2 class="p-ar" lang="ar">${c.ar}</h2>
    <p class="p-en">${c.en} Street</p>
    <p class="p-blurb">${c.blurb}<span lang="ar">${c.blurbAr}</span></p>
    <ul class="apps">${c.apps.map((a, i) => `<li><button data-i="${i}"><i></i><b>${a.name}</b><span lang="ar">${a.ar}</span><em>→</em></button></li>`).join('')}</ul>`;
}
panel.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) openApp(CATEGORIES[activeStreet], CATEGORIES[activeStreet].apps[+b.dataset.i]); });
panel.addEventListener('pointerover', (e) => { const b = e.target.closest('button[data-i]'); hoverApp = b ? CATEGORIES[activeStreet].apps[+b.dataset.i] : null; });
panel.addEventListener('pointerleave', () => { hoverApp = null; });

const modal = $('#modal');
function openApp(cat, app) {
  modal.style.setProperty('--accent', cat.color);
  modal.querySelector('.m-cat span').textContent = `${cat.en} Street · ${cat.ar}`;
  modal.querySelector('#m-name').textContent = app.name;
  modal.querySelector('.m-ar').textContent = app.ar;
  modal.querySelector('.m-desc').textContent = app.desc;
  modal.querySelector('.m-plat').innerHTML = (app.platforms || []).map((p) => `<span>${p}</span>`).join('');
  const go = modal.querySelector('.m-go'); go.href = app.url || '#';
  modal.hidden = false; modal.querySelector('.x').focus();
}
const closeModal = () => { modal.hidden = true; };
modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('.x')) closeModal(); });

// ───────────────────────── typing intro
const typedEl = $('#typed');
function press(key, lit = false) { if (!key) return; key.press = 1; if (lit) key.lit = 1; }
async function typeIntro() {
  const word = '7arat';
  await new Promise((r) => setTimeout(r, 900));
  for (let i = 0; i < word.length; i++) {
    press(byLabel[word[i].toUpperCase()], true);
    typedEl.textContent = word.slice(0, i + 1);
    await new Promise((r) => setTimeout(r, 230 + rng() * 120));
  }
  document.body.classList.add('typed');
}
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return closeModal();
  if (e.key.length === 1) press(byLabel[e.key.toUpperCase()] || keys.find((k) => k.a === e.key));
});

// ───────────────────────── pointer → signs
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2(9, 9);
let hoverSign = null, hoverApp = null;
const tip = $('#tip');
canvas.addEventListener('pointermove', (e) => { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; });
canvas.addEventListener('pointerleave', () => ndc.set(9, 9));
function signAt(x, y) {
  if (!modal.hidden || !signs[0]?.visible) return null;
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  return ray.intersectObjects(signs.filter((s) => s.visible), false)[0]?.object || null;
}
canvas.addEventListener('click', (e) => { const s = signAt(e.clientX, e.clientY); if (s) openApp(s.userData.key.cat, s.userData.key.app); });

// ───────────────────────── loop
const hand = $('#hand'), hero = $('#hero'), hint = $('#hint'), outro = $('#outro');
let u = scrollY / innerHeight, uTarget = u;
addEventListener('scroll', () => { uTarget = scrollY / innerHeight; }, { passive: true });
addEventListener('resize', () => {
  camera.aspect = aspect(); camera.fov = aspect() < 0.8 ? 66 : 50; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  PATH = buildPath(); curveP = posCurve(); curveT = tgtCurve(); setHeight();
});
dispatchEvent(new Event('resize'));

const clock = new THREE.Clock();
const camP = new THREE.Vector3(), camT = new THREE.Vector3(), tmpC = new THREE.Color();
let idleT = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime;
  u = reduced ? uTarget : lerp(u, uTarget, 1 - Math.exp(-dt * 5));
  const T = smooth(1.15, 2.85, u);             // keyboard → city
  const night = smooth(1.0, 2.4, u);

  // camera
  cameraAt(clamp(u, 0, PATH.END), camP, camT);
  if (u < 1.2) { const s = 1 - smooth(0.4, 1.2, u); camP.x += Math.sin(time * 0.25) * 0.25 * s; camP.y += Math.sin(time * 0.33) * 0.12 * s; }
  camera.position.copy(camP); camera.lookAt(camT);
  sky.position.copy(camP);

  // atmosphere
  skyU.t.value = night;
  scene.fog.color.lerpColors(PAL.fogA, PAL.fogB, night);
  scene.fog.near = lerp(30, 9, T); scene.fog.far = lerp(90, 52, T);
  hemi.color.lerpColors(PAL.hemiSkyA, PAL.hemiSkyB, night);
  hemi.groundColor.lerpColors(PAL.hemiGndA, PAL.hemiGndB, night);
  hemi.intensity = lerp(0.55, 0.75, night);
  lamp.intensity = 520 * (1 - night);
  lamp.visible = night < 0.99;
  moonLight.intensity = 1.1 * night;
  desk.material.color.lerpColors(PAL.deskA, PAL.deskB, night);
  desk.position.y = lerp(-0.451, -0.02, T);
  kbCase.material.color.lerpColors(PAL.caseA, PAL.caseB, T);
  const tp = smooth(0, 0.7, T);
  kbCase.scale.set(lerp(16.3, cityW + 1.4, tp), 1, lerp(6.9, 5 * PITCH_Z + 1.15 + 1.6, tp));
  bloom.strength = lerp(0.45, 0.95, night);

  // idle typing while the hand is on the keyboard
  if (u < 0.9 && document.body.classList.contains('typed') && !reduced) {
    idleT -= dt;
    if (idleT < 0) { idleT = 0.12 + rng() * 0.22; const pool = keys.filter((k) => k.r >= 1 && k.r <= 4 && k.x0 > -1); press(pick(pool)); }
  }

  // keys grow into buildings
  for (const k of keys) {
    k.press = Math.max(0, k.press - dt * 6);
    const kt = smooth(k.delay * 0.35, k.delay * 0.35 + 0.65, T);
    const h = lerp(k.h0, k.h1, kt);
    const w = lerp(k.w0, k.w1, tp), d = lerp(k.d0, k.d1, tp);
    k.mesh.scale.set(w, h, d);
    k.mesh.position.set(lerp(k.x0, k.x1, tp), h / 2 - k.press * 0.13 * (1 - T), lerp(k.z0, k.z1, tp));
    k.cur = { h, w, d, x: k.mesh.position.x, z: k.mesh.position.z };
    tmpC.lerpColors(PAL.capA, k.park ? col('#173a2e') : k.city, tp);
    k.mats.front.color.copy(tmpC); k.mats.depth.color.copy(tmpC);
    const glow = smooth(0.45, 1, T) * (k.app ? 1.6 : 1.1) * (k.r === 0 ? 0.9 : 1);
    k.mats.front.emissiveIntensity = k.mats.depth.emissiveIntensity = glow;
    if (k.park) k.mats.top.color.copy(tmpC);
    else k.mats.top.color.lerpColors(PAL.roofA, PAL.roofB, tp);
    k.mats.top.emissiveIntensity = k.lit * 0.9 * (1 - tp) + k.press * 0.35 * (1 - T);

    if (k.sign) {
      const own = activeStreet < 0 || CATEGORIES[activeStreet] === k.cat;
      k.sign.userData.dim = lerp(k.sign.userData.dim ?? 1, own ? 1 : 0.12, 1 - Math.exp(-dt * 4));
      const show = smooth(0.78, 1, T) * k.sign.userData.dim;
      const hot = hoverSign === k.sign || hoverApp === k.app;
      k.sign.userData.base = lerp(k.sign.userData.base, hot ? 1.18 : 1, 1 - Math.exp(-dt * 10));
      const s = k.sign.userData.base * 0.95;
      k.sign.scale.set(2.2 * s, 0.76 * s, 1);
      k.sign.position.set(k.cur.x, h + 0.08, k.cur.z + k.side * (d / 2 - 0.1));
      k.sign.material.opacity = show;
      k.sign.visible = show > 0.01;
      k.band.scale.set(w + 0.03, 0.05, d + 0.03);
      k.band.position.set(k.cur.x, h - 0.12, k.cur.z);
      k.band.material.opacity = smooth(0.78, 1, T);
      k.band.visible = show > 0.01;
    }
  }
  const pk = park.cur, treeS = smooth(0.6, 1, T);
  trees.position.set(pk.x, pk.h, pk.z); trees.scale.setScalar(Math.max(0.001, treeS)); trees.visible = treeS > 0.01;
  if (mosque) {
    const hc = mosque.host.cur, ms = smooth(0.65, 1, T);
    mosque.g.position.set(hc.x, hc.h, hc.z); mosque.g.scale.setScalar(Math.max(0.001, ms)); mosque.g.visible = ms > 0.01;
  }

  const ls = smooth(0.6, 1, T);
  lampsGroup.scale.y = Math.max(0.001, ls); lampsGroup.visible = ls > 0.01;
  lampGlow.material.opacity = ls; lampGlow.material.size = 0.42 * (0.92 + 0.08 * Math.sin(time * 3));
  dashes.forEach((m) => { m.material.opacity = ls * 0.7; });
  stars.material.opacity = night;
  stars.position.copy(camP);
  moon.lookAt(camP);
  moonDisc.material.opacity = night; moonHalo.material.opacity = night * 0.55;

  // hover the neon signs
  hoverSign = null;
  if (T > 0.9 && modal.hidden) {
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(signs, false)[0];
    if (hit) hoverSign = hit.object;
  }
  canvas.style.cursor = hoverSign ? 'pointer' : '';
  tip.classList.toggle('on', !!hoverSign);
  if (hoverSign) tip.textContent = `Open ${hoverSign.userData.key.app.name}`;

  // overlays
  const heroO = 1 - smooth(0.25, 0.85, u);
  hero.style.opacity = heroO; hero.style.transform = `translateY(${-40 * (1 - heroO)}px)`;
  hint.style.opacity = 1 - smooth(0.05, 0.35, u);
  const hOut = smooth(0.6, 1.9, u);
  hand.style.opacity = 1 - smooth(1.2, 1.9, u);
  hand.style.transform = `translate(${hOut * 26}vw, ${hOut * 55}vh) scale(${1 + hOut * 0.9})`;
  hand.style.visibility = hOut >= 1 ? 'hidden' : 'visible';

  let k = -1;
  for (let i = 0; i < STREETS; i++) if (u > streetStart(i) - 0.3 && u < streetStart(i) + 1.5) k = i;
  if (k !== activeStreet) {
    activeStreet = k;
    if (k >= 0) renderPanel(k);
    panel.classList.toggle('on', k >= 0);
    nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.k === k));
  }
  outro.classList.toggle('on', u > PATH.END - 0.5);

  composer.render();
  requestAnimationFrame(frame);
}

if (new URLSearchParams(location.search).has('debug')) window.__7arat = { renderer, composer, scene, camera };
requestAnimationFrame(frame);
setTimeout(() => { document.body.classList.add('ready'); typeIntro(); }, 300);
