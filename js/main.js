import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
const BLOCK_D = 1.3;     // building depth in the city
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
  skyTopA: col('#1d3a42'), skyBotA: col('#467680'), skyTopB: col('#050922'), skyBotB: col('#2b2754'),
  fogA: col('#3f6b75'), fogB: col('#221d44'),
  deskA: col('#3f6b75'), deskB: col('#110d26'),
  caseA: col('#cfcabd'), caseB: col('#2b2f45'),
  cream: col('#f1e7cf'),
  roofB: col('#b8b2d8'),
  lit: col('#ffd400'),
  hemiSkyA: col('#fff4e0'), hemiGndA: col('#3f6b75'), hemiSkyB: col('#7f84c8'), hemiGndB: col('#c07a34'),
};
// pastel paper colours for the buildings (they read moody under moonlight)
// old Cairo: sandstone, plus faded painted plaster
const SANDS = ['#e6cb98', '#dcb684', '#e9d2a6', '#d6ae7b', '#e2c28e'].map(col);
const PLASTER = ['#d9b48a', '#a9c0c4', '#e3a679', '#cfc19a', '#b9c9a7'].map(col);
const CITY = SANDS;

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
// old-Cairo facades. `map` = the painted wall (stone courses, ablaq stripes, arched windows,
// mashrabiya, shutters, shops on the ground floor). `emis` = only the light that comes out.
// Canvas row 11 (bottom) is the ground floor: textures are applied with offset.y = 0.
const FW = 768, FH = 1152, CELL = 96;
function archPath(g, x, y, w, h) {
  const ah = w * 0.62;
  g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + ah);
  g.quadraticCurveTo(x, y + ah * 0.15, x + w / 2, y);
  g.quadraticCurveTo(x + w, y + ah * 0.15, x + w, y + ah);
  g.lineTo(x + w, y + h); g.closePath();
}
function lattice(g, x, y, w, h, hole, wood) {
  g.fillStyle = wood; g.fillRect(x, y, w, h);
  const n = 6, cw = (w - 6) / n, ch = (h - 6) / Math.round(n * h / w);
  for (let i = 0; i < n; i++) for (let j = 0; j * ch < h - 8; j++) {
    g.fillStyle = hole; g.beginPath(); g.arc(x + 3 + cw * (i + 0.5), y + 3 + ch * (j + 0.5), Math.min(cw, ch) * 0.28, 0, Math.PI * 2); g.fill();
  }
}
const SHOP_GOODS = ['#ff5a3c', '#3fd07a', '#4aa3ff', '#ffc23d', '#ff7ad1', '#ffe08a', '#e07b39'];
function cairoFacade(style) {
  const [c1, m] = cnv(FW, FH), [c2, e] = cnv(FW, FH);
  m.fillStyle = '#ffffff'; m.fillRect(0, 0, FW, FH);
  e.fillStyle = '#000'; e.fillRect(0, 0, FW, FH);
  if (style === 'plaster') { // old painted plaster: stains, patches, cracks
    for (let i = 0; i < 26; i++) { m.fillStyle = `rgba(110,80,50,${0.05 + rng() * 0.08})`; m.beginPath(); m.ellipse(rng() * FW, rng() * FH, 20 + rng() * 90, 10 + rng() * 50, rng() * 3, 0, Math.PI * 2); m.fill(); }
    m.strokeStyle = 'rgba(30,27,38,.35)'; m.lineWidth = 1.5;
    for (let i = 0; i < 14; i++) { let x = rng() * FW, y = rng() * FH; m.beginPath(); m.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (rng() - 0.5) * 30; y += rng() * 26; m.lineTo(x, y); } m.stroke(); }
  } else { // cut sandstone courses (+ red-ochre ablaq stripes)
    for (let y = 0, row = 0; y < FH; y += 24, row++) {
      if (style === 'ablaq' && row % 2) { m.fillStyle = 'rgba(165,80,45,.32)'; m.fillRect(0, y, FW, 24); }
      m.fillStyle = 'rgba(95,65,35,.2)'; m.fillRect(0, y, FW, 2);
      for (let x = row % 2 ? 0 : 40; x < FW; x += 80) m.fillRect(x, y, 2, 24);
    }
  }
  grain(m, FW, FH, 5200, 0.07);

  const types = { stone: [['arch', 0.6], ['mash', 0.2], ['small', 0.2]], ablaq: [['arch', 0.75], ['small', 0.25]], plaster: [['shutter', 0.7], ['arch', 0.3]], mash: [['mash', 0.7], ['shutter', 0.3]] }[style];
  const pickType = () => { let r = rng(); for (const [t, p] of types) { if ((r -= p) < 0) return t; } return types[0][0]; };
  for (let r = 0; r < 12; r++) for (let q = 0; q < 8; q++) {
    const x = q * CELL, y = r * CELL;
    if (r === 11) { // ground floor: an arched shop, open and lit, or shuttered
      const sx = x + 10, sy = y + 8, sw = 76, sh = 88;
      archPath(m, sx - 5, sy - 5, sw + 10, sh + 5); m.fillStyle = INK; m.fill();
      if (rng() < 0.62) {
        const glow = pick(['#ffb45a', '#ffc978', '#ff9f55']);
        [m, e].forEach((g) => { archPath(g, sx, sy, sw, sh); g.fillStyle = glow; g.fill(); });
        // shelves of goods + a hanging lantern
        for (let s = 0; s < 3; s++) for (let i = 0; i < 6; i++) {
          const gc = pick(SHOP_GOODS);
          [m, e].forEach((g) => { g.fillStyle = gc; g.fillRect(sx + 6 + i * 11, sy + 44 + s * 14, 8, 9); });
        }
        [m, e].forEach((g) => { g.fillStyle = INK; g.fillRect(sx + 4, sy + 56, sw - 8, 2); g.fillRect(sx + 4, sy + 70, sw - 8, 2); g.fillRect(sx + sw / 2 - 1, sy + 14, 2, 10); g.fillStyle = pick(SHOP_GOODS); g.fillRect(sx + sw / 2 - 6, sy + 24, 12, 14); });
        if (rng() < 0.4) silhouette([m, e], sx + 10, sy + 40, 34, sh - 40);
      } else {
        archPath(m, sx, sy, sw, sh); m.fillStyle = pick(['#5c6b7a', '#6d5a4a', '#4f6e6a']); m.fill();
        m.fillStyle = 'rgba(30,27,38,.45)'; for (let yy = sy + 40; yy < sy + sh; yy += 7) m.fillRect(sx + 2, yy, sw - 4, 2);
      }
      if (rng() < 0.45) { // striped awning
        for (let i = 0; i < 8; i++) { m.fillStyle = i % 2 ? '#f4ecdf' : pick(['#c8322b', '#2a6f4f', '#2a4f9e']); m.fillRect(x + 4 + i * 11, y + 2, 11, 12); }
        m.fillStyle = INK; m.fillRect(x + 4, y + 14, 88, 3);
      }
      continue;
    }
    const t = pickType(), lit = rng() < 0.42, warm = rng() < 0.88 ? pick(WARM) : pick(COOL);
    if (t === 'arch') {
      const wx = x + 27, wy = y + 14, ww = 42, wh = 66;
      archPath(m, wx - 6, wy - 6, ww + 12, wh + 10); m.fillStyle = INK; m.fill();
      if (lit) {
        [m, e].forEach((g) => { archPath(g, wx, wy, ww, wh); g.fillStyle = warm; g.fill(); });
        if (rng() < 0.32) silhouette([m, e], wx, wy + 14, ww, wh - 14);
      } else { archPath(m, wx, wy, ww, wh); m.fillStyle = rng() < 0.5 ? '#2b3854' : '#24304a'; m.fill(); }
      [m, e].forEach((g) => { g.fillStyle = INK; g.fillRect(wx + ww / 2 - 1.5, wy + 8, 3, wh - 8); g.fillRect(wx, wy + wh * 0.55, ww, 3); });
      m.fillStyle = INK; m.fillRect(wx - 9, wy + wh + 3, ww + 18, 6); // sill
    } else if (t === 'mash') { // wooden mashrabiya screen, light leaking through the lattice
      const wx = x + 19, wy = y + 12, ww = 58, wh = 72;
      m.fillStyle = INK; m.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      lattice(m, wx, wy, ww, wh, lit ? warm : '#2a1c14', '#7a4a2a');
      if (lit) lattice(e, wx, wy, ww, wh, warm, '#000');
      m.fillStyle = '#5b351d'; m.fillRect(wx - 8, wy - 9, ww + 16, 7); m.fillRect(wx - 8, wy + wh + 2, ww + 16, 7);
    } else if (t === 'shutter') { // painted wooden shutters, sometimes one open
      const wx = x + 26, wy = y + 16, ww = 44, wh = 62, sc = pick(['#2f7d78', '#4f7a3a', '#3d6ea8', '#8a4b2c']);
      m.fillStyle = INK; m.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      const open = lit && rng() < 0.7;
      if (open) [m, e].forEach((g) => { g.fillStyle = warm; g.fillRect(wx, wy, ww, wh); });
      else { m.fillStyle = '#24304a'; m.fillRect(wx, wy, ww, wh); }
      const leaf = (lx) => { m.fillStyle = sc; m.fillRect(lx, wy, ww / 2 - 1, wh); m.fillStyle = 'rgba(30,27,38,.4)'; for (let yy = wy + 5; yy < wy + wh; yy += 6) m.fillRect(lx + 3, yy, ww / 2 - 7, 2); };
      if (open) { leaf(wx - ww / 2 - 4); } else { leaf(wx); leaf(wx + ww / 2 + 1); }
      m.fillStyle = INK; m.fillRect(wx - 8, wy + wh + 3, ww + 16, 5);
    } else { // small qamariya vent window
      const wx = x + 36, wy = y + 30, ww = 24, wh = 24;
      m.fillStyle = INK; m.beginPath(); m.arc(wx + ww / 2, wy + wh / 2, 16, 0, Math.PI * 2); m.fill();
      [m, e].forEach((g, i) => { if (i && !lit) return; g.fillStyle = lit ? warm : '#24304a'; g.beginPath(); g.arc(wx + ww / 2, wy + wh / 2, 11, 0, Math.PI * 2); g.fill(); g.fillStyle = INK; g.fillRect(wx + ww / 2 - 1, wy + 1, 2, wh - 2); g.fillRect(wx + 1, wy + wh / 2 - 1, ww - 2, 2); });
    }
  }
  const map = tex(c1), emis = tex(c2);
  [map, emis].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  return { map, emis, style };
}
const FACADES = ['stone', 'ablaq', 'plaster', 'mash', 'stone', 'ablaq'].map(cairoFacade);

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

