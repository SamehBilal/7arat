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
const bounceOut = (x) => { const n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; };
const backOut = (x) => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

await Promise.race([
  Promise.all([
    document.fonts.load('900 80px "Big Shoulders Display"'),
    document.fonts.load('700 60px "Reem Kufi"'),
    document.fonts.load('500 40px "IBM Plex Sans Arabic"'),
    document.fonts.load('600 40px "IBM Plex Sans Arabic"'),
  ]),
  new Promise((r) => setTimeout(r, 3000)),
]);

// ───────────────────────── layout constants
const SPREAD_X = 1.28;   // keys move apart sideways → alleys
const PITCH_Z = 2.8;     // row spacing in the city → streets between rows
const BLOCK_D = 1.15;    // building depth in the city
const STREETS = Math.min(CATEGORIES.length, 5);
const streetZ = (k) => (2 - k) * PITCH_Z; // street 0 is the front one (nearest the viewer)
const OUTLINE = 0.024;   // ink line thickness (world units)

const K = (l, a = '', w = 1, kind = 'key') => ({ l, a, w, kind });
const ROWS = [
  [K('esc', '', 1.5), ...Array.from({ length: 12 }, (_, i) => K('F' + (i + 1))), K('del', '', 1.5)],
  [K('`', 'ذ'), ...'1234567890-='.split('').map((c) => K(c)), K('⌫', '', 2)],
  [K('tab', '', 1.5), ...'QWERTYUIOP[]'.split('').map((c, i) => K(c, 'ضصثقفغعهخحجد'[i])), K('\\', '', 1.5)],
  [K('caps', '', 1.75), ...'ASDFGHJKL;\''.split('').map((c, i) => K(c, 'شسيبلاتنمكط'[i])), K('enter', '', 2.25)],
  [K('shift', '', 2.25), ...'ZXCVBNM,./'.split('').map((c, i) => K(c, ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ'][i])), K('shift', '', 2.75)],
  [K('ctrl', '', 1.25), K('fn', '', 1.25), K('alt', '', 1.25), K('', '', 6.25, 'park'), K('alt', '', 1.25), K('cmd', '', 1.25), K('menu', '', 1.25), K('ctrl', '', 1.25)],
];

// "artisan" keycaps sprinkled around the board, like a custom keyboard
const ACCENTS = {
  F3: { bg: '#9a9aa2', icon: 'ring', ink: '#f4ecdf' },
  F7: { bg: '#ff6a2b', icon: 'chev', ink: '#1e1b26' },
  F11: { bg: '#3b3a42', icon: 'flame', ink: '#151318' },
  I: { bg: '#f4f1ea', icon: 'eye', ink: '#ff6a2b' },
  B: { bg: '#9cc3d1', icon: 'slash', ink: '#1e1b26' },
  '/': { bg: '#f4f1ea', icon: 'nope', ink: '#ff6a2b' },
  '=': { bg: '#ff5fb8', icon: 'dot', ink: '#1e1b26' },
  ctrl: { bg: '#2c4bd1', icon: 'wave', ink: '#ff5f6b' },
};

// ───────────────────────── renderer / scene
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping; // flat, printed colour
const ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 600);
scene.fog = new THREE.Fog(0x000000, 30, 90);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0, 0.45, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// palettes: A = the illustrated desk (dusty teal paper).  B = the city under the moon.
const INK = '#1e1b26';
const PAL = {
  skyTopA: col('#1d3a42'), skyBotA: col('#467680'), skyTopB: col('#06041a'), skyBotB: col('#2d2266'),
  fogA: col('#3f6b75'), fogB: col('#1c1645'),
  deskA: col('#3f6b75'), deskB: col('#110d26'),
  caseA: col('#cfcabd'), caseB: col('#2b2f45'),
  cream: col('#f1e7cf'),
  roofB: col('#b8b2d8'),
  lit: col('#ffd400'),
  hemiSkyA: col('#fff4e0'), hemiGndA: col('#3f6b75'), hemiSkyB: col('#8c88d8'), hemiGndB: col('#141030'),
};
// pastel paper colours for the buildings (they read moody under moonlight)
const CITY = ['#e9dcc0', '#c9d6d2', '#e2b8a0', '#a9bfcc', '#e8cf8f', '#d4c6e0', '#e9dcc0'].map(col);

// toon ramp: three flat tones, like a printed illustration
const TOON = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat);
TOON.minFilter = TOON.magFilter = THREE.NearestFilter; TOON.needsUpdate = true;
const toon = (o) => new THREE.MeshToonMaterial({ gradientMap: TOON, ...o });
const INK_MAT = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
function outline(mesh, uniform = 0) {
  const h = new THREE.Mesh(mesh.geometry, INK_MAT);
  h.raycast = () => {};
  if (uniform) h.scale.setScalar(1 + uniform);
  mesh.add(h); return h;
}
// keep a hull's line weight constant while its parent is scaled non-uniformly
const fitHull = (h, sx, sy, sz, t = OUTLINE) => h.scale.set(1 + (2 * t) / sx, 1 + (2 * t) / sy, 1 + (2 * t) / sz);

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
const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 1.6); // the desk light: flat, long illustrated shadows
sun.position.set(-7, 11, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10, bottom: -10, near: 1, far: 40 });
sun.shadow.bias = -0.0006;
scene.add(sun);
const moonLight = new THREE.DirectionalLight(0xa9b6ff, 0);
moonLight.position.set(16, 22, -30);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
Object.assign(moonLight.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 90 });
moonLight.shadow.bias = -0.0006;
scene.add(moonLight);