function streetTexture() { // cobbled setts with stone kerbs
  const [c, g] = cnv(1024, 160);
  g.fillStyle = '#2c2a2e'; g.fillRect(0, 0, 1024, 160);
  const stones = ['#9a8d7c', '#a8987f', '#8f8475', '#b09d83', '#9c8f80', '#87796a'];
  for (let y = 16, row = 0; y < 144; y += 13, row++) for (let x = (row % 2 ? -10 : 0) + rng() * 4; x < 1024; x += 17 + rng() * 8) {
    g.fillStyle = pick(stones); g.beginPath(); g.roundRect(x + 1.5, y + 1.5 + (rng() - 0.5) * 1.5, 14 + rng() * 6, 9.5, 4); g.fill();
  }
  grain(g, 1024, 160, 3000, 0.12);
  g.fillStyle = '#cdbd9c'; g.fillRect(0, 0, 1024, 14); g.fillRect(0, 146, 1024, 14);
  g.fillStyle = INK; g.fillRect(0, 13, 1024, 3); g.fillRect(0, 144, 1024, 3);
  for (let x = 0; x < 1024; x += 64) { g.fillRect(x, 0, 2, 14); g.fillRect(x + 32, 146, 2, 14); }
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
    let h1 = r === 0 ? 2.8 + rng() * 2.6 : 2.3 + rng() * 2.0;
    if (k.w >= 1.75) h1 = 2.2 + rng() * 1.0;
    if (park) h1 = 0.08;
    const key = {
      ...k, r, park,
      x0, z0, w0: k.w - 0.12, d0: r === 0 ? 0.66 : 0.88, h0: r === 0 ? 0.3 : 0.42,
      x1: x0 * SPREAD_X, z1: (r - 2.5) * PITCH_Z + (rng() - 0.5) * 0.14, w1: k.w * SPREAD_X - 0.4, d1: BLOCK_D, h1,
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

// landmark hosts, picked before materials so their facades fit their final height
const free = (q) => !q.park && !q.app && q.catIdx === undefined && !q.host;
const nearest = (row, x) => keys.filter((q) => q.r === row && free(q)).sort((a, b) => Math.abs(a.x1 - x) - Math.abs(b.x1 - x))[0];
const islamK = CATEGORIES.slice(0, STREETS).findIndex((c) => c.id === 'islam');
const mosqueHost = islamK >= 0 ? nearest(4 - islamK, 0) : null;
if (mosqueHost) { mosqueHost.host = 'mosque'; mosqueHost.h1 = 1.6; }
const minaretHosts = [[0, -5.2], [1, 6.2], [2, -7.6], [3, 3.6]].map(([r, x]) => nearest(r, x)).filter(Boolean);
minaretHosts.forEach((h) => { h.host = 'minaret'; h.h1 = 1.9 + rng() * 0.3; });
keys.forEach((k) => { k.crest = !k.park && (k.host || rng() < 0.5); });

for (const key of keys) {
  const fac = pick(FACADES);
  if (!key.accent && key.catIdx === undefined && !key.park) key.city = pick(fac.style === 'plaster' ? PLASTER : SANDS);
  if (key.accent) key.city = col(key.accent.bg).lerp(pick(SANDS), 0.6);
  const ox = Math.floor(rng() * 8) / 8, oy = 0; // oy = 0 keeps the shop row on the ground floor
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
  for (let x = -cityW / 2 + 0.6, j = 0; x < cityW / 2; x += 1.55, j++) lampPos.push(new THREE.Vector3(x, 0, z + (j % 2 ? 0.56 : -0.56)));
}
const poleGeo = new THREE.CylinderGeometry(0.022, 0.028, 1, 6); poleGeo.translate(0, 0.5, 0);
const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshBasicMaterial({ color: INK }), lampPos.length);
lampPos.forEach((p, i) => poles.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, 0, p.z)));
const lampsGroup = new THREE.Group(); lampsGroup.add(poles); scene.add(lampsGroup);
// ───────────────────────── old Cairo: rooftops, landmarks, street life
const dummy = new THREE.Object3D();
const SAND = toon({ color: '#e6cfa2' }), SAND_D = toon({ color: '#cfb083' });
const GOLD = new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false });
function piece(geo, mat, y, parent, ol = 0.06) { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; if (ol) outline(m, ol); parent.add(m); return m; }

// Mamluk minaret: square base, octagonal shafts, lit balconies, bulb and finial
function minaret(s = 1) {
  const g = new THREE.Group();
  piece(new THREE.BoxGeometry(0.34, 0.5, 0.34), SAND, 0.25, g);
  piece(new THREE.CylinderGeometry(0.15, 0.17, 0.55, 8), SAND_D, 0.775, g);
  piece(new THREE.CylinderGeometry(0.22, 0.19, 0.05, 8), SAND, 1.07, g);
  piece(new THREE.CylinderGeometry(0.12, 0.13, 0.42, 8), SAND, 1.31, g);
  piece(new THREE.CylinderGeometry(0.18, 0.15, 0.04, 8), SAND, 1.54, g);
  piece(new THREE.CylinderGeometry(0.08, 0.09, 0.22, 8), SAND_D, 1.67, g);
  piece(new THREE.SphereGeometry(0.1, 16, 12), SAND, 1.86, g).scale.set(1, 1.35, 1);
  piece(new THREE.ConeGeometry(0.018, 0.16, 6), GOLD, 2.06, g, 0);
  [1.1, 1.56].forEach((y, i) => { const ring = new THREE.Mesh(new THREE.TorusGeometry(i ? 0.17 : 0.21, 0.012, 6, 28), GOLD); ring.rotation.x = Math.PI / 2; ring.position.y = y; g.add(ring); });
  g.scale.setScalar(s); return g;
}
function dome(r = 0.38) {
  const g = new THREE.Group();
  piece(new THREE.CylinderGeometry(r * 0.95, r, 0.24, 24), SAND_D, 0.12, g);
  piece(new THREE.SphereGeometry(r, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), SAND, 0.24, g).scale.set(1, 1.15, 1);
  piece(new THREE.SphereGeometry(0.035, 10, 8), GOLD, 0.24 + r * 1.15 + 0.03, g, 0);
  return g;
}
const landmarks = [];
if (mosqueHost) { const g = new THREE.Group(); g.add(dome(0.42)); const mn = minaret(1.7); mn.position.set(mosqueHost.w1 / 2 - 0.2, 0, -0.32); g.add(mn); scene.add(g); landmarks.push({ g, host: mosqueHost }); }
minaretHosts.forEach((h, i) => { const g = new THREE.Group(); g.add(i % 2 ? minaret(1.5) : dome(0.34)); if (i % 2 === 0) { const mn = minaret(1.25); mn.position.set(h.w1 / 2 - 0.18, 0, 0.3); g.add(mn); } scene.add(g); landmarks.push({ g, host: h }); });

// crenellated parapets (Mamluk cresting) — one instanced mesh for the whole city
const merlonGeo = mergeGeometries([
  new THREE.BoxGeometry(0.12, 0.08, 0.05).translate(0, 0.04, 0),
  new THREE.BoxGeometry(0.08, 0.05, 0.05).translate(0, 0.105, 0),
  new THREE.ConeGeometry(0.035, 0.07, 4).rotateY(Math.PI / 4).translate(0, 0.165, 0),
]);
const crestSlots = [];
for (const k of keys) {
  if (!k.crest) continue;
  for (let x = -k.w1 / 2 + 0.08; x <= k.w1 / 2 - 0.08; x += 0.17) [-1, 1].forEach((s) => crestSlots.push({ k, lx: x, lz: s * (k.d1 / 2 - 0.03), ry: 0 }));
  for (let z = -k.d1 / 2 + 0.2; z <= k.d1 / 2 - 0.2; z += 0.17) [-1, 1].forEach((s) => crestSlots.push({ k, lx: s * (k.w1 / 2 - 0.03), lz: z, ry: Math.PI / 2 }));
}
const crest = new THREE.InstancedMesh(merlonGeo, SAND, crestSlots.length);
const crestHull = new THREE.InstancedMesh(merlonGeo.clone().scale(1.35, 1.18, 1.7), INK_MAT, crestSlots.length);
crest.castShadow = true; crest.frustumCulled = crestHull.frustumCulled = false;
scene.add(crest, crestHull);

// projecting mashrabiya balconies on the street side
const latTex = (() => { const [c, g] = cnv(128, 128); lattice(g, 0, 0, 128, 128, '#ffcf7a', '#7a4a2a'); g.strokeStyle = INK; g.lineWidth = 8; g.strokeRect(0, 0, 128, 128); return tex(c); })();
const latEmis = (() => { const [c, g] = cnv(128, 128); lattice(g, 0, 0, 128, 128, '#ffcf7a', '#000'); return tex(c); })();
const balcMat = toon({ map: latTex, emissive: 0xffffff, emissiveMap: latEmis, emissiveIntensity: 0 });
const balcGeo = new THREE.BoxGeometry(0.34, 0.3, 0.14);
const balcSlots = [];
for (const k of keys) {
  if (k.park || k.host || rng() > 0.45) continue;
  const sides = [k.r > 0 ? -1 : 0, k.r < 5 ? 1 : 0].filter(Boolean);
  const side = pick(sides), floors = Math.round(k.h1 * 2.5);
  const n = k.w1 > 1.4 ? 2 : 1;
  for (let i = 0; i < n; i++) balcSlots.push({ k, side, lx: n > 1 ? (i - 0.5) * k.w1 * 0.5 : (rng() - 0.5) * (k.w1 - 0.5), fy: (1 + Math.floor(rng() * Math.max(1, floors - 2)) + 0.45) / floors });
}
const balc = new THREE.InstancedMesh(balcGeo, balcMat, balcSlots.length);
const balcHull = new THREE.InstancedMesh(balcGeo.clone().scale(1.12, 1.12, 1.25), INK_MAT, balcSlots.length);
balc.castShadow = true; balc.frustumCulled = balcHull.frustumCulled = false;
scene.add(balc, balcHull);

// above each street: strings of bulbs, swinging fanous lanterns and khayamiya bunting
const decoGroup = new THREE.Group(); scene.add(decoGroup);
const cablePts = [], bulbPts = [], lanternSlots = [], flagSlots = [];
const HALF = (PITCH_Z - BLOCK_D) / 2 + 0.05;
for (let k = 0; k < 5; k++) {
  const zc = streetZ(k);
  for (let x = -cityW / 2 + 0.7, i = 0; x < cityW / 2 - 0.4; x += 0.95 + rng() * 0.3, i++) {
    const y0 = 2.05 + rng() * 0.3, sag = 0.12 + rng() * 0.1, skew = (rng() - 0.5) * 0.5;
    const at = (f) => { const z = zc - HALF + f * 2 * HALF; return new THREE.Vector3(x + skew * (f - 0.5), y0 - sag * (1 - (2 * f - 1) ** 2), z); };
    for (let s = 0; s < 10; s++) cablePts.push(at(s / 10), at((s + 1) / 10));
    const kind = i % 3;
    if (kind === 0) for (let s = 1; s < 8; s++) bulbPts.push(at(s / 8).add(new THREE.Vector3(0, -0.02, 0)));
    if (kind === 1) lanternSlots.push({ p: at(0.5), c: pick(['#ff5a3c', '#3fd07a', '#4aa3ff', '#ffc23d', '#ff7ad1', '#ffe08a']), ph: rng() * 6 });
    if (kind === 1 && rng() < 0.6) lanternSlots.push({ p: at(0.22), c: pick(['#ffc23d', '#ff5a3c', '#3fd07a']), ph: rng() * 6, s: 0.75 });
    if (kind === 2) for (let s = 1; s < 8; s++) flagSlots.push({ p: at(s / 8), c: ['#c8322b', '#2a4f9e', '#e8b23a', '#2a8a5f'][(s + i) % 4] });
  }
}
const cableMat = new THREE.LineBasicMaterial({ color: INK, transparent: true });
decoGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cablePts), cableMat));
const bulbMat = new THREE.PointsMaterial({ map: GLOW, color: '#ffd48a', size: 0.13, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
decoGroup.add(new THREE.Points(new THREE.BufferGeometry().setFromPoints(bulbPts), bulbMat));
// fanous lantern, pivot at the top so it can swing
const fanousGeo = mergeGeometries([
  new THREE.CylinderGeometry(0.012, 0.012, 0.06, 4).translate(0, -0.03, 0),
  new THREE.ConeGeometry(0.075, 0.07, 6).translate(0, -0.095, 0),
  new THREE.CylinderGeometry(0.06, 0.045, 0.13, 6).translate(0, -0.195, 0),
  new THREE.ConeGeometry(0.045, 0.06, 6).rotateX(Math.PI).translate(0, -0.29, 0),
]);
const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true });
const lanterns = new THREE.InstancedMesh(fanousGeo, lanternMat, lanternSlots.length);
const lanternHull = new THREE.InstancedMesh(fanousGeo.clone().scale(1.3, 1.08, 1.3), INK_MAT, lanternSlots.length);
lanternSlots.forEach((l, i) => lanterns.setColorAt(i, col(l.c).multiplyScalar(1.25)));
lanterns.frustumCulled = lanternHull.frustumCulled = false;
decoGroup.add(lanterns, lanternHull);
// khayamiya pennants: a tinted triangle with a printed tent-fabric pattern
const flagTex = (() => {
  const [c, g] = cnv(128, 128);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,.0)';
  g.fillStyle = 'rgba(30,27,38,.35)'; g.fillRect(0, 0, 128, 10);
  g.fillStyle = '#f6e7c4'; g.beginPath(); g.arc(64, 40, 18, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(30,27,38,.5)'; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.beginPath(); g.arc(64 + Math.cos(a) * 12, 40 + Math.sin(a) * 12, 3, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#f6e7c4'; for (let i = 0; i < 8; i++) g.fillRect(4 + i * 16, 14, 8, 4);
  return tex(c);
})();
const flagGeo = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.075, 0), new THREE.Vector2(0.075, 0), new THREE.Vector2(0, -0.15)]));
{ const uv = flagGeo.attributes.uv; const p = flagGeo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 0.15 + 0.5, 1 + p.getY(i) / 0.15); }
flagGeo.rotateY(Math.PI / 2);
const flagMat = new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide, transparent: true });
const flags = new THREE.InstancedMesh(flagGeo, flagMat, flagSlots.length);
flagSlots.forEach((f, i) => { dummy.position.copy(f.p); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); flags.setMatrixAt(i, dummy.matrix); flags.setColorAt(i, col(f.c)); });
flags.frustumCulled = false;
decoGroup.add(flags);