// ───────────────────────── canvas textures
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; }
function grain(g, W, H, n, a = 0.06) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(30,27,38,${a * (0.4 + rng())})`; const s = 0.6 + rng() * 1.8; g.fillRect(rng() * W, rng() * H, s, s); } }

// people & things in windows (silhouettes) — same shape drawn into every context given
const SIL = '#1a1020';
function silhouette(gs, x, y, w, h) {
  const r = rng(), a = rng(), b = rng();
  gs.forEach((g) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = SIL;
    const person = (cx, s = 1) => {
      g.beginPath(); g.arc(cx, y + h * 0.42, w * 0.13 * s, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(cx - w * 0.27 * s, y + h); g.quadraticCurveTo(cx - w * 0.25 * s, y + h * 0.6, cx, y + h * 0.6);
      g.quadraticCurveTo(cx + w * 0.25 * s, y + h * 0.6, cx + w * 0.27 * s, y + h); g.fill();
    };
    if (r < 0.34) person(x + w * (0.35 + a * 0.3));
    else if (r < 0.5) { person(x + w * 0.34, 0.9); person(x + w * 0.64, 0.95); }
    else if (r < 0.64) { // cat on the sill
      const cx = x + w * (0.3 + a * 0.4), by = y + h;
      g.beginPath(); g.ellipse(cx, by - h * 0.1, w * 0.2, h * 0.11, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + w * 0.16, by - h * 0.25, w * 0.1, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(cx + w * 0.09, by - h * 0.3); g.lineTo(cx + w * 0.11, by - h * 0.42); g.lineTo(cx + w * 0.16, by - h * 0.33); g.fill();
      g.beginPath(); g.moveTo(cx + w * 0.17, by - h * 0.33); g.lineTo(cx + w * 0.23, by - h * 0.42); g.lineTo(cx + w * 0.25, by - h * 0.28); g.fill();
    } else if (r < 0.78) { // plant
      const cx = x + w * (0.25 + b * 0.5);
      g.fillRect(cx - w * 0.1, y + h * 0.8, w * 0.2, h * 0.2);
      for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(cx + (i - 2) * w * 0.06, y + h * 0.66, w * 0.05, h * 0.16, (i - 2) * 0.35, 0, Math.PI * 2); g.fill(); }
    } else if (r < 0.9) { // floor lamp
      const cx = x + w * (0.3 + b * 0.4);
      g.beginPath(); g.moveTo(cx - w * 0.14, y + h * 0.42); g.lineTo(cx + w * 0.14, y + h * 0.42); g.lineTo(cx + w * 0.08, y + h * 0.22); g.lineTo(cx - w * 0.08, y + h * 0.22); g.fill();
      g.fillRect(cx - 1.5, y + h * 0.42, 3, h * 0.58);
    } else { // someone reading in a chair
      const cx = x + w * 0.45;
      g.beginPath(); g.arc(cx, y + h * 0.5, w * 0.11, 0, Math.PI * 2); g.fill();
      g.fillRect(cx - w * 0.3, y + h * 0.66, w * 0.6, h * 0.34);
      g.save(); g.translate(cx + w * 0.16, y + h * 0.6); g.rotate(-0.4); g.fillRect(-w * 0.09, -h * 0.07, w * 0.18, h * 0.12); g.restore();
    }
    g.restore();
  });
}

// illustrated facade: `map` is the painted wall (ink window frames, plaster grain),
// `emis` is only the light coming out of the lit windows.
const WARM = ['#ffd98a', '#ffc970', '#ffb978', '#fff0c4', '#ffe1a8', '#ff9f6e', '#ffd98a'];
const COOL = ['#9fd8ff', '#8fb6ff', '#ff7d6e'];
function facadePair() {
  const [c1, m] = cnv(512, 768), [c2, e] = cnv(512, 768);
  m.fillStyle = '#ffffff'; m.fillRect(0, 0, 512, 768);
  grain(m, 512, 768, 2600, 0.07);
  m.fillStyle = 'rgba(30,27,38,.16)'; for (let r = 0; r < 12; r++) m.fillRect(0, r * 64 + 61, 512, 3); // floor lines
  e.fillStyle = '#000'; e.fillRect(0, 0, 512, 768);
  for (let r = 0; r < 12; r++) for (let q = 0; q < 8; q++) {
    const x = q * 64 + 15, y = r * 64 + 11, w = 34, h = 40;
    m.fillStyle = INK; m.fillRect(x - 4, y - 4, w + 8, h + 8);
    if (rng() < 0.42) {
      const lit = rng() < 0.85 ? pick(WARM) : pick(COOL);
      [m, e].forEach((g) => { g.fillStyle = lit; g.fillRect(x, y, w, h); });
      if (rng() < 0.32) silhouette([m, e], x, y, w, h);
      else if (rng() < 0.3) [m, e].forEach((g) => { g.fillStyle = 'rgba(120,30,40,.75)'; g.fillRect(x, y, w * 0.26, h); g.fillRect(x + w * 0.74, y, w * 0.26, h); }); // curtains
      [m, e].forEach((g) => { g.fillStyle = INK; g.fillRect(x + w / 2 - 1.5, y, 3, h); g.fillRect(x, y + h * 0.42, w, 3); });
    } else {
      m.fillStyle = rng() < 0.5 ? '#2b3854' : '#24304a'; m.fillRect(x, y, w, h);
      m.strokeStyle = 'rgba(255,255,255,.45)'; m.lineWidth = 3; m.beginPath(); m.moveTo(x + 6, y + 16); m.lineTo(x + 16, y + 6); m.stroke();
    }
    m.fillStyle = INK; m.fillRect(x - 7, y + h + 4, w + 14, 5); // sill
  }
  const map = tex(c1), emis = tex(c2);
  [map, emis].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  return { map, emis };
}
const FACADES = Array.from({ length: 5 }, facadePair);

// little ink icons for the artisan keys and the category keys
function icon(g, type, cx, cy, s, color) {
  g.save(); g.translate(cx, cy); g.fillStyle = color; g.strokeStyle = color; g.lineCap = g.lineJoin = 'round';
  const star = (x, y, r) => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); };
  switch (type) {
    case 'science': g.lineWidth = s * 0.07; for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(0, 0, s * 0.48, s * 0.18, (i * Math.PI) / 3, 0, Math.PI * 2); g.stroke(); } g.beginPath(); g.arc(0, 0, s * 0.09, 0, Math.PI * 2); g.fill(); break;
    case 'islam': { g.beginPath(); g.arc(-s * 0.05, 0, s * 0.42, 0, Math.PI * 2); g.arc(s * 0.12, -s * 0.06, s * 0.36, 0, Math.PI * 2, true); g.fill('evenodd'); star(s * 0.26, -s * 0.02, s * 0.16); break; }
    case 'learning': g.lineWidth = s * 0.07; g.beginPath(); g.moveTo(0, -s * 0.28); g.quadraticCurveTo(-s * 0.22, -s * 0.4, -s * 0.48, -s * 0.32); g.lineTo(-s * 0.48, s * 0.3); g.quadraticCurveTo(-s * 0.22, s * 0.22, 0, s * 0.34); g.quadraticCurveTo(s * 0.22, s * 0.22, s * 0.48, s * 0.3); g.lineTo(s * 0.48, -s * 0.32); g.quadraticCurveTo(s * 0.22, -s * 0.4, 0, -s * 0.28); g.lineTo(0, s * 0.34); g.stroke(); break;
    case 'tools': { g.beginPath(); for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8 + 0.2, rr = i % 2 ? s * 0.34 : s * 0.46; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); g.arc(0, 0, s * 0.15, 0, Math.PI * 2, true); g.fill('evenodd'); break; }
    case 'fun': { g.lineWidth = s * 0.07; g.beginPath(); g.roundRect(-s * 0.4, -s * 0.4, s * 0.8, s * 0.8, s * 0.14); g.stroke(); [[-1, -1], [1, 1], [0, 0], [1, -1], [-1, 1]].forEach(([a, b]) => { g.beginPath(); g.arc(a * s * 0.19, b * s * 0.19, s * 0.07, 0, Math.PI * 2); g.fill(); }); break; }
    case 'ring': g.lineWidth = s * 0.1; g.beginPath(); g.arc(0, 0, s * 0.36, 0, Math.PI * 2); g.stroke(); g.lineWidth = s * 0.05; g.beginPath(); g.arc(0, 0, s * 0.2, 0, Math.PI * 2); g.stroke(); break;
    case 'chev': g.lineWidth = s * 0.1; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(i * s * 0.26 - s * 0.1, -s * 0.2); g.lineTo(i * s * 0.26 + s * 0.08, 0); g.lineTo(i * s * 0.26 - s * 0.1, s * 0.2); g.stroke(); } break;
    case 'flame': g.beginPath(); g.moveTo(0, s * 0.42); g.bezierCurveTo(-s * 0.5, s * 0.3, -s * 0.3, -s * 0.1, 0, -s * 0.45); g.bezierCurveTo(s * 0.05, -s * 0.1, s * 0.4, 0, s * 0.3, s * 0.2); g.bezierCurveTo(s * 0.25, s * 0.36, s * 0.1, s * 0.42, 0, s * 0.42); g.fill(); break;
    case 'eye': g.lineWidth = s * 0.06; g.strokeStyle = '#2b5f88'; g.beginPath(); g.arc(0, 0, s * 0.36, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(0, 0, s * 0.13, 0, Math.PI * 2); g.fill(); break;
    case 'nope': { const p = s * 0.09; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const d = Math.hypot(i, j); if ((d > 3 && d < 4.3) || (Math.abs(i + j) < 0.6 && d < 3.2)) g.fillRect(i * p - p / 2, j * p - p / 2, p * 0.9, p * 0.9); } break; }
    case 'slash': g.lineWidth = s * 0.08; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * s * 0.16 - s * 0.12, s * 0.3); g.lineTo(i * s * 0.16 + s * 0.12, -s * 0.3); g.stroke(); } break;
    case 'dot': g.beginPath(); g.arc(0, 0, s * 0.3, 0, Math.PI * 2); g.fill(); g.fillStyle = '#ff5fb8'; g.beginPath(); g.arc(s * 0.08, -s * 0.08, s * 0.08, 0, Math.PI * 2); g.fill(); break;
    case 'wave': g.beginPath(); g.arc(0, 0, s * 0.3, 0, Math.PI * 2); g.fill(); g.fillStyle = '#2c4bd1'; g.fillRect(-s * 0.2, -s * 0.06, s * 0.14, s * 0.06); g.fillRect(s * 0.06, -s * 0.06, s * 0.14, s * 0.06); break;
    default: star(0, 0, s * 0.4);
  }
  g.restore();
}

// keycap tops: cream caps with ink legends + red Arabic, or coloured artisan caps
function legendTexture(k) {
  const s = 180, W = Math.round(s * k.w0), H = Math.round(s * k.d0);
  const [c, g] = cnv(W, H);
  g.fillStyle = k.capHex; g.fillRect(0, 0, W, H);
  const dish = g.createRadialGradient(W * 0.45, H * 0.4, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.7);
  dish.addColorStop(0, 'rgba(255,255,255,.18)'); dish.addColorStop(1, 'rgba(0,0,0,.12)');
  g.fillStyle = dish; g.fillRect(0, 0, W, H);
  grain(g, W, H, Math.round(W * H / 90), 0.08);
  if (k.cat) {
    const ih = Math.min(H * 0.62, W * 0.3);
    icon(g, k.cat.id, s * 0.12 + ih / 2, H / 2, ih, INK);
    const tx = s * 0.2 + ih;
    g.fillStyle = INK; g.textBaseline = 'alphabetic';
    g.font = `900 ${H * 0.3}px "Big Shoulders Display"`; g.fillText(k.cat.en.toUpperCase(), tx, H * 0.46);
    g.font = `700 ${H * 0.26}px "Reem Kufi"`; g.fillText(k.cat.ar.replace('حارة ', ''), tx, H * 0.82);
  } else if (k.accent) {
    icon(g, k.accent.icon, W / 2, H / 2, Math.min(W, H) * 0.62, k.accent.ink);
  } else {
    const long = k.l.length > 1;
    g.fillStyle = INK; g.textBaseline = 'top';
    g.font = long ? `600 ${s * 0.21}px "IBM Plex Sans Arabic"` : `600 ${s * 0.38}px "IBM Plex Sans Arabic"`;
    g.fillText(long ? k.l.toLowerCase() : k.l, s * 0.13, s * (long ? 0.08 : 0.02));
    if (k.a) { g.fillStyle = '#d9442b'; g.font = `700 ${s * 0.3}px "Reem Kufi"`; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText(k.a, W - s * 0.13, H - s * 0.14); }
  }
  return tex(c);
}

// the hole under a hatch key: red stairs going down (opens when you click a street key)
function stairsTexture() {
  const [c, g] = cnv(256, 160);
  g.fillStyle = '#c9352a'; g.fillRect(0, 0, 256, 160);
  g.fillStyle = INK; for (let i = 0; i < 5; i++) g.fillRect(28 + i * 8, 18 + i * 30, 200 - i * 16, 14);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, 256, 22);
  grain(g, 256, 160, 500, 0.12);
  g.strokeStyle = INK; g.lineWidth = 10; g.strokeRect(5, 5, 246, 150);
  return tex(c);
}
const STAIRS = stairsTexture();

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

function streetTexture() {
  const [c, g] = cnv(1024, 128);
  g.fillStyle = '#323c4a'; g.fillRect(0, 0, 1024, 128);
  grain(g, 1024, 128, 2500, 0.18);
  g.fillStyle = '#efe3c4';
  g.fillRect(0, 10, 1024, 5); g.fillRect(0, 113, 1024, 5);              // kerb lines
  for (let x = 0; x < 1024; x += 128) g.fillRect(x + 20, 61, 70, 6);     // dashed centre
  g.fillStyle = INK; g.fillRect(0, 0, 1024, 6); g.fillRect(0, 122, 1024, 6);
  const t = tex(c); t.wrapS = THREE.RepeatWrapping; return t;
}

// ───────────────────────── keyboard → city
// the city shader trick: side faces only show their painted facade once uCity > 0
const uCity = { value: 0 };
const withCity = (m) => {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCity = uCity;
    sh.fragmentShader = 'uniform float uCity;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D( map, vMapUv );
        diffuseColor.rgb *= mix( vec3( 1.0 ), sampledDiffuseColor.rgb, uCity );
      #endif`);
  };
  m.customProgramCacheKey = () => 'city-facade';
  return m;
};