// bollards along the kerbs
const bollardPos = [];
for (let k = 0; k < 5; k++) for (let x = -cityW / 2 + 0.4; x < cityW / 2; x += 0.42) if (rng() < 0.7) [-1, 1].forEach((s) => bollardPos.push([x, streetZ(k) + s * (HALF - 0.12)]));
const bollardGeo = mergeGeometries([new THREE.CylinderGeometry(0.022, 0.026, 0.14, 6).translate(0, 0.07, 0), new THREE.SphereGeometry(0.026, 8, 6).translate(0, 0.14, 0)]);
const bollards = new THREE.InstancedMesh(bollardGeo, toon({ color: '#8a3324' }), bollardPos.length);
bollardPos.forEach(([x, z], i) => bollards.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, z)));
bollards.castShadow = true;

let lastCityT = -1;
function updateCairo(T, time) {
  const s = smooth(0.7, 1, T), sb = smooth(0.74, 1, T);
  if (Math.abs(T - lastCityT) > 1e-5) {
    lastCityT = T;
    crest.visible = crestHull.visible = s > 0.01;
    if (crest.visible) {
      crestSlots.forEach((c, i) => { const k = c.k; dummy.position.set(k.cur.x + c.lx * k.cur.w / k.w1, k.cur.h, k.cur.z + c.lz * k.cur.d / k.d1); dummy.rotation.set(0, c.ry, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); crest.setMatrixAt(i, dummy.matrix); crestHull.setMatrixAt(i, dummy.matrix); });
      crest.instanceMatrix.needsUpdate = crestHull.instanceMatrix.needsUpdate = true;
    }
    balc.visible = balcHull.visible = sb > 0.01;
    if (balc.visible) {
      balcSlots.forEach((b, i) => { const k = b.k; dummy.position.set(k.cur.x + b.lx * k.cur.w / k.w1, b.fy * k.cur.h, k.cur.z + b.side * (k.cur.d / 2 + 0.07)); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(sb); dummy.updateMatrix(); balc.setMatrixAt(i, dummy.matrix); balcHull.setMatrixAt(i, dummy.matrix); });
      balc.instanceMatrix.needsUpdate = balcHull.instanceMatrix.needsUpdate = true;
    }
    for (const l of landmarks) { const hc = l.host.cur, ms = smooth(0.65, 1, T); l.g.position.set(hc.x, hc.h, hc.z); l.g.scale.setScalar(Math.max(0.001, ms)); l.g.visible = ms > 0.01; }
  }
  balcMat.emissiveIntensity = 0.9 * smooth(0.6, 1, T);
  const sd = smooth(0.82, 1, T);
  decoGroup.visible = sd > 0.01;
  cableMat.opacity = bulbMat.opacity = lanternMat.opacity = flagMat.opacity = sd;
  if (decoGroup.visible) {
    lanternSlots.forEach((l, i) => { dummy.position.copy(l.p); dummy.rotation.set(Math.cos(time * 1.1 + l.ph) * 0.07, 0, Math.sin(time * 1.4 + l.ph) * 0.13); dummy.scale.setScalar(l.s || 1); dummy.updateMatrix(); lanterns.setMatrixAt(i, dummy.matrix); lanternHull.setMatrixAt(i, dummy.matrix); });
    lanterns.instanceMatrix.needsUpdate = lanternHull.instanceMatrix.needsUpdate = true;
  }
}
lampsGroup.add(bollards);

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
moon.scale.setScalar(4.5);
const MOON_DIR = new THREE.Vector3(14, 13, -70).normalize();
scene.add(moon);

// ───────────────────────── the opening: a lit window in a tall building, the room behind it
// Scale: the keyboard is 15 units wide (≈45 cm), so 1 unit ≈ 3 cm.
const DESK_Y = -0.45;
const WIN = { x0: -18, x1: 18, y0: 3, y1: 33 };           // the window opening, in the wall at z = -16..-20
const room = new THREE.Group(); scene.add(room);           // everything inside (hidden once we dive)
const outside = new THREE.Group(); scene.add(outside);     // facade + skyline
const lineMat = new THREE.LineBasicMaterial({ color: INK });
const edges = (m) => { m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), lineMat)); return m; };
function box(w, h, d, mat, x, y, z, parent = room, line = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  if (line) edges(m); parent.add(m); return m;
}
// a wall from (x0,y0) to (x1,y1) with the window hole cut out, as four boxes
function wallWithHole(x0, x1, y0, y1, zc, depth, mat, parent) {
  box(WIN.x0 - x0, y1 - y0, depth, mat, (x0 + WIN.x0) / 2, (y0 + y1) / 2, zc, parent);
  box(x1 - WIN.x1, y1 - y0, depth, mat, (WIN.x1 + x1) / 2, (y0 + y1) / 2, zc, parent);
  box(WIN.x1 - WIN.x0, WIN.y0 - y0, depth, mat, 0, (y0 + WIN.y0) / 2, zc, parent);
  box(WIN.x1 - WIN.x0, y1 - WIN.y1, depth, mat, 0, (WIN.y1 + y1) / 2, zc, parent);
}

// room shell
const roomWall = toon({ color: '#2d4b52', emissive: '#ff9a3c', emissiveIntensity: 0 }), roomFloor = toon({ color: '#25323a', emissive: '#c8641e', emissiveIntensity: 0 });
wallWithHole(-40, 40, -26, 46, -16.5, 1, roomWall, room);
box(1, 72, 56, roomWall, -40.5, 10, 12);
box(1, 72, 56, roomWall, 40.5, 10, 12);
box(82, 1, 56, roomFloor, 0, -26.5, 12);
box(82, 1, 56, toon({ color: '#22343a' }), 0, 46.5, 12);
// the back wall glows orange: from the street the window reads as warm light
const backWall = toon({ color: '#2a4249', emissive: '#e07a24', emissiveIntensity: 0.9 });
box(82, 72, 1, backWall, 0, 10, 40.5);

// the desk, pushed against the window
const deskMat = toon({ color: '#3d5a66' });
box(76, 1.6, 25, deskMat, 0, DESK_Y - 0.8, -3.5);
[[-35, -14], [35, -14], [-35, 7], [35, 7]].forEach(([x, z]) => box(1.6, 24, 1.6, deskMat, x, -14, z));