const desk = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), toon({ color: PAL.deskA }));
desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; scene.add(desk);

const kbCase = new THREE.Mesh(new RoundedBoxGeometry(1, 0.45, 1, 3, 0.2), toon({ color: PAL.caseA.clone() }));
kbCase.receiveShadow = true; kbCase.castShadow = true; kbCase.position.y = -0.225; scene.add(kbCase);
const caseHull = outline(kbCase);

const capGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.07);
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
      x1: x0 * SPREAD_X, z1: (r - 2.5) * PITCH_Z, w1: k.w * SPREAD_X - 0.4, d1: BLOCK_D, h1,
      delay: rng(), press: 0, lit: 0, hover: 0, open: 0, openTarget: 0, city: pick(CITY),
      capHex: '#f1e7cf',
    };
    const acc = ACCENTS[k.l] && !(k.l === 'ctrl' && x0 < 0) ? ACCENTS[k.l] : null;
    if (acc) { key.accent = acc; key.capHex = acc.bg; key.city = col(acc.bg).lerp(col('#e9dcc0'), 0.35); }
    keys.push(key);
    if (k.l.length === 1) byLabel[k.l.toUpperCase()] = key;
  });
});

// one big coloured key per street: the widest key on the row north of that street
const catKeys = [];
CATEGORIES.slice(0, STREETS).forEach((cat, k) => {
  const row = keys.filter((q) => q.r === 4 - k && !q.park);
  const key = row.reduce((a, q) => (q.w > a.w ? q : a));
  Object.assign(key, { cat, catIdx: k, capHex: cat.color, city: col(cat.color), accent: null, h1: Math.max(key.h1, 2.4) });
  catKeys.push(key);
});

// put each app on a building that faces its street
const signs = [];
CATEGORIES.slice(0, STREETS).forEach((cat, k) => {
  const north = 4 - k, south = 5 - k, n = cat.apps.length;
  cat.apps.forEach((app, i) => {
    const tx = -7.4 + 14.8 * (i + 0.5) / n;
    const free = (row) => keys.filter((q) => q.r === row && !q.park && !q.app && q.catIdx === undefined);
    let cand = free(i % 2 === 0 ? north : south);
    if (!cand.length) cand = [...free(north), ...free(south)];
    if (!cand.length) return;
    const b = cand.reduce((a, q) => (Math.abs(q.x1 - tx) < Math.abs(a.x1 - tx) ? q : a));
    b.app = app; b.appCat = cat; b.side = b.r === north ? 1 : -1; b.h1 = Math.max(b.h1, 2.1);
    if (b.r === 0) b.h1 = Math.min(b.h1, 3.6);
  });
});

for (const key of keys) {
  const fac = pick(FACADES);
  const ox = Math.floor(rng() * 8) / 8, oy = Math.floor(rng() * 12) / 12;
  const side = (cols) => {
    const rep = [Math.max(1, Math.round(cols * 2.2)) / 8, Math.max(1, Math.round(key.h1 * 2.5)) / 12];
    const [map, emis] = [fac.map.clone(), fac.emis.clone()];
    [map, emis].forEach((t) => { t.repeat.set(...rep); t.offset.set(ox, oy); t.needsUpdate = true; });
    return withCity(toon({ color: col(key.capHex), map, emissive: 0xffffff, emissiveMap: emis, emissiveIntensity: 0 }));
  };
  const front = side(key.w1), depth = side(key.d1);
  const top = toon({ map: key.park ? null : legendTexture(key), color: key.park ? col(key.capHex) : 0xffffff });
  const bottom = new THREE.MeshBasicMaterial({ color: INK });
  key.mats = { front, depth, top };
  key.mesh = new THREE.Mesh(capGeo, [depth, depth, top, bottom, front, front]);
  key.mesh.castShadow = key.mesh.receiveShadow = true;
  key.mesh.userData.key = key;
  key.hull = outline(key.mesh);
  scene.add(key.mesh);

  if (key.catIdx !== undefined) { // stairs under the hatch
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(key.w0, key.d0), new THREE.MeshBasicMaterial({ map: STAIRS }));
    hole.rotation.x = -Math.PI / 2; hole.position.set(key.x0, 0.004, key.z0); hole.visible = false;
    scene.add(hole); key.hole = hole;
  }

  if (key.app) {
    const color = key.appCat.color;
    const sm = new THREE.SpriteMaterial({ map: signTexture(key.app, color), transparent: true, opacity: 0, toneMapped: false, depthWrite: false });
    const sp = new THREE.Sprite(sm);
    sp.center.set(0.5, 0);
    sp.userData = { key, base: 1 };
    scene.add(sp);
    key.sign = sp; signs.push(sp);
    const band = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: col(color), toneMapped: false, transparent: true, opacity: 0 }));
    scene.add(band); key.band = band;
  }
}
const keyMeshes = keys.map((k) => k.mesh);