// window frame, sill, open casements
const frameMat = toon({ color: '#d9e1dc' });
box(WIN.x1 - WIN.x0 + 3, 1.2, 1.4, frameMat, 0, WIN.y1 + 0.6, -16.2);
box(WIN.x1 - WIN.x0 + 6, 1.4, 4, frameMat, 0, WIN.y0 - 0.2, -14.6);
box(1.2, WIN.y1 - WIN.y0, 1.4, frameMat, WIN.x0 - 0.6, (WIN.y0 + WIN.y1) / 2, -16.2);
box(1.2, WIN.y1 - WIN.y0, 1.4, frameMat, WIN.x1 + 0.6, (WIN.y0 + WIN.y1) / 2, -16.2);
const glass = new THREE.MeshBasicMaterial({ color: '#9fe8d8', transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
[-1, 1].forEach((s) => {
  const g = new THREE.Group(); g.position.set(s * WIN.x1, 0, -16.2); g.rotation.y = s * 1.05;
  const W = 17.6, H = WIN.y1 - WIN.y0, cx = -s * W / 2, cy = (WIN.y0 + WIN.y1) / 2;
  box(W, 0.8, 0.8, frameMat, cx, WIN.y0 + 0.4, 0, g); box(W, 0.8, 0.8, frameMat, cx, WIN.y1 - 0.4, 0, g);
  box(0.8, H, 0.8, frameMat, cx - W / 2 + 0.4, cy, 0, g); box(0.8, H, 0.8, frameMat, cx + W / 2 - 0.4, cy, 0, g);
  box(W, 0.5, 0.5, frameMat, cx, cy, 0, g);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(W, H), glass); pane.position.set(cx, cy, 0); g.add(pane);
  room.add(g);
});

// things on the desk
const screenTex = (() => {
  const [c, g] = cnv(512, 400);
  g.fillStyle = '#0f2a2e'; g.fillRect(0, 0, 512, 400);
  for (let i = 0; i < 15; i++) { g.fillStyle = pick(['#6ff2c6', '#ff7ab0', '#ffd98a', '#9fd8ff']); g.fillRect(28 + (i % 3) * 18, 30 + i * 22, 60 + rng() * 260, 8); }
  g.fillStyle = '#ffd400'; g.font = '700 70px "Reem Kufi"'; g.textAlign = 'right'; g.fillText('حارات', 484, 370);
  g.fillStyle = 'rgba(255,255,255,.06)'; for (let y = 0; y < 400; y += 4) g.fillRect(0, y, 512, 1);
  return tex(c);
})();
const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
const shell = toon({ color: '#c9c3b4' }), darkBox = toon({ color: '#2e3440' });
// CRT monitor on the left
box(5, 1.2, 4, shell, -22, DESK_Y + 0.6, -9);
const crt = box(14, 11, 10, shell, -22, DESK_Y + 6.7, -9);
const scr = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 8.6), screenMat); scr.position.set(-22, DESK_Y + 6.9, -3.95); room.add(scr);
// radio / amp on the right with orange knobs
box(15, 9, 8, darkBox, 22, DESK_Y + 4.5, -10);
[-4, 0, 4].forEach((dx) => { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.8, 16), toon({ color: '#ff7a3c' })); k.rotation.x = Math.PI / 2; k.position.set(22 + dx, DESK_Y + 2.6, -5.8); edges(k); room.add(k); });
const amp = new THREE.Mesh(new THREE.PlaneGeometry(11, 3), new THREE.MeshBasicMaterial({ color: '#ff5f6b', toneMapped: false })); amp.position.set(22, DESK_Y + 6.4, -5.95); room.add(amp);
// red mug
const mug = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.5, 3.4, 24), toon({ color: '#c8402f' })); mug.position.set(-12, DESK_Y + 1.7, -12); edges(mug); room.add(mug);
const handle = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.28, 8, 16), toon({ color: '#c8402f' })); handle.position.set(-10.1, DESK_Y + 1.8, -12); room.add(handle);
const coffee = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24), toon({ color: '#2a1410' })); coffee.rotation.x = -Math.PI / 2; coffee.position.set(-12, DESK_Y + 3.3, -12); room.add(coffee);
// a bowl of noodles with chopsticks
const bowl = new THREE.Mesh(new THREE.SphereGeometry(2.8, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), toon({ color: '#2b2033', side: THREE.DoubleSide })); bowl.position.set(11, DESK_Y + 2.7, -7.5); room.add(bowl);
const noodles = new THREE.Mesh(new THREE.CircleGeometry(2.5, 24), toon({ color: '#e8c46a' })); noodles.rotation.x = -Math.PI / 2; noodles.position.set(11, DESK_Y + 2.3, -7.5); room.add(noodles);
[-0.4, 0.4].forEach((d) => { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 8, 6), toon({ color: '#d6b98a' })); st.position.set(11.5 + d, DESK_Y + 4.5, -7); st.rotation.set(0.5, 0, -0.4); room.add(st); });
// desk lamp
const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.4, 0.8, 20), darkBox); lampBase.position.set(-31, DESK_Y + 0.4, -9); edges(lampBase); room.add(lampBase);
const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 11, 8), darkBox); arm1.position.set(-30, DESK_Y + 5.5, -10.5); arm1.rotation.x = -0.3; room.add(arm1);
const shade = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3.4, 20, 1, true), toon({ color: '#2f7d78', side: THREE.DoubleSide })); shade.position.set(-28, DESK_Y + 10.5, -9.5); shade.rotation.z = -0.9; edges(shade); room.add(shade);
const bulb = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff1c4', toneMapped: false })); bulb.position.set(-27.2, DESK_Y + 9.7, -9.5); room.add(bulb);
// hanging mint globe + cables along the ceiling
const globe = new THREE.Mesh(new THREE.SphereGeometry(3.6, 24, 16), new THREE.MeshBasicMaterial({ color: '#86f2cf', toneMapped: false })); globe.position.set(-8, 34, -4); room.add(globe);
const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9, 6), new THREE.MeshBasicMaterial({ color: INK })); cord.position.set(-8, 41.5, -4); room.add(cord);
[['#1e1b26', 0.35], ['#d0436a', 0.3], ['#1e1b26', 0.45], ['#2f7d78', 0.3]].forEach(([c, r], i) => {
  const pts = [new THREE.Vector3(-40, 44 - i, -12 + i * 6), new THREE.Vector3(-10, 40 - i * 1.5, -8 + i * 5), new THREE.Vector3(15, 43 - i, -2 + i * 4), new THREE.Vector3(40, 41 + i * 0.5, -10 + i * 7)];
  room.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, r, 6), new THREE.MeshBasicMaterial({ color: c })));
});
// a plant on the sill
const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.2, 2.6, 12), toon({ color: '#c8643c' })); pot.position.set(14, WIN.y0 + 1.6, -14.8); edges(pot); room.add(pot);
for (let i = 0; i < 6; i++) { const lf = new THREE.Mesh(new THREE.ConeGeometry(0.7, 4 + rng() * 2, 5), toon({ color: i % 2 ? '#3f8f6b' : '#5aa77d' })); lf.position.set(14 + (rng() - 0.5) * 2, WIN.y0 + 4.6, -14.8 + (rng() - 0.5) * 1.5); lf.rotation.set((rng() - 0.5) * 0.8, 0, (rng() - 0.5) * 0.9); room.add(lf); }
// a neon sign on the wall
const neonTex = (() => {
  const [c, g] = cnv(640, 260); g.textAlign = 'center';
  g.shadowColor = '#5ff2d0'; g.shadowBlur = 28; g.fillStyle = '#c9fff0'; g.font = '700 150px "Reem Kufi"'; g.fillText('حارات', 320, 170);
  g.shadowColor = '#ff5fa0'; g.fillStyle = '#ffd0e4'; g.font = '900 54px "Big Shoulders Display"'; g.fillText('7ARAT', 320, 238);
  return tex(c);
})();
const neon = new THREE.Mesh(new THREE.PlaneGeometry(15, 6.1), new THREE.MeshBasicMaterial({ map: neonTex, transparent: true, toneMapped: false })); neon.position.set(29, 30, -15.9); room.add(neon);
const roomLight = new THREE.PointLight('#ffc98a', 2.2, 120, 1); roomLight.position.set(-6, 30, 10); room.add(roomLight);

// the person at the desk: a hand-drawn figure on a card, seen from the street (gone once we take their seat)
const person = new THREE.Group(); room.add(person);
{
  const W = 600, H = 760, [c, g] = cnv(W, H), K = '#1b1622';
  g.lineJoin = g.lineCap = 'round';
  const shape = (path, fill, lw = 6) => { g.beginPath(); path(); g.fillStyle = fill; g.fill(); g.lineWidth = lw; g.strokeStyle = K; g.stroke(); };
  const rim = (path, lw = 5) => { g.beginPath(); path(); g.strokeStyle = '#ffb45c'; g.lineWidth = lw; g.stroke(); };
  // chair back
  shape(() => g.roundRect(145, 255, 310, 520, 46), '#3a2f4a');
  shape(() => g.roundRect(175, 285, 250, 470, 30), '#463a5a', 3);
  // torso in a teal hoodie, darker on the side away from the lamp
  const torso = () => { g.moveTo(160, 350); g.bezierCurveTo(215, 300, 385, 300, 440, 350); g.lineTo(468, 760); g.lineTo(132, 760); g.closePath(); };
  shape(torso, '#2f7d78');
  g.save(); g.beginPath(); torso(); g.clip();
  g.fillStyle = '#245f5c'; g.beginPath(); g.moveTo(335, 300); g.bezierCurveTo(360, 450, 330, 600, 360, 760); g.lineTo(480, 760); g.lineTo(480, 300); g.fill();
  g.strokeStyle = 'rgba(27,22,34,.35)'; g.lineWidth = 3; [[230, 470, 250, 560], [380, 480, 365, 570]].forEach(([a, b, d, e]) => { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + d) / 2 + 12, (b + e) / 2, d, e); g.stroke(); });
  g.restore();
  rim(() => { g.moveTo(163, 360); g.lineTo(140, 740); }); rim(() => { g.moveTo(437, 360); g.lineTo(460, 740); });
  // pocket
  shape(() => { g.moveTo(215, 640); g.lineTo(385, 640); g.lineTo(405, 760); g.lineTo(195, 760); g.closePath(); }, '#2a716c', 4);
  // arms reaching down to the keyboard
  [[1, 175], [-1, 425]].forEach(([s, sx]) => {
    const pts = [[sx, 375], [sx - s * 30, 555], [300 - s * 52, 690]];
    const line = () => { g.beginPath(); g.moveTo(...pts[0]); g.quadraticCurveTo(...pts[1], ...pts[2]); };
    line(); g.strokeStyle = K; g.lineWidth = 74; g.stroke();
    line(); g.strokeStyle = s > 0 ? '#2f7d78' : '#285f5d'; g.lineWidth = 62; g.stroke();
    rim(() => { g.moveTo(sx - s * 34, 400); g.quadraticCurveTo(sx - s * 66, 560, 300 - s * 70, 650); }, 4);
    shape(() => g.ellipse(300 - s * 52, 708, 30, 19, s * 0.25, 0, Math.PI * 2), '#e8a57c', 5);   // hands
    g.strokeStyle = K; g.lineWidth = 2.5; for (let f = -1; f <= 1; f++) { g.beginPath(); g.moveTo(300 - s * 52 + f * 11, 712); g.lineTo(300 - s * 52 + f * 12, 726); g.stroke(); }
    shape(() => g.roundRect(300 - s * 52 - 30, 672, 60, 22, 8), '#3b908a', 4);                      // cuffs
  });
  // neck, hood, drawstrings
  shape(() => { g.moveTo(208, 345); g.quadraticCurveTo(300, 290, 392, 345); g.quadraticCurveTo(300, 392, 208, 345); }, '#3b908a');
  shape(() => { g.moveTo(272, 272); g.lineTo(272, 336); g.quadraticCurveTo(300, 352, 328, 336); g.lineTo(328, 272); }, '#c98463', 5);
  g.strokeStyle = '#efe7d2'; g.lineWidth = 4; [[282, 372, 276, 440], [318, 372, 324, 440]].forEach(([a, b, d, e]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); });
  // head, tilted down toward the keys
  shape(() => g.arc(300, 98, 32, 0, Math.PI * 2), '#2a1f33');                                         // bun
  shape(() => g.ellipse(300, 205, 72, 84, 0, 0, Math.PI * 2), '#f2bb8f');
  g.fillStyle = 'rgba(201,120,90,.45)'; g.beginPath(); g.ellipse(300, 160, 70, 34, 0, 0, Math.PI); g.fill();      // shadow under the fringe
  g.fillStyle = 'rgba(134,242,207,.16)'; g.beginPath(); g.ellipse(300, 262, 62, 30, 0, 0, Math.PI * 2); g.fill(); // screen glow
  shape(() => { g.moveTo(222, 222); g.bezierCurveTo(205, 90, 395, 90, 378, 222); g.lineTo(362, 168); g.lineTo(338, 186); g.lineTo(318, 160); g.lineTo(292, 184); g.lineTo(268, 158); g.lineTo(246, 182); g.lineTo(236, 166); g.closePath(); }, '#2a1f33');
  g.strokeStyle = '#4b3b5e'; g.lineWidth = 5; g.beginPath(); g.arc(300, 205, 74, Math.PI * 1.15, Math.PI * 1.4); g.stroke();
  rim(() => g.arc(300, 200, 90, Math.PI * 0.95, Math.PI * 1.3), 6); rim(() => g.arc(300, 200, 90, Math.PI * 1.7, Math.PI * 2.05), 6);
  // headphones
  g.strokeStyle = K; g.lineWidth = 14; g.beginPath(); g.arc(300, 196, 86, Math.PI * 1.02, Math.PI * 1.98); g.stroke();
  g.strokeStyle = '#ff6b5e'; g.lineWidth = 7; g.stroke();
  shape(() => g.roundRect(198, 180, 38, 72, 14), '#ff6b5e', 5); shape(() => g.roundRect(364, 180, 38, 72, 14), '#d9533f', 5);
  // eyes looking down, brows, nose, mouth, blush
  g.strokeStyle = K; g.lineWidth = 5;
  [272, 328].forEach((x) => { g.beginPath(); g.arc(x, 212, 12, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); g.beginPath(); g.moveTo(x - 13, 192); g.lineTo(x + 11, 190); g.stroke(); });
  g.lineWidth = 3.5; g.beginPath(); g.moveTo(301, 226); g.lineTo(295, 244); g.lineTo(303, 246); g.stroke();
  g.beginPath(); g.arc(300, 254, 11, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
  g.fillStyle = 'rgba(232,96,96,.35)'; [258, 342].forEach((x) => { g.beginPath(); g.ellipse(x, 238, 14, 8, 0, 0, Math.PI * 2); g.fill(); });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(22, 22 * H / W), new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
  card.position.set(0, -3 + 11 * H / W, 15); card.rotation.y = Math.PI; person.add(card);
}