// trees in the space-bar park
const park = keys.find((k) => k.park);
const trees = new THREE.Group();
for (let i = 0; i < 9; i++) {
  const tr = new THREE.Mesh(new THREE.ConeGeometry(0.2 + rng() * 0.08, 0.6 + rng() * 0.3, 7), toon({ color: i % 3 ? '#3f8f6b' : '#5aa77d' }));
  tr.position.set((i / 8 - 0.5) * (park.w1 - 0.6) + (rng() - 0.5) * 0.2, 0.4, (rng() - 0.5) * 0.5);
  tr.castShadow = true; outline(tr, 0.12); trees.add(tr);
}
scene.add(trees);

// a mosque on the Islam street
const islamK = CATEGORIES.slice(0, STREETS).findIndex((c) => c.id === 'islam');
let mosque = null;
if (islamK >= 0) {
  const row = 4 - islamK;
  const host = keys.filter((q) => q.r === row && !q.app && !q.park && q.catIdx === undefined).sort((a, b) => Math.abs(a.x1) - Math.abs(b.x1))[0];
  if (host) {
    host.h1 = 1.3; host.isMosque = true;
    const g = new THREE.Group();
    const stone = toon({ color: '#efe3c4' });
    const domeMat = toon({ color: '#3fd0a4' });
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.22, 24), stone); drum.position.y = 0.11;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.38, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), domeMat); dome.position.y = 0.22;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false })); tip.position.y = 0.66;
    const min = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.6, 12), stone); min.position.set(host.w1 / 2 - 0.15, 0.8, -0.3);
    const balc = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12), new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false })); balc.position.set(min.position.x, 1.2, -0.3);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 12), domeMat); cap.position.set(min.position.x, 1.75, -0.3);
    [drum, dome, min, cap].forEach((m) => { m.castShadow = true; outline(m, 0.08); });
    g.add(drum, dome, tip, min, balc, cap);
    scene.add(g);
    mosque = { g, host };
  }
}