// outside: the facade of our building, painted on a card in front of the wall
const facadeMat = toon({ color: '#1c2842' });
wallWithHole(-110, 50, -160, 130, -18.5, 3, facadeMat, outside);
box(3, 290, 100, toon({ color: '#24345a' }), 51.5, -15, 30, outside);           // the building's side
box(42, 1.6, 9, toon({ color: '#3a4a6a' }), 0, WIN.y1 + 5, -23.5, outside).rotation.x = -0.25; // awning over our window
box(44, 1.6, 5, toon({ color: '#2b3a58' }), 0, WIN.y0 - 2, -22.5, outside);     // ledge
{
  const PX = 5, FW = 160, FH = 290, [c, g] = cnv(FW * PX, FH * PX), [ec, e] = cnv(FW * PX, FH * PX), K = '#141a2c';
  const X = (wx) => (50 - wx) * PX, Y = (wy) => (130 - wy) * PX;     // world → canvas (the card is turned to face the street)
  g.lineJoin = g.lineCap = 'round';
  e.fillStyle = '#000'; e.fillRect(0, 0, ec.width, ec.height);
  g.fillStyle = '#1f2c47'; g.fillRect(0, 0, c.width, c.height);
  // weathered concrete: blotches, floor seams, rain streaks
  for (let i = 0; i < 260; i++) { g.fillStyle = pick(['rgba(14,20,36,.25)', 'rgba(40,58,92,.22)', 'rgba(24,34,58,.3)']); g.beginPath(); g.ellipse(rng() * c.width, rng() * c.height, 10 + rng() * 60, 6 + rng() * 30, rng() * 3, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = 'rgba(10,14,26,.55)'; g.lineWidth = 3;
  for (const fy of [115, 50, -15, -80, -145]) { g.beginPath(); g.moveTo(0, Y(fy)); g.lineTo(c.width, Y(fy)); g.stroke(); }
  g.lineWidth = 2; g.strokeStyle = 'rgba(10,14,26,.3)'; for (const fx of [-100, -60, -20, 20]) { g.beginPath(); g.moveTo(X(fx), 0); g.lineTo(X(fx), c.height); g.stroke(); }
  const winAt = [];
  for (const cx of [-80, -40, 0]) for (const cy of [83, 18, -47, -112]) winAt.push([cx, cy]);
  winAt.forEach(([cx, cy]) => {
    // streak of grime below every window
    const gr = g.createLinearGradient(0, Y(cy - 15), 0, Y(cy - 55)); gr.addColorStop(0, 'rgba(8,12,22,.55)'); gr.addColorStop(1, 'rgba(8,12,22,0)');
    g.fillStyle = gr; g.fillRect(X(cx + 12), Y(cy - 15), 24 * PX, 40 * PX);
  });
  // drainpipes with clamps
  for (const px of [-58, 32]) {
    g.fillStyle = K; g.fillRect(X(px) - 9, 0, 18, c.height); g.fillStyle = '#2f4066'; g.fillRect(X(px) - 6, 0, 12, c.height);
    g.fillStyle = '#4a5d86'; g.fillRect(X(px) - 4, 0, 3, c.height);
    for (let y = 30; y < c.height; y += 160) { g.fillStyle = K; g.fillRect(X(px) - 13, y, 26, 10); }
  }
  winAt.forEach(([cx, cy]) => {
    const ours = cx === 0 && cy === 18;
    const x0 = X(cx + 15), y0 = Y(cy + 14), w = 30 * PX, h = 28 * PX;
    if (ours) return;
    const lit = rng() < 0.35;
    g.fillStyle = K; g.fillRect(x0 - 10, y0 - 10, w + 20, h + 20);                 // deep reveal
    if (lit) {
      const warm = pick(['#ffb44c', '#ffc46b', '#ff9f55']);
      [g, e].forEach((q) => { q.fillStyle = warm; q.fillRect(x0, y0, w, h); });
      // curtain, and sometimes someone at home
      g.fillStyle = pick(['#c8402f', '#2f7d78', '#e3d6b8']); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + w * 0.3, y0); g.quadraticCurveTo(x0 + w * 0.18, y0 + h * 0.6, x0 + w * 0.26, y0 + h); g.lineTo(x0, y0 + h); g.fill();
      e.fillStyle = '#000'; e.beginPath(); e.moveTo(x0, y0); e.lineTo(x0 + w * 0.3, y0); e.quadraticCurveTo(x0 + w * 0.18, y0 + h * 0.6, x0 + w * 0.26, y0 + h); e.lineTo(x0, y0 + h); e.fill();
      if (rng() < 0.6) {
        const sx = x0 + w * (0.5 + rng() * 0.25), sy = y0 + h;
        [g, e].forEach((q) => { q.fillStyle = '#2a1a1e'; q.beginPath(); q.arc(sx, sy - 70, 16, 0, Math.PI * 2); q.fill(); q.beginPath(); q.moveTo(sx - 34, sy); q.quadraticCurveTo(sx - 30, sy - 50, sx, sy - 52); q.quadraticCurveTo(sx + 30, sy - 50, sx + 34, sy); q.fill(); });
      } else { [g, e].forEach((q) => { q.fillStyle = '#3f8f6b'; q.beginPath(); q.ellipse(x0 + w * 0.7, y0 + h - 26, 18, 24, 0, 0, Math.PI * 2); q.fill(); q.fillStyle = '#c8643c'; q.fillRect(x0 + w * 0.7 - 12, y0 + h - 16, 24, 16); }); }
    } else {
      g.fillStyle = '#101a33'; g.fillRect(x0, y0, w, h);
      g.fillStyle = 'rgba(120,150,210,.18)'; g.beginPath(); g.moveTo(x0 + w * 0.15, y0 + h); g.lineTo(x0 + w * 0.45, y0); g.lineTo(x0 + w * 0.6, y0); g.lineTo(x0 + w * 0.3, y0 + h); g.fill();
      if (rng() < 0.5) { g.strokeStyle = 'rgba(160,180,220,.25)'; g.lineWidth = 2; for (let y = y0 + 6; y < y0 + h * 0.55; y += 9) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); } }
    }
    // frame and mullions in pale paint, inked
    g.strokeStyle = K; g.lineWidth = 9; g.strokeRect(x0, y0, w, h);
    g.strokeStyle = '#b9c4cc'; g.lineWidth = 5; g.strokeRect(x0, y0, w, h);
    [[x0 + w / 2, y0, x0 + w / 2, y0 + h], [x0, y0 + h * 0.62, x0 + w, y0 + h * 0.62]].forEach(([a, b, d, f]) => { g.strokeStyle = K; g.lineWidth = 8; g.beginPath(); g.moveTo(a, b); g.lineTo(d, f); g.stroke(); g.strokeStyle = '#b9c4cc'; g.lineWidth = 4; g.stroke(); });
    // sill
    g.fillStyle = '#3a4a6a'; g.fillRect(x0 - 16, y0 + h + 8, w + 32, 12); g.strokeStyle = K; g.lineWidth = 3; g.strokeRect(x0 - 16, y0 + h + 8, w + 32, 12);
    // a balcony rail on some, an AC unit on others
    if (rng() < 0.3) {
      const by = y0 + h - 60; g.strokeStyle = K; g.lineWidth = 5; g.strokeRect(x0 - 20, by, w + 40, 80);
      g.lineWidth = 3; for (let x = x0 - 10; x < x0 + w + 20; x += 16) { g.beginPath(); g.moveTo(x, by); g.lineTo(x, by + 80); g.stroke(); }
      e.fillStyle = '#000'; for (let x = x0 - 10; x < x0 + w + 20; x += 16) e.fillRect(x - 2, by, 4, 80);
    } else if (rng() < 0.7) {
      const ax = x0 + w * (rng() < 0.5 ? 0.05 : 0.55), ay = y0 + h + 30, aw = 64, ah = 40;
      g.fillStyle = '#8b95a8'; g.fillRect(ax, ay, aw, ah); g.strokeStyle = K; g.lineWidth = 4; g.strokeRect(ax, ay, aw, ah);
      g.lineWidth = 2; for (let x = ax + 6; x < ax + 34; x += 6) { g.beginPath(); g.moveTo(x, ay + 6); g.lineTo(x, ay + ah - 6); g.stroke(); }
      g.beginPath(); g.arc(ax + 48, ay + 20, 12, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(ax + 36, ay + 20); g.lineTo(ax + 60, ay + 20); g.moveTo(ax + 48, ay + 8); g.lineTo(ax + 48, ay + 32); g.stroke();
      g.strokeStyle = '#141a2c'; g.lineWidth = 2; g.beginPath(); g.moveTo(ax + 10, ay + ah); g.quadraticCurveTo(ax + 4, ay + ah + 60, ax + 20, ay + ah + 140); g.stroke(); // drip line
    }
  });
  // cables sagging across the wall
  g.strokeStyle = K; g.lineWidth = 3;
  for (let i = 0; i < 5; i++) { const y = rng() * c.height, d = 30 + rng() * 80; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(c.width / 2, y + d, c.width, y + (rng() - 0.5) * 60); g.stroke(); }
  // frame of our window, then cut the hole
  const ox0 = X(WIN.x1), oy0 = Y(WIN.y1), ow = (WIN.x1 - WIN.x0) * PX, oh = (WIN.y1 - WIN.y0) * PX;
  g.fillStyle = K; g.fillRect(ox0 - 14, oy0 - 14, ow + 28, oh + 28);
  g.globalCompositeOperation = 'destination-out'; g.fillRect(ox0 - 2, oy0 - 2, ow + 4, oh + 4); g.globalCompositeOperation = 'source-over';
  const fm = toon({ map: tex(c), emissive: 0xffffff, emissiveMap: tex(ec), transparent: true, alphaTest: 0.5 });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(FW, FH), fm);
  card.position.set(-30, -15, -20.06); card.rotation.y = Math.PI; outside.add(card);
}

// the city beyond: illustrated towers, inked edges, lit windows with frames
const TOWER_SKINS = ['#24365c', '#2c4170', '#203052', '#34497a'].map((base) => {
  const [c, g] = cnv(256, 512), [ec, e] = cnv(256, 512), K = '#111628';
  g.fillStyle = base; g.fillRect(0, 0, 256, 512); e.fillStyle = '#000'; e.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 40; i++) { g.fillStyle = pick(['rgba(10,14,28,.18)', 'rgba(70,90,140,.14)']); g.fillRect(rng() * 256, rng() * 512, 10 + rng() * 40, 20 + rng() * 80); }
  const balc = rng() < 0.5;
  for (let y = 4; y < 512; y += 16) {
    g.fillStyle = 'rgba(8,12,24,.35)'; g.fillRect(0, y + 12, 256, 2);
    for (let x = 3; x < 256; x += 16) {
      const lit = rng() < 0.3;
      g.fillStyle = K; g.fillRect(x - 1, y - 1, 12, 12);
      const col = lit ? pick(['#ffcf7a', '#ffb44c', '#ffe6b0', '#bfe0ff']) : pick(['#121b36', '#16213f']);
      g.fillStyle = col; g.fillRect(x, y, 10, 10);
      if (lit) { e.fillStyle = col; e.fillRect(x, y, 10, 10); if (rng() < 0.3) { g.fillStyle = e.fillStyle = '#2a1a1e'; g.fillRect(x + 3, y + 4, 4, 6); e.fillRect(x + 3, y + 4, 4, 6); } }
      g.fillStyle = 'rgba(200,215,230,.5)'; g.fillRect(x + 4.5, y, 1, 10);
    }
    if (balc && (y / 16) % 2 === 0) { g.fillStyle = K; g.fillRect(0, y + 11, 256, 3); }
  }
  const t = tex(c), te = tex(ec); [t, te].forEach((q) => { q.wrapS = q.wrapT = THREE.RepeatWrapping; });
  return [t, te];
});
for (let i = 0; i < 70; i++) {
  const a = rng() * Math.PI * 2, r = 230 + rng() * 480, w = 30 + rng() * 60, d = 30 + rng() * 60, h = 200 + rng() * 420;
  const [s0, s1] = pick(TOWER_SKINS), ofs = [Math.floor(rng() * 16) / 16, Math.floor(rng() * 32) / 32];
  const [t, te] = [s0.clone(), s1.clone()]; [t, te].forEach((q) => { q.repeat.set(w / 64, h / 128); q.offset.set(...ofs); q.needsUpdate = true; });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toon({ map: t, emissive: 0xffffff, emissiveMap: te }));
  m.position.set(Math.cos(a) * r, -330 + h / 2, Math.sin(a) * r); edges(m);
  // rooftop clutter: water tank or antenna, inked
  if (rng() < 0.6) { const tk = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 9, 12), toon({ color: '#3a4a6a' })); tk.position.set((rng() - 0.5) * w * 0.5, h / 2 + 4.5, (rng() - 0.5) * d * 0.5); edges(tk); m.add(tk); }
  if (rng() < 0.4) { const an = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 30, 5), new THREE.MeshBasicMaterial({ color: '#111628' })); an.position.set((rng() - 0.5) * w * 0.4, h / 2 + 15, 0); m.add(an); }
  outside.add(m);
}