// streets: painted asphalt with kerbs and a dashed line, lamps, glow
const cityW = 15 * SPREAD_X + 0.6;
const STREET_TEX = streetTexture();
const streets = [];
const lampPos = [];
for (let k = 0; k < 5; k++) {
  const z = streetZ(k);
  const t = STREET_TEX.clone(); t.repeat.set(cityW / 4, 1); t.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(cityW, PITCH_Z - BLOCK_D), toon({ map: t, transparent: true, opacity: 0, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.006, z); m.receiveShadow = true; scene.add(m); streets.push(m);
  for (let x = -cityW / 2 + 0.6, j = 0; x < cityW / 2; x += 1.55, j++) lampPos.push(new THREE.Vector3(x, 0, z + (j % 2 ? 0.62 : -0.62)));
}
const poleGeo = new THREE.CylinderGeometry(0.022, 0.028, 1, 6); poleGeo.translate(0, 0.5, 0);
const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshBasicMaterial({ color: INK }), lampPos.length);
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
  const m = aspect() < 0.8 ? 1.75 : aspect() < 1.2 ? 1.3 : 1.12;
  const ox = aspect() > 1.2 ? -4.4 : 0;      // wide screens: keyboard sits right of the title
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

// ───────────────────────── typing intro + keys you can press
const typedEl = $('#typed');
function press(key, lit = false) { if (!key) return; key.press = 1; if (lit) key.lit = 1; }
async function typeIntro() {
  const word = '7arat';
  await new Promise((r) => setTimeout(r, 1700));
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
// a street key flips open like a hatch, shows the stairs, then the camera dives to its street
let hatchBusy = false;
function openHatch(key) {
  if (hatchBusy) return;
  hatchBusy = true; key.openTarget = 1;
  setTimeout(() => { goTo(streetStart(key.catIdx) + 0.15); hatchBusy = false; }, reduced ? 0 : 750);
}

// ───────────────────────── pointer: keys (on the desk) and neon signs (in the city)
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2(9, 9);
let hoverSign = null, hoverApp = null, hoverKey = null;
const tip = $('#tip');
canvas.addEventListener('pointermove', (e) => { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; });
canvas.addEventListener('pointerleave', () => ndc.set(9, 9));
let Tnow = 0;
function hitAt(x, y) {
  if (!modal.hidden) return {};
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  if (Tnow < 0.15) return { key: ray.intersectObjects(keyMeshes, false)[0]?.object.userData.key };
  return { sign: ray.intersectObjects(signs.filter((s) => s.visible), false)[0]?.object };
}
canvas.addEventListener('click', (e) => {
  const { key, sign } = hitAt(e.clientX, e.clientY);
  if (sign) openApp(sign.userData.key.appCat, sign.userData.key.app);
  else if (key?.catIdx !== undefined) openHatch(key);
  else if (key) { press(key); key.bump = 1; }
});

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
let idleT = 0, readyAt = Infinity;
const PARK_GREEN = col('#4f8f63');
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime;
  u = reduced ? uTarget : lerp(u, uTarget, 1 - Math.exp(-dt * 5));
  const T = smooth(1.15, 2.85, u);             // keyboard → city
  const night = smooth(1.0, 2.4, u);
  const tp = smooth(0, 0.7, T);
  Tnow = T;
  uCity.value = smooth(0.3, 0.75, T);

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
  hemi.intensity = lerp(1.25, 0.55, night);
  sun.intensity = 1.7 * (1 - night); sun.visible = night < 0.99;
  moonLight.intensity = 1.25 * night;
  desk.material.color.lerpColors(PAL.deskA, PAL.deskB, night);
  desk.position.y = lerp(-0.451, -0.02, T);
  kbCase.material.color.lerpColors(PAL.caseA, PAL.caseB, T);
  const cw = lerp(16.3, cityW + 1.4, tp), cd = lerp(6.9, 5 * PITCH_Z + BLOCK_D + 1.6, tp);
  kbCase.scale.set(cw, 1, cd); fitHull(caseHull, cw, 0.45, cd);
  bloom.strength = 0.7 * night;

  // idle typing while the hand is on the keyboard
  if (u < 0.9 && document.body.classList.contains('typed') && !reduced) {
    idleT -= dt;
    if (idleT < 0) { idleT = 0.12 + rng() * 0.22; const pool = keys.filter((k) => k.r >= 1 && k.r <= 4 && k.x0 > -1 && k.catIdx === undefined); press(pick(pool)); }
  }

  // hover a key on the desk
  hoverKey = null; hoverSign = null;
  if (modal.hidden && ndc.x < 2) {
    ray.setFromCamera(ndc, camera);
    if (T < 0.15) hoverKey = ray.intersectObjects(keyMeshes, false)[0]?.object.userData.key || null;
    else if (T > 0.9) hoverSign = ray.intersectObjects(signs.filter((s) => s.visible), false)[0]?.object || null;
  }
  if (u > 1.3) catKeys.forEach((k) => { k.openTarget = 0; });

  // keys grow into buildings
  const since = time - readyAt;
  for (const k of keys) {
    k.press = Math.max(0, k.press - dt * 6);
    k.bump = Math.max(0, (k.bump || 0) - dt * 2.5);
    k.hover = lerp(k.hover, hoverKey === k ? 1 : 0, 1 - Math.exp(-dt * 14));
    k.open = lerp(k.open, k.openTarget, 1 - Math.exp(-dt * (k.openTarget ? 7 : 5)));

    const kt = smooth(k.delay * 0.35, k.delay * 0.35 + 0.65, T);
    const h = lerp(k.h0, k.h1, kt);
    const w = lerp(k.w0, k.w1, tp), d = lerp(k.d0, k.d1, tp);
    const desk1 = 1 - T;
    // entrance: keys drop onto the board one by one
    const e = reduced ? 1 : clamp((since - 0.15 - (k.x0 + 7.5) * 0.035 - k.r * 0.05) / 0.75);
    const drop = (1 - bounceOut(e)) * 3.2;
    // idle life on the street keys: a slow bob and a little wobble
    const isCat = k.catIdx !== undefined;
    const bob = isCat ? (Math.sin(time * 2.2 + k.catIdx * 1.3) * 0.5 + 0.5) * 0.06 * desk1 : 0;
    const jump = Math.sin(Math.min(k.bump, 1) * Math.PI) * 0.35 * desk1;
    const y = h / 2 + drop + bob + jump + k.hover * 0.1 * desk1 - k.press * 0.13 * desk1;

    const x = lerp(k.x0, k.x1, tp), z = lerp(k.z0, k.z1, tp);
    k.mesh.scale.set(w, h, d);
    const a = (isCat ? backOut(clamp(k.open)) : 0) * 1.95;      // hatch angle (rad)
    if (a > 0.001) {
      // hinge on the back edge: rotate the cap up and away from the viewer
      const cy = h / 2, cz = d / 2;
      k.mesh.rotation.set(-a, 0, 0);
      k.mesh.position.set(x, y - h / 2 + cy * Math.cos(a) + cz * Math.sin(a), z - d / 2 - cy * Math.sin(a) + cz * Math.cos(a));
    } else {
      k.mesh.rotation.set(0, 0, isCat ? Math.sin(time * 1.7 + k.catIdx) * 0.03 * desk1 : 0);
      k.mesh.position.set(x, y, z);
    }
    fitHull(k.hull, w, h, d, k.hover > 0.05 ? OUTLINE * (1 + k.hover) : OUTLINE);
    if (k.hole) k.hole.visible = k.open > 0.02 && T < 0.2;
    k.cur = { h, w, d, x, z };

    const wall = k.park ? PARK_GREEN : k.city;
    tmpC.copy(k.capCol ||= col(k.capHex).multiplyScalar(0.92)).lerp(wall, tp);
    k.mats.front.color.copy(tmpC); k.mats.depth.color.copy(tmpC);
    const glow = smooth(0.45, 1, T) * (k.app ? 1.25 : 0.9) * (k.r === 0 ? 0.9 : 1);
    k.mats.front.emissiveIntensity = k.mats.depth.emissiveIntensity = glow;
    if (k.park) k.mats.top.color.copy(tmpC);
    else k.mats.top.color.setRGB(1, 1, 1).lerp(PAL.lit, k.lit * (1 - tp)).lerp(PAL.roofB, tp * 0.8);

    if (k.sign) {
      const own = activeStreet < 0 || CATEGORIES[activeStreet] === k.appCat;
      k.sign.userData.dim = lerp(k.sign.userData.dim ?? 1, own ? 1 : 0.12, 1 - Math.exp(-dt * 4));
      const show = smooth(0.78, 1, T) * k.sign.userData.dim;
      const hot = hoverSign === k.sign || hoverApp === k.app;
      k.sign.userData.base = lerp(k.sign.userData.base, hot ? 1.18 : 1, 1 - Math.exp(-dt * 10));
      const s = k.sign.userData.base * 0.95;
      k.sign.scale.set(2.2 * s, 0.76 * s, 1);
      k.sign.position.set(x, h + 0.08, z + k.side * (d / 2 - 0.1));
      k.sign.material.opacity = show;
      k.sign.visible = show > 0.01;
      k.band.scale.set(w + 0.05, 0.06, d + 0.05);
      k.band.position.set(x, h - 0.14, z);
      k.band.material.opacity = smooth(0.78, 1, T);
      k.band.visible = k.band.material.opacity > 0.01;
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
  streets.forEach((m) => { m.material.opacity = ls; m.visible = ls > 0.01; });
  stars.material.opacity = night;
  stars.position.copy(camP);
  moon.lookAt(camP);
  moonDisc.material.opacity = night; moonHalo.material.opacity = night * 0.55;

  // cursor + tooltip
  canvas.style.cursor = hoverSign || hoverKey ? 'pointer' : '';
  let tipText = '';
  if (hoverSign) tipText = `Open ${hoverSign.userData.key.app.name}`;
  else if (hoverKey?.cat) tipText = `${hoverKey.cat.en} Street · ${hoverKey.cat.ar} →`;
  tip.classList.toggle('on', !!tipText);
  if (tipText) tip.textContent = tipText;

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

if (new URLSearchParams(location.search).has('debug')) window.__7arat = { renderer, composer, scene, camera, keys };
requestAnimationFrame(frame);
setTimeout(() => { document.body.classList.add('ready'); readyAt = clock.elapsedTime; typeIntro(); }, 300);