// ───────────────────────── camera path (keyframes in "screens" of scroll)
const aspect = () => innerWidth / innerHeight;
const KF = [];
const kf = (u, p, t) => KF.push({ u, p: new THREE.Vector3(...p), t: new THREE.Vector3(...t) });
const INTRO = 3.6; // scroll position (in screens) where the keyboard stage begins
function buildPath() {
  KF.length = 0;
  kf(0, [52, -2, -120], [-6, 14, -20]);            // outside, looking up at the lit window
  kf(0.9, [34, 12, -62], [0, 17, -16]);
  kf(1.45, [0, 18, -26], [0, 15, 0]);             // at the window
  kf(1.95, [2, 22, -8], [2, 2, 6]);              // through it, looking down over the desk
  kf(2.55, [14, 19, 22], [-2, 11, -14]);          // swing round to the chair
  kf(3.0, [5, 17, 30], [-1, 11, -16]);            // the desk and the window, from the chair
  const m = aspect() < 0.8 ? 1.75 : aspect() < 1.2 ? 1.3 : 1.12;
  const ox = aspect() > 1.2 ? -4.4 : 0;      // wide screens: keyboard sits right of the title
  const I = INTRO;
  kf(I, [ox * 0.6, 10.5 * m, 12.8 * m], [ox, -0.6, -1.4]);
  kf(I + 1, [ox * 0.5, 9.0 * m, 11 * m], [ox * 0.8, -0.6, -1.0]);
  kf(I + 2.0, [-1.5, 4.8, 10.6], [-3, 0.8, 4.8]);
  kf(I + 2.7, [-8.8, 3.0, 9.6], [-7, 1.2, 5.6]);
  const S0 = I + 3.2;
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
document.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); goTo(el.dataset.go === 'keyboard' ? INTRO : +el.dataset.go); }));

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
  await new Promise((r) => setTimeout(r, 500));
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
let Tnow = 0, ukNow = -99;
function hitAt(x, y) {
  if (!modal.hidden) return {};
  ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  if (Tnow < 0.15 && ukNow > -0.6) return { key: ray.intersectObjects(keyMeshes, false)[0]?.object.userData.key };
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
let idleT = 0, readyAt = Infinity, typingStarted = false;
const FOG_OUT = col('#0f1736'), HEMI_OUT = col('#6577b8'), HEMI_OUT_G = col('#1a1a30');
const opening = $('#opening');
const PARK_GREEN = col('#4f8f63');
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05), time = clock.elapsedTime;
  u = reduced ? uTarget : lerp(u, uTarget, 1 - Math.exp(-dt * 5));
  const uk = u - INTRO;                          // < 0 during the opening (street → window → desk)
  ukNow = uk;
  const out = 1 - smooth(1.25, 1.6, u);         // 1 while we're still outside the building
  const T = smooth(1.15, 2.85, uk);             // keyboard → city
  const night = smooth(1.0, 2.4, uk);
  const tp = smooth(0, 0.7, T);
  Tnow = T;
  uCity.value = smooth(0.3, 0.75, T);

  // camera
  cameraAt(clamp(u, 0, PATH.END), camP, camT);
  if (uk < 1.2) { const s = 1 - smooth(0.4, 1.2, uk); camP.x += Math.sin(time * 0.25) * 0.25 * s; camP.y += Math.sin(time * 0.33) * 0.12 * s; }
  camera.position.copy(camP); camera.lookAt(camT);
  sky.position.copy(camP);

  // atmosphere
  skyU.t.value = 1;                              // it's always night outside
  scene.fog.color.lerpColors(FOG_OUT, PAL.fogB, night);
  { // hazy skyline outside, clear room, then darkness swallows the room as we dive into the keys
    let fn = lerp(90, 150, out), ff = lerp(650, 1100, out);
    const a = smooth(0, 0.35, T), b = smooth(0.4, 1, T);
    fn = lerp(lerp(fn, 5, a), 9, b); ff = lerp(lerp(ff, 24, a), 52, b);
    scene.fog.near = fn; scene.fog.far = ff;
  }
  hemi.color.lerpColors(PAL.hemiSkyA, PAL.hemiSkyB, night).lerp(HEMI_OUT, out);
  hemi.groundColor.lerpColors(PAL.hemiGndA, PAL.hemiGndB, night).lerp(HEMI_OUT_G, out);
  hemi.intensity = lerp(lerp(1.25, 0.95, night), 0.85, out);
  sun.intensity = 1.7 * (1 - night); sun.visible = night < 0.99;
  moonLight.intensity = 0.9 * night;
  room.visible = outside.visible = T < 0.4;
  person.visible = u < 1.5;
  roomLight.intensity = 2.2 * (1 - smooth(0, 0.3, T));
  roomWall.emissiveIntensity = 0.85 * out; backWall.emissiveIntensity = 0.9 * out; roomFloor.emissiveIntensity = 0.6 * out;   // from the street the room reads as warm orange light
  desk.visible = T > 0.3;
  desk.material.color.copy(PAL.deskB);
  desk.position.y = -0.02;
  kbCase.material.color.lerpColors(PAL.caseA, PAL.caseB, T);
  const cw = lerp(16.3, cityW + 1.4, tp), cd = lerp(6.9, 5 * PITCH_Z + BLOCK_D + 1.6, tp);
  kbCase.scale.set(cw, 1, cd); fitHull(caseHull, cw, 0.45, cd);
  bloom.strength = 0.7 * night;

  // idle typing while the hand is on the keyboard
  if (uk < 0.9 && (document.body.classList.contains('typed') || uk < -0.9) && !reduced) {
    idleT -= dt;
    if (idleT < 0) { idleT = 0.12 + rng() * 0.22; const pool = keys.filter((k) => k.r >= 1 && k.r <= 4 && k.x0 > -1 && k.catIdx === undefined); press(pick(pool)); }
  }

  // hover a key on the desk
  hoverKey = null; hoverSign = null;
  if (modal.hidden && ndc.x < 2) {
    ray.setFromCamera(ndc, camera);
    if (T < 0.15 && uk > -0.6) hoverKey = ray.intersectObjects(keyMeshes, false)[0]?.object.userData.key || null;
    else if (T > 0.9) hoverSign = ray.intersectObjects(signs.filter((s) => s.visible), false)[0]?.object || null;
  }
  if (uk > 1.3) catKeys.forEach((k) => { k.openTarget = 0; });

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
  updateCairo(T, time);

  const ls = smooth(0.6, 1, T);
  lampsGroup.scale.y = Math.max(0.001, ls); lampsGroup.visible = ls > 0.01;
  lampGlow.material.opacity = ls; lampGlow.material.size = 0.42 * (0.92 + 0.08 * Math.sin(time * 3));
  streets.forEach((m) => { m.material.opacity = ls; m.visible = ls > 0.01; });
  stars.material.opacity = 1;
  stars.position.copy(camP);
  moon.position.copy(camP).addScaledVector(MOON_DIR, 330);
  moon.lookAt(camP);
  moonDisc.material.opacity = 1; moonHalo.material.opacity = 0.55;

  // cursor + tooltip
  canvas.style.cursor = hoverSign || hoverKey ? 'pointer' : '';
  let tipText = '';
  if (hoverSign) tipText = `Open ${hoverSign.userData.key.app.name}`;
  else if (hoverKey?.cat) tipText = `${hoverKey.cat.en} Street · ${hoverKey.cat.ar} →`;
  tip.classList.toggle('on', !!tipText);
  if (tipText) tip.textContent = tipText;

  // overlays
  if (uk > -0.3 && !typingStarted) { typingStarted = true; typeIntro(); }
  opening.style.opacity = 1 - smooth(0.15, 0.6, u);
  const heroO = smooth(-0.45, -0.1, uk) * (1 - smooth(0.25, 0.85, uk));
  hero.style.opacity = heroO; hero.style.transform = `translateY(${-40 * (1 - heroO)}px)`;
  hint.style.opacity = 1 - smooth(0.05, 0.35, u);
  const hOut = smooth(0.6, 1.9, uk);
  hand.style.opacity = smooth(-0.9, -0.35, uk) * (1 - smooth(1.2, 1.9, uk));
  hand.style.transform = `translate(${hOut * 26}vw, ${hOut * 55}vh) scale(${1 + hOut * 0.9})`;
  hand.style.visibility = hOut >= 1 || uk < -0.9 ? 'hidden' : 'visible';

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
setTimeout(() => { document.body.classList.add('ready'); readyAt = clock.elapsedTime; }, 300);
