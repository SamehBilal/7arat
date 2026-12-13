import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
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
// one logo drawing: the loader's animated SVG, copied (fully drawn) into the header and the opening
{
  const src = document.querySelector('#loader .logo7');
  document.querySelectorAll('[data-logo]').forEach((el, i) => {
    const c = src.cloneNode(true);
    c.innerHTML = c.innerHTML.replaceAll('lgGlow', 'lgGlow' + i).replaceAll('lgClip', 'lgClip' + i).replaceAll('lgRough', 'lgRough' + i);
    c.setAttribute('aria-hidden', 'true'); el.append(c);
  });
}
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
const MOBILE = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));   // phones: fewer pixels, steadier frames
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping; // flat, printed colour
const ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 600);
scene.fog = new THREE.Fog(0x000000, 30, 90);

const signScene = new THREE.Scene();   // shop signs: drawn on top of the painted city so their lettering stays sharp
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: MOBILE ? 2 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0, 0.45, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// pen-and-watercolour look for the city: wobbly lines, soft washes, pigment pooling, paper
const watercolor = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uAmt: { value: 0 }, uNight: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uRes; uniform float uAmt; uniform float uNight; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y); }
    float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= .5; } return v; }
    float lum(vec3 c){ return dot(c, vec3(.299, .587, .114)); }
    float L(vec2 uv){ vec2 o = 1.2 / uRes; return lum(texture2D(tDiffuse, uv).rgb + texture2D(tDiffuse, uv + vec2(o.x, 0.)).rgb + texture2D(tDiffuse, uv + vec2(0., o.y)).rgb) / 3.; }
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      if (uAmt < .001) { gl_FragColor = base; return; }
      vec2 px = 1. / uRes;
      vec2 uv = vUv + (vec2(fbm(vUv * vec2(7., 11.)), fbm(vUv * vec2(11., 7.) + 7.)) - .5) * .0035 * uAmt;
      vec3 c = texture2D(tDiffuse, uv).rgb, b = vec3(0.), soft = vec3(0.);
      for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + .5; soft += texture2D(tDiffuse, uv + vec2(cos(a), sin(a)) * px * 1.4).rgb; }
      c = mix(c, soft / 6., .55);   // round off hard geometric edges
      for (int i = 0; i < 8; i++) { float a = float(i) * .785398; b += texture2D(tDiffuse, uv + vec2(cos(a), sin(a)) * px * 3.5).rgb; }
      c = mix(c, b / 8., .5);
      float tl = L(uv + px * vec2(-1., 1.)), t = L(uv + px * vec2(0., 1.)), tr = L(uv + px * vec2(1., 1.)), l = L(uv + px * vec2(-1., 0.)),
            r = L(uv + px * vec2(1., 0.)), bl = L(uv + px * vec2(-1., -1.)), bm = L(uv + px * vec2(0., -1.)), br = L(uv + px * vec2(1., -1.));
      float e = length(vec2(-tl - 2. * l - bl + tr + 2. * r + br, tl + 2. * t + tr - bl - 2. * bm - br));
      float ink = smoothstep(.2, .75, e) * (.45 + .55 * noise(uv * uRes * .08)) * .55;
      c *= 1. - .14 * smoothstep(.03, .16, e);                       // pigment pools at the edge of a wash
      c *= .93 + .07 * noise(uv * uRes / 2.5);                       // granulation
      c *= .93 + .13 * fbm(uv * 3.5 + 3.);                           // uneven washes
      vec3 paper = mix(vec3(.972, .935, .862), vec3(.78, .82, 1.), uNight);   // cream paper by day, blue-washed at night
      c = mix(vec3(lum(c)), c, .86);
      c = mix(c, c * paper + (1. - c) * paper * .1 * (1. - uNight * .85), .65);
      c = mix(c, mix(vec3(.38, .29, .22), vec3(.08, .07, .14), uNight), ink);                         // soft sepia pen
      c *= .975 + .025 * noise(uv * uRes * vec2(.5, .04));           // paper fibres
      gl_FragColor = vec4(mix(base.rgb, c, uAmt), 1.);
    }`,
});
composer.addPass(watercolor);

// palettes: A = the illustrated desk (dusty teal paper).  B = the city under the moon.
const INK = '#1e1b26';
const PAL = {
  skyTopA: col('#1d3a42'), skyBotA: col('#467680'), skyTopB: col('#050922'), skyBotB: col('#2b2754'), skyTopD: col('#9cc0da'), skyBotD: col('#f6ead2'),
  fogA: col('#3f6b75'), fogB: col('#eadbbb'),
  deskA: col('#3f6b75'), deskB: col('#e2cfaa'),
  caseA: col('#cfcabd'), caseB: col('#d9c29a'),
  cream: col('#f1e7cf'),
  roofB: col('#efdcb8'),
  lit: col('#f2b233'),
  hemiSkyA: col('#fff4e0'), hemiGndA: col('#3f6b75'), hemiSkyB: col('#fff2dc'), hemiGndB: col('#d6b385'),
};
// pastel paper colours for the buildings (they read moody under moonlight)
// old Cairo: sandstone, plus faded painted plaster
const SANDS = ['#eed9b0', '#e8cc9e', '#f2e0bd', '#e4c292', '#ebcba1', '#e2b291'].map(col);   // pale sandstone, a few rose-tinted
const PLASTER = ['#f0dfbc', '#e9d2a8', '#e6c99e', '#f3e4c8', '#e8c6a2'].map(col);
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
sun.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10, bottom: -10, near: 1, far: 40 });
sun.shadow.bias = -0.0006;
scene.add(sun);
const moonLight = new THREE.DirectionalLight(0xfff0d6, 0); // the city's afternoon sun: low, warm, long shadows across the lanes
moonLight.position.set(-14, 14, 9);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
Object.assign(moonLight.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 1, far: 90 });
moonLight.shadow.bias = -0.0006;
moonLight.shadow.autoUpdate = false; let lastShadowT = -1, shadowTick = 0;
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
// pen-and-wash facades: pale sandstone with sketched block joints, stains, deep small windows,
// lattice boxes, hatching under ledges, wires; shops with canvas awnings on the ground floor.
const SK = '#4a3628';
function pen(g, x1, y1, x2, y2, w = 1.3, a = 0.7) {
  a *= 0.7; w *= 0.85;
  g.strokeStyle = `rgba(92,70,52,${a})`; g.lineWidth = w; g.beginPath();
  const n = 3, dx = (x2 - x1) / n, dy = (y2 - y1) / n; g.moveTo(x1 + (rng() - 0.5), y1 + (rng() - 0.5));
  for (let i = 1; i <= n; i++) g.lineTo(x1 + dx * i + (rng() - 0.5) * 1.6, y1 + dy * i + (rng() - 0.5) * 1.6);
  g.stroke();
}
function hatch(g, x, y, w, h, step = 6, a = 0.35) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); for (let i = -h; i < w; i += step) pen(g, x + i, y + h, x + i + h, y, 1, a); g.restore(); }
function wash(g, x, y, w, h, c0, c1) { const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.fillRect(x, y, w, h); }
const SHOP_GOODS = ['#c8632f', '#e0a23a', '#7a8f3a', '#b84a2f', '#d9b25a', '#8a5a3a', '#e8d2a0'];
function cairoFacade(style) {
  const [c1, m] = cnv(FW, FH), [c2, e] = cnv(FW, FH);
  m.fillStyle = '#ffffff'; m.fillRect(0, 0, FW, FH);
  e.fillStyle = '#000'; e.fillRect(0, 0, FW, FH);
  m.lineCap = m.lineJoin = 'round';
  // watercolour washes and stains
  for (let i = 0; i < 46; i++) {
    const x = rng() * FW, y = rng() * FH, r = 30 + rng() * 140, gr = m.createRadialGradient(x, y, 0, x, y, r);
    const cc = rng() < 0.75 ? `rgba(160,110,60,${0.05 + rng() * 0.09})` : `rgba(110,95,90,${0.04 + rng() * 0.06})`;
    gr.addColorStop(0, cc); gr.addColorStop(1, 'rgba(160,110,60,0)'); m.fillStyle = gr; m.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  wash(m, 0, FH - 260, FW, 260, 'rgba(150,100,55,0)', 'rgba(150,100,55,.22)');   // rising damp
  for (let i = 0; i < 14; i++) { const x = rng() * FW, y = rng() * FH * 0.9; wash(m, x, y, 6 + rng() * 14, 60 + rng() * 160, 'rgba(120,85,50,.14)', 'rgba(120,85,50,0)'); } // rain streaks
  // stone courses: big ashlar blocks with half-drawn joints
  const course = style === 'plaster' ? 0 : 32;
  if (course) {
    for (let y = 0, row = 0; y < FH; y += course, row++) {
      if (style === 'ablaq' && row % 3 === 1) { m.fillStyle = 'rgba(205,120,90,.2)'; m.fillRect(0, y, FW, course); }
      if (rng() < 0.85) pen(m, 0, y, FW, y, 1.1, 0.35 + rng() * 0.2);
      for (let x = rng() * 60; x < FW; x += 50 + rng() * 90) if (rng() < 0.7) pen(m, x, y, x + (rng() - 0.5) * 2, y + course, 1.1, 0.4);
    }
  } else {
    // plaster: fallen patches showing the blocks underneath, and cracks
    for (let i = 0; i < 7; i++) {
      const px = rng() * FW, py = rng() * FH, pw = 70 + rng() * 120, ph = 40 + rng() * 80;
      m.fillStyle = 'rgba(170,120,75,.16)'; m.beginPath(); m.ellipse(px, py, pw / 2, ph / 2, rng(), 0, Math.PI * 2); m.fill();
      m.save(); m.beginPath(); m.ellipse(px, py, pw / 2, ph / 2, 0, 0, Math.PI * 2); m.clip();
      for (let y = py - ph; y < py + ph; y += 22) { pen(m, px - pw, y, px + pw, y, 1, 0.5); for (let x = px - pw + rng() * 30; x < px + pw; x += 44) pen(m, x, y, x, y + 22, 1, 0.5); }
      m.restore();
      pen(m, px - pw / 2, py, px + pw / 2, py + 4, 1.2, 0.5);
    }
    for (let i = 0; i < 10; i++) { let x = rng() * FW, y = rng() * FH; for (let j = 0; j < 4; j++) { const nx = x + (rng() - 0.5) * 30, ny = y + rng() * 30; pen(m, x, y, nx, ny, 1, 0.55); x = nx; y = ny; } }
  }
  // ledges with hatched shadow beneath
  for (let r = 2; r < 11; r += 3 + Math.floor(rng() * 2)) {
    const y = r * CELL; m.fillStyle = 'rgba(255,250,240,.5)'; m.fillRect(0, y - 8, FW, 8);
    pen(m, 0, y - 8, FW, y - 8, 1.4, 0.75); pen(m, 0, y, FW, y, 1.6, 0.85); hatch(m, 0, y + 1, FW, 12, 7, 0.3);
  }
  // windows: few and deep, like old Cairo walls
  for (let r = 0; r < 11; r++) for (let q = 0; q < 8; q++) {
    if (rng() > 0.2) continue;
    const x = q * CELL, y = r * CELL, t = rng();
    if (t < 0.45) { // deep rectangular window with a wooden frame
      const wx = x + 32, wy = y + 22, ww = 30, wh = 42, lit = rng() < 0.18;
      if (lit) [m, e].forEach((g) => wash(g, wx, wy, ww, wh, '#ffcf8a', '#d98a3a')); else wash(m, wx, wy, ww, wh, '#3b2a20', '#5a4030');
      hatch(m, wx, wy, 8, wh, 4, 0.5);                                    // reveal in shadow
      m.strokeStyle = SK; m.lineWidth = 2; m.strokeRect(wx, wy, ww, wh); pen(m, wx + ww / 2, wy, wx + ww / 2, wy + wh, 1.4, 0.9); pen(m, wx, wy + wh * 0.4, wx + ww, wy + wh * 0.4, 1.4, 0.9);
      m.fillStyle = 'rgba(255,250,240,.6)'; m.fillRect(wx - 6, wy + wh, ww + 12, 5); pen(m, wx - 6, wy + wh + 5, wx + ww + 6, wy + wh + 5, 1.3, 0.8);
      wash(m, wx + 4, wy + wh + 6, ww - 8, 50, 'rgba(110,75,45,.18)', 'rgba(110,75,45,0)');
    } else if (t < 0.7) { // little square vent / putlog hole
      const wx = x + 40 + (rng() - 0.5) * 30, wy = y + 30 + (rng() - 0.5) * 30, s = 10 + rng() * 6;
      m.fillStyle = '#4a3628'; m.fillRect(wx, wy, s, s * 1.2);
    } else if (t < 0.88) { // projecting wooden lattice box
      const wx = x + 22, wy = y + 14, ww = 52, wh = 62;
      lattice(m, wx, wy, ww, wh, '#3b2a20', '#8a5a34');
      m.strokeStyle = SK; m.lineWidth = 2; m.strokeRect(wx, wy, ww, wh);
      m.fillStyle = '#6e4428'; m.fillRect(wx - 5, wy - 7, ww + 10, 7); m.fillRect(wx - 5, wy + wh, ww + 10, 7);
      hatch(m, wx, wy + wh + 7, ww, 22, 5, 0.35);
    } else { // pointed-arch window
      const wx = x + 30, wy = y + 14, ww = 34, wh = 58;
      archPath(m, wx, wy, ww, wh); m.fillStyle = '#3b2a20'; m.fill(); m.strokeStyle = SK; m.lineWidth = 2; m.stroke();
      archPath(m, wx - 6, wy - 6, ww + 12, wh + 6); m.lineWidth = 1.2; m.stroke();
    }
  }
  // wires, conduits and little boxes sketched across the wall
  for (let i = 0; i < 5; i++) { const y = rng() * FH * 0.85, d = 10 + rng() * 30; m.strokeStyle = 'rgba(60,45,35,.55)'; m.lineWidth = 1; m.beginPath(); m.moveTo(0, y); m.quadraticCurveTo(FW / 2, y + d, FW, y + (rng() - 0.5) * 20); m.stroke(); }
  for (let i = 0; i < 3; i++) { const x = rng() * FW; pen(m, x, 0, x + (rng() - 0.5) * 4, FH, 1, 0.45); const by = rng() * FH; m.fillStyle = 'rgba(120,110,100,.5)'; m.fillRect(x - 7, by, 14, 18); m.strokeStyle = SK; m.lineWidth = 1; m.strokeRect(x - 7, by, 14, 18); }
  // ground floor (canvas row 11): shops under canvas awnings, arched doorways, plain wall
  for (let q = 0; q < 8; q++) {
    const x = q * CELL, y = 11 * CELL, t = rng();
    if (t < 0.5) {
      const sx = x + 8, sy = y + 30, sw = 80, sh = 66;
      [m, e].forEach((g) => wash(g, sx, sy, sw, sh, '#ffc47a', '#b8682e'));            // warm lamp-lit interior
      for (let s = 0; s < 3; s++) for (let i = 0; i < 7; i++) { const gc = pick(SHOP_GOODS); [m, e].forEach((g) => { g.fillStyle = gc; g.fillRect(sx + 4 + i * 11, sy + 22 + s * 14, 9, 9); }); }
      [m, e].forEach((g) => { g.fillStyle = '#5a3a24'; g.fillRect(sx, sy + 34, sw, 2); g.fillRect(sx, sy + 48, sw, 2); g.fillStyle = '#ffeab8'; g.beginPath(); g.arc(sx + 20, sy + 10, 4, 0, Math.PI * 2); g.fill(); });
      m.strokeStyle = SK; m.lineWidth = 2; m.strokeRect(sx, sy, sw, sh);
      // canvas awning: cream with faded stripes and a scalloped edge, hatched shadow under it
      const ac = pick(['rgba(200,80,55,.45)', 'rgba(60,110,150,.4)', 'rgba(120,140,70,.4)']);
      m.fillStyle = '#f4e8cf'; m.fillRect(x + 2, y + 4, 92, 22);
      if (rng() < 0.7) for (let i = 0; i < 6; i++) if (i % 2) { m.fillStyle = ac; m.fillRect(x + 2 + i * 15.3, y + 4, 15.3, 22); }
      for (let i = 0; i < 6; i++) { m.fillStyle = '#f4e8cf'; m.beginPath(); m.arc(x + 9.6 + i * 15.3, y + 26, 7.6, 0, Math.PI); m.fill(); m.strokeStyle = SK; m.lineWidth = 1.2; m.stroke(); }
      pen(m, x + 2, y + 4, x + 94, y + 4, 1.4, 0.8); pen(m, x + 2, y + 4, x + 2, y + 26, 1.2, 0.7); pen(m, x + 94, y + 4, x + 94, y + 26, 1.2, 0.7);
      hatch(m, sx, sy, sw, 14, 5, 0.45);
    } else if (t < 0.75) {
      const sx = x + 24, sy = y + 8, sw = 48, sh = 88;
      archPath(m, sx, sy, sw, sh); wash(m, sx, sy, sw, sh, '#2e2018', '#5a4030'); m.save(); archPath(m, sx, sy, sw, sh); m.fillStyle = 'rgba(60,40,30,.85)'; m.fill(); m.restore();
      m.strokeStyle = SK; m.lineWidth = 2; archPath(m, sx, sy, sw, sh); m.stroke(); archPath(m, sx - 8, sy - 8, sw + 16, sh + 8); m.lineWidth = 1.2; m.stroke();
      if (rng() < 0.4) { m.fillStyle = '#7a5434'; m.fillRect(sx + 6, sy + 40, sw - 12, sh - 40); hatch(m, sx + 6, sy + 40, sw - 12, sh - 40, 5, 0.4); }
    } else if (t < 0.85) { // a stall: crates of goods against the wall
      for (let i = 0; i < 3; i++) { const bx = x + 10 + i * 26, by = y + 66; m.fillStyle = '#c9a274'; m.fillRect(bx, by, 22, 30); m.strokeStyle = SK; m.lineWidth = 1.4; m.strokeRect(bx, by, 22, 30); for (let j = 0; j < 4; j++) { m.fillStyle = pick(SHOP_GOODS); m.beginPath(); m.arc(bx + 5 + j * 4, by + 2, 3.5, 0, Math.PI * 2); m.fill(); } }
    }
  }
  wash(m, 0, FH - 14, FW, 14, 'rgba(90,60,40,.0)', 'rgba(90,60,40,.4)');                  // grime at the foot of the wall
  grain(m, FW, FH, 2600, 0.05);
  const map = tex(c1), emis = tex(c2);
  [map, emis].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  return { map, emis, style };
}
// ── every street has its own architecture ────────────────────────────────
// Science: whitewashed observatory quarter. Islam: Mamluk stone. Learning: ochre Ottoman houses with
// big mashrabiya bays and bookshops. Tools: brick-and-concrete workshop lane. Fun: painted pastel houses.
const STREET_LOOKS = {
  science: { styles: ['obs', 'obs2'], walls: ['#e4e8e4', '#d5dfe2', '#ebe5d8', '#dbe2de', '#e2e6ea'], deco: [0, 2, 0, 3], flags: ['#2a5f9e', '#f4ecdf', '#3d8fc4', '#e8b23a'] },
  islam: { styles: ['stone', 'ablaq'], walls: ['#eed9b0', '#e8cc9e', '#f2e0bd', '#e4c292', '#ebcba1'], deco: [1, 2, 1, 0], flags: ['#2a8a5f', '#f4ecdf', '#e8b23a', '#2a8a5f'] },
  learning: { styles: ['ottoman', 'ottoman2'], walls: ['#f0cf8c', '#ebc27c', '#f3daa2', '#e6b874', '#f1d394'], deco: [3, 2, 0, 3], flags: ['#f2b233', '#2a4f9e', '#c8402f', '#f4ecdf'] },
  tools: { styles: ['brick', 'brick2'], walls: ['#e2ab8e', '#d89c7e', '#e8bba0', '#d1937a', '#dcae96'], deco: [4, 3, 0, 4], flags: ['#d4532f', '#5a6670', '#e8b23a', '#5a6670'] },
  fun: { styles: ['festive', 'festive2'], walls: ['#f6cfc8', '#c9e7de', '#ddd0f0', '#f6e2ae', '#d3eac3', '#f3c7dc'], deco: [2, 0, 2, 1], flags: ['#e8467c', '#2fb3a0', '#f2b233', '#9a6cc8', '#4aa3ff', '#ff7a3c'] },
};
const lookOf = (k) => STREET_LOOKS[CATEGORIES[Math.max(0, Math.min(STREETS - 1, k))]?.id] || STREET_LOOKS.islam;
// a row of buildings sits between two lanes: its +z face looks onto street 4-r, its -z face onto street 5-r
const plusStreet = (r) => (r <= 4 ? 4 - r : 0);
const minusStreet = (r) => (r >= 1 ? 5 - r : 4);

function stoneCourses(m, ablaq) {
  for (let y = 0, row = 0; y < FH; y += 32, row++) {
    if (ablaq && row % 3 === 1) { m.fillStyle = 'rgba(205,120,90,.2)'; m.fillRect(0, y, FW, 32); }
    if (rng() < 0.85) pen(m, 0, y, FW, y, 1.1, 0.35 + rng() * 0.2);
    for (let x = rng() * 60; x < FW; x += 50 + rng() * 90) if (rng() < 0.7) pen(m, x, y, x + (rng() - 0.5) * 2, y + 32, 1.1, 0.4);
  }
}
function plasterPatches(m, n) {
  for (let i = 0; i < n; i++) {
    const px = rng() * FW, py = rng() * FH * 0.9, pw = 60 + rng() * 110, ph = 36 + rng() * 70;
    m.fillStyle = 'rgba(170,120,75,.14)'; m.beginPath(); m.ellipse(px, py, pw / 2, ph / 2, rng(), 0, Math.PI * 2); m.fill();
    m.save(); m.beginPath(); m.ellipse(px, py, pw / 2, ph / 2, 0, 0, Math.PI * 2); m.clip();
    for (let y = py - ph; y < py + ph; y += 22) { pen(m, px - pw, y, px + pw, y, 1, 0.45); for (let x = px - pw + rng() * 30; x < px + pw; x += 44) pen(m, x, y, x, y + 22, 1, 0.45); }
    m.restore();
  }
  for (let i = 0; i < 6; i++) { let x = rng() * FW, y = rng() * FH * 0.9; for (let j = 0; j < 4; j++) { const nx = x + (rng() - 0.5) * 30, ny = y + rng() * 30; pen(m, x, y, nx, ny, 1, 0.5); x = nx; y = ny; } }
}
function bricks(m) {
  for (let y = 0, row = 0; y < FH; y += 14, row++) {
    for (let x = (row % 2) * -18; x < FW; x += 36) {
      if (rng() < 0.35) { m.fillStyle = `rgba(${150 + rng() * 40},${60 + rng() * 30},${40 + rng() * 20},${0.12 + rng() * 0.12})`; m.fillRect(x, y, 36, 14); }
      if (rng() < 0.55) pen(m, x, y, x, y + 14, 0.8, 0.35);
    }
    if (rng() < 0.8) pen(m, 0, y, FW, y, 0.8, 0.3);
  }
  // the concrete frame the bricks fill in
  for (let r = 3; r < 11; r += 3) { const y = r * CELL - 18; m.fillStyle = 'rgba(200,196,186,.9)'; m.fillRect(0, y, FW, 18); pen(m, 0, y, FW, y, 1.3, 0.7); pen(m, 0, y + 18, FW, y + 18, 1.3, 0.7); hatch(m, 0, y + 18, FW, 8, 5, 0.25); }
  [0, FW / 2].forEach((x) => { m.fillStyle = 'rgba(200,196,186,.9)'; m.fillRect(x, 0, 20, 11 * CELL); pen(m, x + 20, 0, x + 20, 11 * CELL, 1.2, 0.6); });
}
function shutters(m, x, y, w, h, c) {
  [x - w * 0.42, x + w].forEach((sx) => { m.fillStyle = c; m.fillRect(sx, y, w * 0.42, h); for (let i = 4; i < h; i += 6) pen(m, sx + 2, y + i, sx + w * 0.42 - 2, y + i, 0.8, 0.5); m.strokeStyle = SK; m.lineWidth = 1.4; m.strokeRect(sx, y, w * 0.42, h); });
}
function deepWindow(m, e, wx, wy, ww, wh, litP = 0.18, glass = ['#3b2a20', '#5a4030']) {
  const lit = rng() < litP;
  if (lit) [m, e].forEach((g) => wash(g, wx, wy, ww, wh, '#ffcf8a', '#d98a3a')); else wash(m, wx, wy, ww, wh, glass[0], glass[1]);
  hatch(m, wx, wy, 7, wh, 4, 0.45);
  m.strokeStyle = SK; m.lineWidth = 2; m.strokeRect(wx, wy, ww, wh); pen(m, wx + ww / 2, wy, wx + ww / 2, wy + wh, 1.3, 0.85);
  m.fillStyle = 'rgba(255,250,240,.6)'; m.fillRect(wx - 6, wy + wh, ww + 12, 5); pen(m, wx - 6, wy + wh + 5, wx + ww + 6, wy + wh + 5, 1.3, 0.8);
}
function star8(g, cx, cy, r, fill) {
  g.beginPath(); for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, rr = i % 2 ? r * 0.55 : r; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.closePath();
  g.fillStyle = fill; g.fill(); g.strokeStyle = SK; g.lineWidth = 1.3; g.stroke();
}
function bookRow(g, x, y, w, h) { for (let bx = x; bx < x + w - 4;) { const bw = 4 + rng() * 5, bh = h * (0.7 + rng() * 0.3); g.fillStyle = pick(['#c8402f', '#2a4f9e', '#e0a23a', '#2f6b4f', '#7a3f6e', '#e8d2a0', '#5a3a24']); g.fillRect(bx, y + h - bh, bw, bh); bx += bw + 1; } }
function awning(m, x, y, cols) {
  m.fillStyle = '#f4e8cf'; m.fillRect(x + 2, y + 4, 92, 22);
  for (let i = 0; i < 6; i++) { m.fillStyle = cols[i % cols.length]; if (cols.length > 1 || i % 2) m.fillRect(x + 2 + i * 15.3, y + 4, 15.3, 22); }
  for (let i = 0; i < 6; i++) { m.fillStyle = cols.length > 1 ? cols[i % cols.length] : '#f4e8cf'; m.beginPath(); m.arc(x + 9.6 + i * 15.3, y + 26, 7.6, 0, Math.PI); m.fill(); m.strokeStyle = SK; m.lineWidth = 1.2; m.stroke(); }
  pen(m, x + 2, y + 4, x + 94, y + 4, 1.4, 0.8);
}

function streetFacade(style) {
  if (style === 'stone' || style === 'ablaq') return cairoFacade(style);
  const base = style.replace(/2$/, '');
  const [c1, m] = cnv(FW, FH), [c2, e] = cnv(FW, FH);
  m.fillStyle = '#ffffff'; m.fillRect(0, 0, FW, FH); e.fillStyle = '#000'; e.fillRect(0, 0, FW, FH);
  m.lineCap = m.lineJoin = 'round';
  for (let i = 0; i < 40; i++) {
    const x = rng() * FW, y = rng() * FH, r = 30 + rng() * 140, gr = m.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(150,110,70,${0.04 + rng() * 0.07})`); gr.addColorStop(1, 'rgba(150,110,70,0)'); m.fillStyle = gr; m.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  wash(m, 0, FH - 240, FW, 240, 'rgba(150,100,55,0)', 'rgba(150,100,55,.18)');
  if (base === 'brick') bricks(m); else plasterPatches(m, base === 'festive' ? 3 : 6);

  // ledges and painted bands
  for (let r = 2; r < 11; r += 3) {
    const y = r * CELL;
    if (base === 'brick') continue;
    m.fillStyle = 'rgba(255,250,240,.5)'; m.fillRect(0, y - 8, FW, 8);
    pen(m, 0, y - 8, FW, y - 8, 1.3, 0.7); pen(m, 0, y, FW, y, 1.5, 0.8); hatch(m, 0, y + 1, FW, 10, 7, 0.25);
    if (base === 'obs' && r === 2) { // a blue frieze painted with constellations
      wash(m, 0, y - 48, FW, 40, 'rgba(60,110,160,.55)', 'rgba(40,80,130,.6)');
      const pts = [...Array(18)].map(() => [rng() * FW, y - 44 + rng() * 32]);
      pts.forEach((p, i) => { if (i % 3) pen(m, ...pts[i - 1], ...p, 1, 0.5); m.fillStyle = i % 4 ? '#f4ecdf' : '#e8b23a'; m.beginPath(); m.arc(p[0], p[1], 2.5, 0, Math.PI * 2); m.fill(); });
    }
    if (base === 'ottoman' && r === 5) { // a tile frieze of little blue and yellow squares
      for (let x = 0; x < FW; x += 16) { m.fillStyle = (x / 16) % 2 ? 'rgba(42,79,158,.55)' : 'rgba(232,178,58,.65)'; m.fillRect(x + 2, y - 30, 12, 12); m.strokeStyle = 'rgba(74,54,40,.5)'; m.lineWidth = 1; m.strokeRect(x + 2, y - 30, 12, 12); }
    }
    if (base === 'festive') { // a painted zig-zag band
      const cs = ['#e8467c', '#2fb3a0', '#f2b233', '#9a6cc8'];
      for (let x = 0, i = 0; x < FW; x += 24, i++) { m.fillStyle = cs[i % 4]; m.beginPath(); m.moveTo(x, y - 10); m.lineTo(x + 12, y - 34); m.lineTo(x + 24, y - 10); m.closePath(); m.globalAlpha = 0.6; m.fill(); m.globalAlpha = 1; }
    }
  }

  // windows
  for (let r = 0; r < 11; r++) for (let q = 0; q < 8; q++) {
    const x = q * CELL, y = r * CELL, t = rng();
    if (base === 'obs') {
      if (rng() > 0.26) continue;
      if (t < 0.4) { // round oculus with a brass frame
        const cx = x + 48, cy = y + 46, rr = 20;
        const lit = rng() < 0.2; (lit ? [m, e] : [m]).forEach((g) => { g.fillStyle = lit ? '#ffe3a8' : '#2b3f5a'; g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.fill(); });
        m.strokeStyle = '#a8823a'; m.lineWidth = 5; m.beginPath(); m.arc(cx, cy, rr + 2, 0, Math.PI * 2); m.stroke();
        m.strokeStyle = SK; m.lineWidth = 1.4; m.beginPath(); m.arc(cx, cy, rr + 5, 0, Math.PI * 2); m.stroke();
        pen(m, cx - rr, cy, cx + rr, cy, 1.2, 0.8); pen(m, cx, cy - rr, cx, cy + rr, 1.2, 0.8);
      } else if (t < 0.85) { // tall window with blue shutters folded back
        const wx = x + 34, wy = y + 16, ww = 28, wh = 56;
        deepWindow(m, e, wx, wy, ww, wh, 0.2, ['#2b3f5a', '#456a8a']); shutters(m, wx, wy, ww, wh, 'rgba(79,134,176,.85)');
      } else star8(m, x + 48, y + 46, 22, 'rgba(232,178,58,.75)');
    } else if (base === 'ottoman') {
      if (rng() > 0.3) continue;
      if (t < 0.45) { // a big projecting mashrabiya bay on carved corbels
        const wx = x + 10, wy = y + 8, ww = 76, wh = 74;
        lattice(m, wx, wy, ww, wh, '#3b2a20', '#9a6a3e');
        if (rng() < 0.25) lattice(e, wx, wy, ww, wh, '#ffcf7a', '#000');
        m.strokeStyle = SK; m.lineWidth = 2.2; m.strokeRect(wx, wy, ww, wh);
        m.fillStyle = '#6e4428'; m.fillRect(wx - 6, wy - 9, ww + 12, 9); m.fillRect(wx - 4, wy + wh, ww + 8, 6);
        for (let i = 0; i < 4; i++) { const cx = wx + 8 + i * (ww - 16) / 3; m.fillStyle = '#7a5434'; m.beginPath(); m.moveTo(cx - 6, wy + wh + 6); m.lineTo(cx + 6, wy + wh + 6); m.lineTo(cx, wy + wh + 20); m.closePath(); m.fill(); }
        hatch(m, wx, wy + wh + 6, ww, 22, 5, 0.3);
      } else if (t < 0.75) { // arched window with books stacked on the sill
        const wx = x + 28, wy = y + 14, ww = 40, wh = 60;
        archPath(m, wx, wy, ww, wh); m.fillStyle = '#3b2a20'; m.fill(); m.strokeStyle = SK; m.lineWidth = 2; m.stroke();
        bookRow(m, wx + 2, wy + wh - 18, ww - 4, 16);
        m.fillStyle = 'rgba(255,250,240,.6)'; m.fillRect(wx - 6, wy + wh, ww + 12, 5);
      } else { const wx = x + 34, wy = y + 20, ww = 28, wh = 46; deepWindow(m, e, wx, wy, ww, wh, 0.25); shutters(m, wx, wy, ww, wh, 'rgba(47,107,79,.8)'); }
    } else if (base === 'brick') {
      if (rng() > 0.34) continue;
      const wx = x + 26, wy = y + 18, ww = 44, wh = 52;
      deepWindow(m, e, wx, wy, ww, wh, 0.22, ['#2a2a2e', '#4a4a50']);
      if (t < 0.55) for (let i = 1; i < 6; i++) pen(m, wx + i * ww / 6, wy, wx + i * ww / 6, wy + wh, 1.6, 0.9);   // iron bars
      if (t > 0.6) { // an air conditioner hanging under it
        const ax = wx + 4, ay = wy + wh + 8; m.fillStyle = '#e8e4dc'; m.fillRect(ax, ay, 36, 22); m.strokeStyle = SK; m.lineWidth = 1.4; m.strokeRect(ax, ay, 36, 22);
        for (let i = 3; i < 20; i += 3) pen(m, ax + 3, ay + i, ax + 33, ay + i, 0.7, 0.5);
        wash(m, ax + 8, ay + 22, 4, 60, 'rgba(90,80,70,.25)', 'rgba(90,80,70,0)');
      }
      if (t > 0.9) { m.fillStyle = 'rgba(212,83,47,.85)'; m.fillRect(x + 6, y + 4, 84, 16); m.strokeStyle = SK; m.strokeRect(x + 6, y + 4, 84, 16); for (let i = 0; i < 5; i++) pen(m, x + 12 + i * 15, y + 12, x + 20 + i * 15, y + 12, 1.6, 0.8); }
    } else if (base === 'festive') {
      if (rng() > 0.3) continue;
      const wx = x + 34, wy = y + 18, ww = 28, wh = 50, sc = pick(['rgba(232,70,124,.85)', 'rgba(47,179,160,.85)', 'rgba(242,178,51,.9)', 'rgba(154,108,200,.85)', 'rgba(74,163,255,.8)']);
      deepWindow(m, e, wx, wy, ww, wh, 0.3); shutters(m, wx, wy, ww, wh, sc);
      for (let i = 0; i < 4; i++) { m.fillStyle = pick(['#e8467c', '#ff7a3c', '#f2b233', '#fff']); m.beginPath(); m.arc(wx + 4 + i * 7, wy + wh + 1, 3.5, 0, Math.PI * 2); m.fill(); }
      if (t < 0.12) { m.fillStyle = 'rgba(242,178,51,.8)'; m.beginPath(); m.arc(x + 48, y + 46, 20, 0, Math.PI * 2); m.fill(); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; pen(m, x + 48 + Math.cos(a) * 24, y + 46 + Math.sin(a) * 24, x + 48 + Math.cos(a) * 32, y + 46 + Math.sin(a) * 32, 2, 0.8); } }
    }
  }
  if (base === 'festive') // strings of fairy lights across the wall
    for (let i = 0; i < 4; i++) { const y = 140 + rng() * (FH - 360), d = 14 + rng() * 20; for (let s = 0; s <= 24; s++) { const f = s / 24, px = f * FW, py = y + d * (1 - (2 * f - 1) ** 2); pen(m, px, py, px + FW / 24, py, 0.8, 0.4); const c = pick(['#ffe08a', '#ff7ad1', '#7ae0ff', '#ffb36b']); [m, e].forEach((g) => { g.fillStyle = c; g.beginPath(); g.arc(px, py + 3, 3, 0, Math.PI * 2); g.fill(); }); } }
  if (base === 'brick') for (let i = 0; i < 4; i++) { const y = rng() * FH * 0.85, d = 10 + rng() * 30; m.strokeStyle = 'rgba(40,35,30,.6)'; m.lineWidth = 1.2; m.beginPath(); m.moveTo(0, y); m.quadraticCurveTo(FW / 2, y + d, FW, y + rng() * 20); m.stroke(); }

  // ground floor
  for (let q = 0; q < 8; q++) {
    const x = q * CELL, y = 11 * CELL, t = rng();
    if (base === 'obs') {
      if (t < 0.45) { // a little lab shopfront: glowing flasks on shelves
        const sx = x + 8, sy = y + 26, sw = 80, sh = 70;
        [m, e].forEach((g) => wash(g, sx, sy, sw, sh, '#e9f6ff', '#9cc8e0'));
        for (let i = 0; i < 5; i++) { const fx = sx + 10 + i * 15, fy = sy + 40, fc = pick(['#4aa3ff', '#3fd07a', '#ff7ad1', '#ffc23d']); [m, e].forEach((g) => { g.fillStyle = fc; g.beginPath(); g.arc(fx, fy, 6, 0, Math.PI * 2); g.fill(); g.fillRect(fx - 2, fy - 14, 4, 10); }); }
        m.fillStyle = '#5a6e80'; m.fillRect(sx, sy + 48, sw, 3); m.strokeStyle = SK; m.lineWidth = 2; m.strokeRect(sx, sy, sw, sh);
        m.fillStyle = 'rgba(61,143,196,.9)'; m.fillRect(x + 4, y + 6, 88, 18); m.strokeRect(x + 4, y + 6, 88, 18); star8(m, x + 20, y + 15, 6, '#f4ecdf');
      } else if (t < 0.8) { const sx = x + 24, sy = y + 8, sw = 48, sh = 88; archPath(m, sx, sy, sw, sh); m.fillStyle = 'rgba(70,110,150,.9)'; m.fill(); m.strokeStyle = SK; m.lineWidth = 2; m.stroke(); for (let i = 1; i < 4; i++) pen(m, sx + 6, sy + 30 + i * 14, sx + sw - 6, sy + 30 + i * 14, 1, 0.5); }
    } else if (base === 'ottoman') {
      if (t < 0.5) { // a bookshop
        const sx = x + 8, sy = y + 26, sw = 80, sh = 70;
        [m, e].forEach((g) => wash(g, sx, sy, sw, sh, '#ffd79a', '#c47a36'));
        for (let s = 0; s < 4; s++) [m, e].forEach((g) => bookRow(g, sx + 3, sy + 4 + s * 16, sw - 6, 13));
        m.strokeStyle = SK; m.lineWidth = 2; m.strokeRect(sx, sy, sw, sh); awning(m, x, y - 2, ['rgba(42,79,158,.55)']);
      } else if (t < 0.8) { // kuttab doorway with a bronze sabil grille beside it
        const sx = x + 14, sy = y + 10, sw = 40, sh = 86; archPath(m, sx, sy, sw, sh); m.fillStyle = '#4a3020'; m.fill(); m.strokeStyle = SK; m.lineWidth = 2; m.stroke();
        lattice(m, x + 60, y + 40, 28, 40, '#3b2a20', '#b0884a'); m.strokeRect(x + 60, y + 40, 28, 40);
      }
    } else if (base === 'brick') {
      const sx = x + 6, sy = y + 18, sw = 84, sh = 78;
      if (t < 0.4) { // rolling metal shutter, pulled down
        m.fillStyle = '#9aa3a6'; m.fillRect(sx, sy, sw, sh); for (let i = 3; i < sh; i += 4) pen(m, sx, sy + i, sx + sw, sy + i, 0.8, 0.45);
        m.strokeStyle = SK; m.lineWidth = 2; m.strokeRect(sx, sy, sw, sh); for (let i = 0; i < 3; i++) pen(m, sx + 10 + rng() * 60, sy + 20 + rng() * 40, sx + 30 + rng() * 40, sy + 30 + rng() * 40, 2.2, 0.6);   // graffiti
      } else if (t < 0.85) { // half-open workshop: a pegboard of tools in the lamp light
        [m, e].forEach((g) => wash(g, sx, sy + 26, sw, sh - 26, '#ffc47a', '#a8602e'));
        for (let i = 0; i < 6; i++) { const tx = sx + 8 + i * 13, ty = sy + 40; [m, e].forEach((g) => { g.strokeStyle = '#3a3a40'; g.lineWidth = 3; g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx, ty + 20 + (i % 3) * 6); g.stroke(); g.beginPath(); g.arc(tx, ty, 4, 0, Math.PI * 2); g.stroke(); }); }
        m.fillStyle = '#9aa3a6'; m.fillRect(sx, sy, sw, 26); for (let i = 3; i < 26; i += 4) pen(m, sx, sy + i, sx + sw, sy + i, 0.8, 0.45);
        m.strokeStyle = SK; m.lineWidth = 2; m.strokeRect(sx, sy, sw, sh);
        m.fillStyle = 'rgba(212,83,47,.9)'; m.fillRect(x + 4, y + 2, 88, 14); m.strokeRect(x + 4, y + 2, 88, 14);
      } else { for (let i = 0; i < 3; i++) { const bx = x + 18 + i * 22; m.fillStyle = '#3a3a40'; m.beginPath(); m.ellipse(bx, y + 86, 10, 10, 0, 0, Math.PI * 2); m.fill(); m.fillStyle = '#7a7a80'; m.beginPath(); m.ellipse(bx, y + 86, 4, 4, 0, 0, Math.PI * 2); m.fill(); } }
    } else if (base === 'festive') {
      if (t < 0.6) { // sweet shops and toy stalls under rainbow awnings
        const sx = x + 8, sy = y + 30, sw = 80, sh = 66;
        [m, e].forEach((g) => wash(g, sx, sy, sw, sh, '#fff0c8', '#ffb07a'));
        for (let i = 0; i < 7; i++) { const bc = pick(['#e8467c', '#2fb3a0', '#f2b233', '#9a6cc8', '#4aa3ff']); [m, e].forEach((g) => { g.fillStyle = bc; g.beginPath(); g.arc(sx + 8 + i * 11, sy + 24 + (i % 2) * 10, 5, 0, Math.PI * 2); g.fill(); }); }
        m.strokeStyle = SK; m.lineWidth = 2; m.strokeRect(sx, sy, sw, sh);
        awning(m, x, y, ['rgba(232,70,124,.7)', 'rgba(242,178,51,.75)', 'rgba(47,179,160,.7)', 'rgba(154,108,200,.7)']);
      } else { const sx = x + 24, sy = y + 8, sw = 48, sh = 88; archPath(m, sx, sy, sw, sh); m.fillStyle = pick(['rgba(47,179,160,.9)', 'rgba(232,70,124,.85)', 'rgba(154,108,200,.85)']); m.fill(); m.strokeStyle = SK; m.lineWidth = 2; m.stroke(); star8(m, sx + sw / 2, sy + 40, 8, '#f2b233'); }
    }
  }
  wash(m, 0, FH - 14, FW, 14, 'rgba(90,60,40,0)', 'rgba(90,60,40,.4)');
  grain(m, FW, FH, 2200, 0.05);
  const map = tex(c1), emis = tex(c2);
  [map, emis].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  return { map, emis, style };
}
const FACADE_BY_STYLE = {};
Object.values(STREET_LOOKS).forEach((l) => l.styles.forEach((s) => { FACADE_BY_STYLE[s] ||= streetFacade(s); }));
const facadeFor = (k) => FACADE_BY_STYLE[pick(lookOf(k).styles)];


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
  // drawn at twice the size and without glow on the letters, so the names stay sharp when small
  const [c, g] = cnv(1440, 500), S = 2;
  g.save(); g.scale(S, S);
  g.shadowColor = color; g.shadowBlur = 24;
  roundRect(g, 26, 26, 668, 198, 34); g.fillStyle = 'rgba(12,8,26,.94)'; g.fill();
  g.shadowBlur = 0; g.lineWidth = 8; g.strokeStyle = color; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillStyle = '#fffaf0'; g.font = '900 84px "Big Shoulders Display"';
  g.fillText(app.name.toUpperCase(), 360, 112, 600);
  g.fillStyle = color; g.fillRect(300, 132, 120, 5);
  g.fillStyle = '#f3e6c4'; g.font = '700 58px "Reem Kufi"';
  g.fillText(app.ar, 360, 200, 600);
  g.restore();
  const t = tex(c); t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

function streetTexture() { // big pale paving slabs drawn in pen, soft washes
  const [c, g] = cnv(1024, 160);
  g.fillStyle = '#ece0c6'; g.fillRect(0, 0, 1024, 160);
  for (let i = 0; i < 30; i++) { const x = rng() * 1024, y = rng() * 160, r = 20 + rng() * 70, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(170,130,85,${0.06 + rng() * 0.08})`); gr.addColorStop(1, 'rgba(170,130,85,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let y = 0; y < 160; y += 26 + Math.floor(rng() * 10)) { pen(g, 0, y, 1024, y + (rng() - 0.5) * 4, 1.1, 0.45); for (let x = rng() * 40; x < 1024; x += 40 + rng() * 70) if (rng() < 0.8) pen(g, x, y, x + (rng() - 0.5) * 6, y + 30, 1.1, 0.45); }
  g.fillStyle = 'rgba(90,60,40,.18)'; g.fillRect(0, 0, 1024, 10); g.fillRect(0, 150, 1024, 10);
  grain(g, 1024, 160, 1800, 0.06);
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
// faces that share a material are drawn together: [depth, depth, top, bottom, front, back] → 5 draw calls, not 6
{ const rep = [0, 0, 2, 3, 4, 5], out = []; for (const g of capGeo.groups) { const mi = rep[g.materialIndex], last = out[out.length - 1]; if (last && last.materialIndex === mi && last.start + last.count === g.start) last.count += g.count; else out.push({ start: g.start, count: g.count, materialIndex: mi }); } capGeo.clearGroups(); out.forEach((g) => capGeo.addGroup(g.start, g.count, g.materialIndex)); }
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
const islamRows = islamK >= 0 ? [4 - islamK, 5 - islamK] : [];
const mosqueHost = islamK >= 0 ? nearest(4 - islamK, 0) : null;
if (mosqueHost) { mosqueHost.host = 'mosque'; mosqueHost.h1 = 1.6; }
const minaretHosts = islamRows.length ? [[islamRows[0], -5.2], [islamRows[1], 6.2], [islamRows[1], -3.4], [islamRows[0], 4.6]].map(([r, x]) => nearest(r, x)).filter(Boolean) : [];
minaretHosts.forEach((h) => { h.host = 'minaret'; h.h1 = 1.9 + rng() * 0.3; });
keys.forEach((k) => { k.crest = !k.park && (k.host === 'minaret' || k.host === 'mosque' || (islamRows.includes(k.r) && rng() < 0.85)); });

for (const key of keys) {
  const sP = plusStreet(key.r), sM = minusStreet(key.r), facP = facadeFor(sP), facM = facadeFor(sM);
  if (!key.accent && key.catIdx === undefined && !key.park) { key.city = col(pick(lookOf(sP).walls)); key.city2 = col(pick(lookOf(sM).walls)); }
  if (key.accent) key.city = col(key.accent.bg).lerp(col(pick(lookOf(sP).walls)), 0.82);
  if (key.catIdx !== undefined) key.city = col(key.capHex).lerp(col(pick(lookOf(sP).walls)), 0.72);   // a faded painted-plaster hint of the street's colour
  key.city2 ||= key.city;
  const ox = Math.floor(rng() * 8) / 8, oy = 0; // oy = 0 keeps the shop row on the ground floor
  const side = (cols, fac) => {
    const rep = [Math.max(1, Math.round(cols * 2.2)) / 8, Math.max(1, Math.round(key.h1 * 2.5)) / 12];
    const [map, emis] = [fac.map.clone(), fac.emis.clone()];
    [map, emis].forEach((t) => { t.repeat.set(...rep); t.offset.set(ox, oy); t.needsUpdate = true; });
    return withCity(toon({ color: col(key.capHex), map, emissive: 0xffffff, emissiveMap: emis, emissiveIntensity: 0 }));
  };
  const front = side(key.w1, facP), back = side(key.w1, facM), endM = rng() < 0.5, depth = side(key.d1, endM ? facM : facP);
  key.cityD = endM ? key.city2 : key.city;
  const top = toon({ map: key.park ? null : legendTexture(key), color: key.park ? col(key.capHex) : 0xffffff });
  const bottom = new THREE.MeshBasicMaterial({ color: INK });
  key.mats = { front, back, depth, top };
  key.mesh = new THREE.Mesh(capGeo, [depth, depth, top, bottom, front, back]);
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
    sp.userData = { key, base: 1, occ: 1 };
    signScene.add(sp);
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
  const tr = new THREE.Group(); tr.position.set((i / 8 - 0.5) * (park.w1 - 0.6) + (rng() - 0.5) * 0.2, 0, (rng() - 0.5) * 0.5);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.4, 6), toon({ color: '#7a5a3e' })); trunk.position.y = 0.2; tr.add(trunk);
  for (let j = 0; j < 5; j++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13 + rng() * 0.08, 1), toon({ color: pick(['#6f9a6a', '#83a876', '#5f8a66', '#97b27e']) })); b.position.set((rng() - 0.5) * 0.22, 0.45 + rng() * 0.2, (rng() - 0.5) * 0.22); b.castShadow = true; tr.add(b); }
  trees.add(tr);
}
scene.add(trees);

// streets: paving, lamps, glow
const GATE_X = [...Array(5)].map((_, k) => (k % 2 ? 2.6 : -2.4) + (rng() - 0.5) * 0.6);
const cityW = 15 * SPREAD_X + 0.6;
const STREET_TEX = streetTexture();
const streets = [];
const lampPos = [];
for (let k = 0; k < 5; k++) {
  const z = streetZ(k);
  const t = STREET_TEX.clone(); t.repeat.set(cityW / 4, 1); t.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(cityW, PITCH_Z - BLOCK_D), toon({ map: t, transparent: true, opacity: 0, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.006, z); m.receiveShadow = true; scene.add(m); streets.push(m);
  for (let x = -cityW / 2 + 0.6, j = 0; x < cityW / 2; x += 1.55, j++) if (Math.abs(x - GATE_X[k]) > 0.5) lampPos.push(new THREE.Vector3(x, 0, z + (j % 2 ? 0.56 : -0.56)));
}
const poleGeo = new THREE.CylinderGeometry(0.022, 0.028, 1, 6); poleGeo.translate(0, 0.5, 0);
const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshBasicMaterial({ color: INK }), lampPos.length);
lampPos.forEach((p, i) => poles.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, 0, p.z)));
const lampsGroup = new THREE.Group(); lampsGroup.add(poles); scene.add(lampsGroup);
// ───────────────────────── old Cairo: rooftops, landmarks, street life
const dummy = new THREE.Object3D();
const SAND = toon({ color: '#e6cfa2' }), SAND_D = toon({ color: '#cfb083' });
const GOLD = new THREE.MeshBasicMaterial({ color: '#d9a64a', toneMapped: false });
const TURQ = toon({ color: '#7fbcb0' }), TURQ_D = toon({ color: '#5e9f97' });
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
  piece(new THREE.SphereGeometry(0.1, 16, 12), TURQ, 1.86, g).scale.set(1, 1.35, 1);
  piece(new THREE.ConeGeometry(0.018, 0.16, 6), GOLD, 2.06, g, 0);
  [1.1, 1.56].forEach((y, i) => { const ring = new THREE.Mesh(new THREE.TorusGeometry(i ? 0.17 : 0.21, 0.012, 6, 28), GOLD); ring.rotation.x = Math.PI / 2; ring.position.y = y; g.add(ring); });
  g.scale.setScalar(s); return g;
}
// a turquoise dome on an arcaded drum, with little satellite domes around it
const drumTex = (() => { const [c, g] = cnv(256, 64); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 64); for (let x = 8; x < 256; x += 32) { archPath(g, x, 14, 16, 40); g.fillStyle = '#5a4a3c'; g.fill(); } g.fillStyle = 'rgba(70,140,150,.6)'; g.fillRect(0, 0, 256, 6); const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(2, 1); return t; })();
const DRUM = toon({ color: '#ecdcc0', map: drumTex });
function dome(r = 0.38, sats = true) {
  const g = new THREE.Group();
  piece(new THREE.CylinderGeometry(r * 1.05, r * 1.1, 0.12, 24), SAND_D, 0.06, g);
  piece(new THREE.CylinderGeometry(r * 0.92, r * 0.95, 0.22, 24), DRUM, 0.23, g);
  const d = piece(new THREE.SphereGeometry(r * 0.92, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), TURQ, 0.34, g); d.scale.set(1, 1.2, 1);
  for (let i = 0; i < 12; i++) { const rib = new THREE.Mesh(new THREE.TorusGeometry(r * 0.92, 0.004, 4, 24, Math.PI / 2), TURQ_D); rib.position.y = 0.34; rib.scale.set(1, 1.2, 1); rib.rotation.set(0, (i / 12) * Math.PI * 2, Math.PI / 2); rib.rotateX(0); g.add(rib); }
  piece(new THREE.CylinderGeometry(0.012, 0.02, 0.16, 6), GOLD, 0.34 + r * 1.1 + 0.08, g, 0);
  piece(new THREE.SphereGeometry(0.03, 10, 8), GOLD, 0.34 + r * 1.1 + 0.17, g, 0);
  if (sats) [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([sx, sz]) => { const sd = dome(r * 0.42, false); sd.position.set(sx * r * 1.25, 0, sz * r * 1.25); g.add(sd); });
  return g;
}
const landmarks = [];
if (mosqueHost) { const g = new THREE.Group(); g.add(dome(0.42)); const mn = minaret(1.7); mn.position.set(mosqueHost.w1 / 2 - 0.2, 0, -0.32); g.add(mn); scene.add(g); landmarks.push({ g, host: mosqueHost }); }
minaretHosts.forEach((h, i) => { const g = new THREE.Group(); g.add(i % 2 ? minaret(1.5) : dome(0.34)); if (i % 2 === 0) { const mn = minaret(1.25); mn.position.set(h.w1 / 2 - 0.18, 0, 0.3); g.add(mn); } scene.add(g); landmarks.push({ g, host: h }); });
// ── rooftops that tell you which street you are on ──────────────────────
const R_WHITE = toon({ color: '#f1ece0' }), R_DARK = new THREE.MeshBasicMaterial({ color: '#2b3442' }), R_BRASS = toon({ color: '#c9a25a' });
const R_WOOD = toon({ color: '#8a5a34' }), R_WOOD_D = toon({ color: '#6a4428' }), R_BRICK = toon({ color: '#b8664a' }), R_STEEL = toon({ color: '#a9b0b2' }), R_RUST = toon({ color: '#a8673e' });
const R_VINE = toon({ color: '#6f9a6a' });
const loftTex = (() => { const [c, g] = cnv(128, 128); lattice(g, 0, 0, 128, 128, '#3b2a20', '#c9a274'); g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(0, 0, 128, 128); return tex(c); })();
const R_LOFT = toon({ map: loftTex });
const R_TENT = toon({ map: flagTexFor('#d8503a') });
function flagTexFor(c) { const [cv, g] = cnv(128, 128); g.fillStyle = c; g.fillRect(0, 0, 128, 128); g.fillStyle = '#f6e7c4'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(16 + i * 32, 16 + j * 32, 7, 0, Math.PI * 2); g.fill(); } g.strokeStyle = '#2a4f9e'; g.lineWidth = 4; for (let i = 0; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); } return tex(cv); }
const rbox = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const rcyl = (r0, r1, h, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n);

const ROOF_PROPS = {
  science: [
    () => { // a little observatory: drum, white dome, open slit, brass telescope
      const g = new THREE.Group();
      piece(rcyl(0.2, 0.21, 0.14, 20), R_WHITE, 0.07, g);
      piece(new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), R_WHITE, 0.14, g);
      const slit = new THREE.Mesh(rbox(0.06, 0.2, 0.06), R_DARK); slit.position.set(0, 0.25, 0.15); slit.rotation.x = -0.75; g.add(slit);
      const tube = piece(rcyl(0.022, 0.03, 0.3, 10), R_BRASS, 0, g, 0.08); tube.position.set(0, 0.32, 0.12); tube.rotation.x = 0.8;
      return g;
    },
    () => { // a weather mast with cups and a vane
      const g = new THREE.Group();
      piece(rcyl(0.012, 0.016, 0.55, 6), R_STEEL, 0.275, g, 0.1);
      const arm = piece(rbox(0.22, 0.012, 0.012), R_STEEL, 0.5, g, 0); arm.rotation.y = 0.6;
      [-1, 1].forEach((s) => { const cup = piece(new THREE.SphereGeometry(0.025, 8, 6), R_BRASS, 0.5, g, 0); cup.position.x = s * 0.1; });
      const vane = piece(new THREE.ConeGeometry(0.02, 0.1, 4), R_BRASS, 0.58, g, 0); vane.rotation.z = Math.PI / 2;
      piece(rbox(0.16, 0.1, 0.16), R_WHITE, 0.05, g);
      return g;
    },
  ],
  learning: [
    () => { // a wooden pigeon loft on stilts, the Cairo rooftop classic
      const g = new THREE.Group();
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => { const p = piece(rcyl(0.012, 0.012, 0.32, 5), R_WOOD_D, 0.16, g, 0); p.position.x = x * 0.12; p.position.z = z * 0.12; });
      piece(rbox(0.3, 0.26, 0.3), R_LOFT, 0.45, g, 0.05);
      const roof = piece(new THREE.ConeGeometry(0.25, 0.14, 4), R_WOOD_D, 0.65, g, 0.06); roof.rotation.y = Math.PI / 4;
      const perch = piece(rbox(0.44, 0.012, 0.012), R_WOOD, 0.36, g, 0); perch.position.z = 0.17;
      return g;
    },
    () => { // a vine-covered pergola
      const g = new THREE.Group();
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => { const p = piece(rcyl(0.012, 0.012, 0.3, 5), R_WOOD, 0.15, g, 0); p.position.x = x * 0.18; p.position.z = z * 0.12; });
      for (let i = -2; i <= 2; i++) { const s = piece(rbox(0.012, 0.012, 0.32), R_WOOD, 0.3, g, 0); s.position.x = i * 0.09; }
      for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06 + rng() * 0.04, 0), R_VINE); b.position.set((rng() - 0.5) * 0.36, 0.32, (rng() - 0.5) * 0.24); g.add(b); }
      return g;
    },
  ],
  tools: [
    () => { // brick chimney and a satellite dish
      const g = new THREE.Group();
      piece(rbox(0.12, 0.42, 0.12), R_BRICK, 0.21, g);
      piece(rbox(0.15, 0.04, 0.15), R_DARK, 0.44, g, 0);
      const dish = piece(new THREE.SphereGeometry(0.11, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), R_STEEL, 0.16, g, 0.06); dish.position.x = 0.22; dish.rotation.set(-1.0, 0.4, 0);
      const st = piece(rcyl(0.01, 0.01, 0.16, 5), R_STEEL, 0.08, g, 0); st.position.x = 0.22;
      return g;
    },
    () => { // a rusty water tank on legs
      const g = new THREE.Group();
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => { const p = piece(rbox(0.015, 0.14, 0.015), R_STEEL, 0.07, g, 0); p.position.x = x * 0.09; p.position.z = z * 0.09; });
      const t = piece(rcyl(0.12, 0.12, 0.2, 14), R_RUST, 0.25, g); t.rotation.z = Math.PI / 2;
      return g;
    },
  ],
  fun: [
    () => { // a cluster of striped café umbrellas
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const c = ['#e8467c', '#2fb3a0', '#f2b233', '#9a6cc8', '#4aa3ff'][Math.floor(rng() * 5)];
        const u = new THREE.Group(); u.position.set((i - 1) * 0.2, 0, (rng() - 0.5) * 0.15);
        piece(rcyl(0.006, 0.006, 0.24, 4), R_WHITE, 0.12, u, 0);
        piece(new THREE.ConeGeometry(0.13, 0.07, 8), toon({ color: c }), 0.26, u, 0.05);
        g.add(u);
      }
      return g;
    },
    () => { // a khayamiya tent
      const g = new THREE.Group();
      piece(rbox(0.3, 0.16, 0.24), R_TENT, 0.08, g, 0.05);
      const r = piece(new THREE.ConeGeometry(0.24, 0.16, 4), R_TENT, 0.24, g, 0.05); r.rotation.y = Math.PI / 4;
      return g;
    },
  ],
};
// a ferris wheel over the fun street; it keeps turning, so it stays out of the static batch
let ferris = null;
function ferrisWheel() {
  const g = new THREE.Group(), R = 0.5, wheel = new THREE.Group(); wheel.userData.dynamic = true;
  [-1, 1].forEach((s) => { [-1, 1].forEach((f) => { const leg = piece(rcyl(0.012, 0.016, 0.72, 5), R_WHITE, 0, g, 0.08); leg.position.set(f * 0.2, 0.34, s * 0.07); leg.rotation.z = -f * 0.3; }); });
  wheel.position.y = 0.66;
  [-1, 1].forEach((s) => { const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.012, 6, 48), R_WHITE); ring.position.z = s * 0.06; wheel.add(ring); });
  for (let i = 0; i < 8; i++) { const sp = new THREE.Mesh(rbox(0.008, R * 2, 0.008), R_WHITE); sp.rotation.z = (i / 8) * Math.PI; wheel.add(sp); }
  wheel.add(new THREE.Mesh(rcyl(0.03, 0.03, 0.16, 10).rotateX(Math.PI / 2), R_BRASS));
  const cabins = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, cab = new THREE.Group(); cab.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    const b = new THREE.Mesh(rbox(0.08, 0.07, 0.08), toon({ color: ['#e8467c', '#2fb3a0', '#f2b233', '#9a6cc8'][i % 4] })); b.position.y = -0.05; outline(b, 0.1); cab.add(b);
    wheel.add(cab); cabins.push(cab);
  }
  g.add(wheel);
  ferris = { wheel, cabins };
  return g;
}
{
  const roofFree = (q) => !q.park && !q.app && q.catIdx === undefined && !q.host;
  // the widest free building on the fun street's row carries the wheel
  const funK = CATEGORIES.slice(0, STREETS).findIndex((c) => c.id === 'fun');
  if (funK >= 0) {
    const row = keys.filter((q) => q.r === 4 - funK && roofFree(q)).sort((a, b) => b.w1 - a.w1);
    const host = row[0];
    if (host) { host.host = 'wheel'; const g = ferrisWheel(); scene.add(g); landmarks.push({ g, host }); }
  }
  for (const k of keys) {
    if (!roofFree(k)) continue;
    const id = CATEGORIES[Math.min(STREETS - 1, plusStreet(k.r))]?.id, list = ROOF_PROPS[id];
    if (!list || rng() > 0.55) continue;
    const g = new THREE.Group(), p = pick(list)();
    p.position.set((rng() - 0.5) * Math.max(0, k.w1 - 0.6), 0, (rng() - 0.5) * 0.3); p.rotation.y = (rng() - 0.5) * 1.2;
    g.add(p); scene.add(g); landmarks.push({ g, host: k });
  }
}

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
  const lattices = (st) => ['islam', 'learning'].includes(CATEGORIES[Math.min(STREETS - 1, st)]?.id);
  const sides = [k.r > 0 && lattices(minusStreet(k.r)) ? -1 : 0, k.r < 5 && lattices(plusStreet(k.r)) ? 1 : 0].filter(Boolean);
  if (!sides.length) continue;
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
const cablePts = [], bulbPts = [], lanternSlots = [], flagSlots = [], laundrySlots = [];
const HALF = (PITCH_Z - BLOCK_D) / 2 + 0.05;
for (let k = 0; k < 5; k++) {
  const zc = streetZ(k);
  for (let x = -cityW / 2 + 0.7, i = 0; x < cityW / 2 - 0.4; x += 0.95 + rng() * 0.3, i++) {
    if (Math.abs(x - GATE_X[k]) < 0.55) continue;
    const y0 = 2.05 + rng() * 0.3, sag = 0.12 + rng() * 0.1, skew = (rng() - 0.5) * 0.5;
    const at = (f) => { const z = zc - HALF + f * 2 * HALF; return new THREE.Vector3(x + skew * (f - 0.5), y0 - sag * (1 - (2 * f - 1) ** 2), z); };
    for (let s = 0; s < 10; s++) cablePts.push(at(s / 10), at((s + 1) / 10));
    const L = lookOf(k), kind = L.deco[i % L.deco.length];
    if (kind === 0) for (let s = 1; s < 8; s++) bulbPts.push(at(s / 8).add(new THREE.Vector3(0, -0.02, 0)));
    if (kind === 1) lanternSlots.push({ p: at(0.5), c: pick(['#ff5a3c', '#3fd07a', '#4aa3ff', '#ffc23d', '#ff7ad1', '#ffe08a']), ph: rng() * 6 });
    if (kind === 1 && rng() < 0.6) lanternSlots.push({ p: at(0.22), c: pick(['#ffc23d', '#ff5a3c', '#3fd07a']), ph: rng() * 6, s: 0.75 });
    if (kind === 3) for (let s = 1; s < 6; s++) if (rng() < 0.85) laundrySlots.push({ p: at(s / 6), c: pick(['#f4ecdf', '#f4ecdf', '#c8402f', '#2a4f9e', '#f2b233', '#2f6b4f']), shirt: rng() < 0.55, ph: rng() * 6 });
    if (kind === 2) for (let s = 1; s < 8; s++) flagSlots.push({ p: at(s / 8), c: L.flags[(s + i) % L.flags.length] });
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
// washing on the line, like the logo: shirts and towels
const shirtGeo = new THREE.ShapeGeometry(new THREE.Shape([[-0.06, 0], [-0.02, 0], [0, -0.012], [0.02, 0], [0.06, 0], [0.085, -0.04], [0.06, -0.055], [0.045, -0.04], [0.045, -0.15], [-0.045, -0.15], [-0.045, -0.04], [-0.06, -0.055], [-0.085, -0.04]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateY(Math.PI / 2);
const towelGeo = new THREE.PlaneGeometry(0.1, 0.15).translate(0, -0.075, 0).rotateY(Math.PI / 2);
const clothMat = toon({ color: 0xffffff, side: THREE.DoubleSide, transparent: true });
const laundry = [true, false].map((sh) => { const sl = laundrySlots.filter((l) => l.shirt === sh); const m = new THREE.InstancedMesh(sh ? shirtGeo : towelGeo, clothMat, Math.max(1, sl.length)); m.count = sl.length; sl.forEach((l, i) => m.setColorAt(i, col(l.c))); m.frustumCulled = false; decoGroup.add(m); return { m, sl }; });

// Bab Zuwayla-style gates over the lanes: a stone wall with a tall pointed arch, a carved hood,
// a tiled panel above, a hanging lantern, and (on the Islam street) twin minarets.
const gateGroup = new THREE.Group(); scene.add(gateGroup);
const gateStone = (() => {
  const [c, g] = cnv(256, 256); g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 12; i++) { const x = rng() * 256, y = rng() * 256, r = 30 + rng() * 60, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(160,110,60,.12)'); gr.addColorStop(1, 'rgba(160,110,60,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let y = 0, row = 0; y < 256; y += 32, row++) { pen(g, 0, y, 256, y, 1.2, 0.55); for (let x = row % 2 ? 20 : 60; x < 256; x += 80) pen(g, x, y, x, y + 32, 1.2, 0.55); }
  const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.6, 1.6); return t;
})();
const tileTex = (() => {
  const [c, g] = cnv(256, 96); g.fillStyle = '#2f6f86'; g.fillRect(0, 0, 256, 96);
  for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(90,170,180,${0.15 + rng() * 0.2})`; g.beginPath(); g.ellipse(rng() * 256, rng() * 96, 10 + rng() * 20, 6 + rng() * 10, rng() * 3, 0, Math.PI * 2); g.fill(); }
  g.lineCap = 'round';
  for (let x = 0; x < 256; x += 64) {   // gold scrolls, cream rosettes
    g.strokeStyle = '#d4a04a'; g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(x, 48); g.bezierCurveTo(x + 10, 14, x + 30, 14, x + 32, 40); g.bezierCurveTo(x + 34, 62, x + 54, 82, x + 64, 48); g.stroke();
    g.beginPath(); g.arc(x + 20, 30, 7, 0, Math.PI * 1.5); g.arc(x + 46, 68, 7, Math.PI, Math.PI * 2.5); g.stroke();
    g.fillStyle = '#f3e6c4'; for (let p = 0; p < 6; p++) { const a = p * Math.PI / 3; g.beginPath(); g.ellipse(x + 32 + Math.cos(a) * 7, 48 + Math.sin(a) * 7, 4, 2.2, a, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#d4a04a'; g.beginPath(); g.arc(x + 32, 48, 3, 0, Math.PI * 2); g.fill();
  }
  g.strokeStyle = '#c8923a'; g.lineWidth = 6; g.strokeRect(3, 3, 250, 90); g.strokeStyle = 'rgba(74,54,40,.5)'; g.lineWidth = 1.5; g.strokeRect(8, 8, 240, 80);
  return tex(c);
})();
const gateMat = toon({ color: '#ecd6ae', map: gateStone });
const hoodTile = (() => { const t = tileTex.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.needsUpdate = true; return t; })();
const hoodMat = toon({ map: hoodTile });
function gateGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-1.0, 0); s.lineTo(-0.5, 0); s.lineTo(-0.5, 1.9);
  s.quadraticCurveTo(-0.5, 2.38, 0, 2.62); s.quadraticCurveTo(0.5, 2.38, 0.5, 1.9);
  s.lineTo(0.5, 0); s.lineTo(1.0, 0); s.lineTo(1.0, 3.2); s.lineTo(-1.0, 3.2); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.55, bevelEnabled: false }).translate(0, 0, -0.275).rotateY(Math.PI / 2);
}
function hoodGeometry() { // the carved hood: stepped rings set back inside the arch
  const geos = [];
  for (let i = 0; i < 4; i++) {
    const r = 0.48 - i * 0.08, s = new THREE.Shape();
    s.moveTo(-r, 1.9 - i * 0.02); s.quadraticCurveTo(-r, 2.38 - i * 0.03, 0, 2.6 - i * 0.05); s.quadraticCurveTo(r, 2.38 - i * 0.03, r, 1.9 - i * 0.02);
    s.lineTo(r - 0.06, 1.9 - i * 0.02); s.quadraticCurveTo(r - 0.06, 2.32 - i * 0.03, 0, 2.52 - i * 0.05); s.quadraticCurveTo(-r + 0.06, 2.32 - i * 0.03, -r + 0.06, 1.9 - i * 0.02); s.closePath();
    geos.push(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }).translate(0, 0, 0.16 - i * 0.1).rotateY(Math.PI / 2));
  }
  return mergeGeometries(geos);
}
const GATE_GEO = gateGeometry(), HOOD_GEO = hoodGeometry();
const gates = [];
for (let k = 0; k < STREETS; k++) {
  const g = new THREE.Group(); g.position.set(GATE_X[k], 0, streetZ(k)); gateGroup.add(g);
  const wall = new THREE.Mesh(GATE_GEO, gateMat); wall.castShadow = wall.receiveShadow = true; outline(wall, 0.012); g.add(wall);
  [-1, 1].forEach((s) => { const h = new THREE.Mesh(HOOD_GEO, hoodMat); h.position.x = s * 0.2; h.castShadow = true; g.add(h); });
  [-1, 1].forEach((s) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.42), toon({ map: tileTex })); panel.position.set(s * 0.281, 2.85, 0); panel.rotation.y = s * Math.PI / 2; g.add(panel);
    [-0.72, 0.72].forEach((z) => { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.24), new THREE.MeshBasicMaterial({ color: '#3b2a20' })); w.position.set(s * 0.281, 2.0, z); w.rotation.y = s * Math.PI / 2; g.add(w); });
  });
  for (let z = -0.9; z <= 0.91; z += 0.2) { const mer = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.11), gateMat); mer.position.set(0, 3.26, z); outline(mer, 0.05); g.add(mer); }
  // the lantern under the arch
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 4), new THREE.MeshBasicMaterial({ color: INK })); chain.position.y = 2.52; g.add(chain);
  const lan = new THREE.Mesh(fanousGeo, new THREE.MeshBasicMaterial({ color: '#ffd28a', toneMapped: false })); lan.position.y = 2.46; lan.scale.setScalar(0.9); g.add(lan);
  const lanHull = new THREE.Mesh(fanousGeo, INK_MAT); lanHull.scale.set(1.3, 1.08, 1.3); lan.add(lanHull);
  if (CATEGORIES[k]?.id === 'islam') [-0.72, 0.72].forEach((z) => { const mn = minaret(0.75); mn.position.set(0, 3.2, z); g.add(mn); });
  gates.push({ g, lan });
}

// people in galabiyas and headscarves, strolling the lanes
const robeGeo = new THREE.LatheGeometry([[0, 0], [0.07, 0], [0.068, 0.04], [0.056, 0.15], [0.05, 0.19], [0.032, 0.205], [0, 0.208]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
const headGeo = new THREE.SphereGeometry(0.03, 12, 10).translate(0, 0.235, 0);
const capGeo2 = new THREE.SphereGeometry(0.031, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.24, 0);
const walkers = [];
for (let k = 0; k < STREETS; k++) for (let i = 0; i < 14; i++) walkers.push({ x: (rng() - 0.5) * (cityW - 1), z: streetZ(k) + (rng() - 0.5) * 0.8, v: (rng() < 0.5 ? -1 : 1) * (0.06 + rng() * 0.08), ph: rng() * 6, s: 0.85 + rng() * 0.3 });
const ROBES = ['#f4efe4', '#f4efe4', '#ece3d0', '#e9e4da', '#8fb0c4', '#d98a4e', '#6f8fa8', '#c8613f', '#b8a27a'];
const robes = new THREE.InstancedMesh(robeGeo, toon({ color: 0xffffff }), walkers.length);
const robeHull = new THREE.InstancedMesh(robeGeo.clone().scale(1.18, 1.04, 1.18), INK_MAT, walkers.length);
const heads = new THREE.InstancedMesh(headGeo, toon({ color: '#9b6a48' }), walkers.length);
const caps = new THREE.InstancedMesh(capGeo2, toon({ color: 0xffffff }), walkers.length);
walkers.forEach((w, i) => { robes.setColorAt(i, col(pick(ROBES))); caps.setColorAt(i, col(rng() < 0.7 ? '#f6f1e6' : pick(['#3b4a6a', '#8a3a2a', '#e8d6b0']))); });
[robes, robeHull, heads, caps].forEach((m) => { m.castShadow = m !== robeHull; m.frustumCulled = false; });
const peopleGroup = new THREE.Group(); peopleGroup.add(robes, robeHull, heads, caps); scene.add(peopleGroup);
let lastWalk = 0;
function updateLife(T, time) {
  const s = smooth(0.8, 1, T);
  gateGroup.visible = s > 0.01;
  gates.forEach(({ g }) => { g.scale.set(1, Math.max(0.001, s), 1); });
  peopleGroup.visible = s > 0.01;
  const dt = Math.min(0.05, time - lastWalk); lastWalk = time;
  if (!peopleGroup.visible) return;
  walkers.forEach((w, i) => {
    w.x += w.v * dt; if (w.x > cityW / 2 - 0.3) w.x = -cityW / 2 + 0.3; if (w.x < -cityW / 2 + 0.3) w.x = cityW / 2 - 0.3;
    dummy.position.set(w.x, Math.abs(Math.sin(time * 7 + w.ph)) * 0.008, w.z);
    dummy.rotation.set(0, 0, Math.sin(time * 7 + w.ph) * 0.04); dummy.scale.set(w.s, w.s * s, w.s); dummy.updateMatrix();
    robes.setMatrixAt(i, dummy.matrix); robeHull.setMatrixAt(i, dummy.matrix); heads.setMatrixAt(i, dummy.matrix); caps.setMatrixAt(i, dummy.matrix);
  });
  [robes, robeHull, heads, caps].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
}

// birds wheeling over the city, like the flocks in the paintings
const birdGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.09, 0.03, 0), new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.02, -0.01, 0), new THREE.Vector3(0.09, 0.03, 0), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, -0.01, 0)]);
birdGeo.setIndex([0, 1, 2, 3, 4, 5]); birdGeo.computeVertexNormals();
const birdMat = new THREE.MeshBasicMaterial({ color: '#5a4636', side: THREE.DoubleSide, transparent: true });
const birds = new THREE.InstancedMesh(birdGeo, birdMat, 46); birds.frustumCulled = false; scene.add(birds);
const flock = [...Array(46)].map((_, i) => ({ r: 3 + rng() * 6, h: 4.2 + rng() * 2.2, w: (0.12 + rng() * 0.1) * (i % 5 ? 1 : -1), ph: rng() * 6.28, f: 9 + rng() * 5, s: 0.7 + rng() * 0.6, cx: (rng() - 0.5) * 6, cz: (rng() - 0.5) * 4 }));
function updateBirds(T, time) {
  const s = smooth(0.85, 1, T); birds.visible = s > 0.01; birdMat.opacity = s; if (!birds.visible) return;
  flock.forEach((b, i) => {
    const a = b.ph + time * b.w; dummy.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(time * 0.7 + b.ph) * 0.3, b.cz + Math.sin(a) * b.r);
    dummy.rotation.set(0, -a + (b.w > 0 ? 0 : Math.PI), 0); const flap = Math.sin(time * b.f + b.ph); dummy.scale.set(b.s, b.s * (0.4 + 0.8 * flap), b.s); dummy.updateMatrix(); birds.setMatrixAt(i, dummy.matrix);
  });
  birds.instanceMatrix.needsUpdate = true;
}

// bollards along the kerbs
const bollardPos = [];
for (let k = 0; k < 5; k++) for (let x = -cityW / 2 + 0.4; x < cityW / 2; x += 0.42) if (rng() < 0.7 && Math.abs(x - GATE_X[k]) > 0.45) [-1, 1].forEach((s) => bollardPos.push([x, streetZ(k) + s * (HALF - 0.12)]));
const bollardGeo = mergeGeometries([new THREE.CylinderGeometry(0.022, 0.026, 0.14, 6).translate(0, 0.07, 0), new THREE.SphereGeometry(0.026, 8, 6).translate(0, 0.14, 0)]);
const bollards = new THREE.InstancedMesh(bollardGeo, toon({ color: '#8a6a4a' }), bollardPos.length);
bollardPos.forEach(([x, z], i) => bollards.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, z)));
bollards.castShadow = true;

let lastCityT = -1;
let nightAmt = 0;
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
  balcMat.emissiveIntensity = (0.15 + 0.85 * nightAmt) * smooth(0.6, 1, T);
  const sd = smooth(0.82, 1, T);
  decoGroup.visible = sd > 0.01;
  cableMat.opacity = lanternMat.opacity = flagMat.opacity = clothMat.opacity = sd; bulbMat.opacity = sd * (0.3 + 0.7 * nightAmt);
  if (decoGroup.visible) {
    lanternSlots.forEach((l, i) => { dummy.position.copy(l.p); dummy.rotation.set(Math.cos(time * 1.1 + l.ph) * 0.07, 0, Math.sin(time * 1.4 + l.ph) * 0.13); dummy.scale.setScalar(l.s || 1); dummy.updateMatrix(); lanterns.setMatrixAt(i, dummy.matrix); lanternHull.setMatrixAt(i, dummy.matrix); });
    lanterns.instanceMatrix.needsUpdate = lanternHull.instanceMatrix.needsUpdate = true;
    laundry.forEach(({ m, sl }) => { sl.forEach((l, i) => { dummy.position.copy(l.p); dummy.rotation.set(Math.sin(time * 1.3 + l.ph) * 0.18, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }); m.instanceMatrix.needsUpdate = true; });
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
  g.fillStyle = '#f2b233'; g.font = '700 70px "Reem Kufi"'; g.textAlign = 'right'; g.fillText('حارات', 484, 370);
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

// the person at the desk: a sculpted, toon-shaded figure that types (gone once we take their seat)
// Built facing -z (toward the keyboard and window). 1 unit ≈ 3 cm.
const person = new THREE.Group(); room.add(person);
person.position.set(0, -9.8, 15.5);
const HULL = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
HULL.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += normal * 0.11;'); };
HULL.customProgramCacheKey = () => 'ink-hull';
const PM = {
  skin: toon({ color: '#e6a67e' }), skinDk: toon({ color: '#c98463' }),
  hair: toon({ color: '#2b2036' }), hairHi: toon({ color: '#4d3a62' }),
  hood: toon({ color: '#2f7d78' }), hoodLt: toon({ color: '#3b938c' }), hoodDk: toon({ color: '#256560' }),
  jeans: toon({ color: '#2d3a5c' }), shoe: toon({ color: '#ece3cf' }), sole: toon({ color: '#c8402f' }),
  phones: toon({ color: '#ff6b5e' }), phonesDk: toon({ color: '#2a2433' }),
  white: new THREE.MeshBasicMaterial({ color: '#fbf6ea' }), iris: new THREE.MeshBasicMaterial({ color: '#5a3424' }),
  pupil: new THREE.MeshBasicMaterial({ color: '#140c10' }), ink: new THREE.MeshBasicMaterial({ color: INK }),
  lip: toon({ color: '#c86a62' }), string: toon({ color: '#efe7d2' }),
  blush: new THREE.MeshBasicMaterial({ color: '#ff7f7f', transparent: true, opacity: 0.28, depthWrite: false }),
  chair: toon({ color: '#3a2f4a' }), chairLt: toon({ color: '#4c3f60' }), metal: toon({ color: '#6c6f80' }),
};
// a mesh with an ink hull (the hull shares the geometry and extrudes along normals)
function part(geo, mat, parent, ink = true) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; parent.add(m);
  if (ink) m.add(new THREE.Mesh(geo, HULL));
  return m;
}
const Y_UP = new THREE.Vector3(0, 1, 0);
function between(m, a, b) { const d = new THREE.Vector3().subVectors(b, a); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(Y_UP, d.normalize()); }
function capsule(r, len, mat, parent, a, b, ink = true) { const m = part(new THREE.CapsuleGeometry(r, len, 6, 16), mat, parent, ink); if (a) between(m, a, b); return m; }
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ── chair
const chair = new THREE.Group(); person.add(chair);
part(new RoundedBoxGeometry(13, 2.2, 12.5, 3, 0.8), PM.chair, chair).position.set(0, -1.1, 0.5);
const back = part(new RoundedBoxGeometry(12, 18, 2.2, 3, 1), PM.chair, chair); back.position.set(0, 11, 7.6); back.rotation.x = 0.12;
part(new RoundedBoxGeometry(9.5, 13, 0.8, 2, 0.35), PM.chairLt, back).position.set(0, 0.5, -1.2);
part(new THREE.CylinderGeometry(0.8, 0.8, 11, 12), PM.metal, chair).position.set(0, -7.5, 0.5);
for (let i = 0; i < 5; i++) {
  const a = i / 5 * Math.PI * 2, leg = part(new RoundedBoxGeometry(1.2, 0.9, 8, 2, 0.3), PM.chair, chair);
  leg.position.set(Math.sin(a) * 4, -13, 0.5 + Math.cos(a) * 4); leg.rotation.y = a;
  part(new THREE.SphereGeometry(0.9, 12, 8), PM.phonesDk, chair).position.set(Math.sin(a) * 7.8, -14.8, 0.5 + Math.cos(a) * 7.8);
}

// ── legs (jeans, sneakers)
[-1, 1].forEach((s) => {
  const hip = V(s * 2.5, 2.3, 0), knee = V(s * 3.1, 2.8, -13.5), ankle = V(s * 3.4, -13.6, -15);
  capsule(2.25, 12.8, PM.jeans, person, hip, knee);
  capsule(1.75, 15.2, PM.jeans, person, knee, ankle);
  { const hem = part(new THREE.TorusGeometry(1.7, 0.35, 8, 20), PM.jeans, person); hem.position.set(s * 3.4, -13.2, -15); hem.rotation.x = Math.PI / 2; }
  const shoe = part(new RoundedBoxGeometry(2.8, 2, 5.4, 3, 0.8), PM.shoe, person); shoe.position.set(s * 3.45, -15.2, -16.2);
  part(new RoundedBoxGeometry(2.9, 0.5, 5.6, 2, 0.2), PM.sole, shoe, false).position.set(0, -1, 0);
});

// ── torso: a lathed hoodie body, leaning toward the keys
const chest = new THREE.Group(); person.add(chest); chest.position.set(0, 1.5, 0.4); chest.rotation.x = -0.16;
{
  const prof = [[0.01, -0.4], [4.3, -0.4], [4.6, 0.6], [5.1, 3.5], [5.5, 8], [5.8, 12], [5.6, 14.6], [4.6, 16.4], [2.8, 17.4], [1.6, 17.7], [0.01, 17.7]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(prof, 40); g.scale(1, 1, 0.68); g.computeVertexNormals();
  part(g, PM.hood, chest);
  part(new THREE.TorusGeometry(4.45, 0.55, 10, 40), PM.hoodDk, chest).position.set(0, 0.1, 0); chest.children.at(-1).scale.set(1, 0.68, 1); chest.children.at(-1).rotation.x = Math.PI / 2;
  // pocket and fold lines
  const pocket = part(new RoundedBoxGeometry(7.4, 3.8, 0.5, 2, 0.2), PM.hoodDk, chest); pocket.position.set(0, 4.2, -3.55); pocket.rotation.x = 0.06;
  [[-2.6, 9.5, 0.5], [2.4, 10.8, -0.45], [-0.8, 12.4, 0.2]].forEach(([x, y, r]) => { const f = part(new THREE.CapsuleGeometry(0.09, 3.2, 3, 6), PM.ink, chest, false); f.position.set(x, y, -3.92); f.rotation.z = Math.PI / 2 + r; });
  // hood bunched around the neck and at the back
  const collar = part(new THREE.TorusGeometry(2.55, 1.05, 12, 32), PM.hoodLt, chest); collar.position.set(0, 17.3, 0.35); collar.rotation.x = Math.PI / 2 - 0.15;
  const hoodBack = part(new THREE.SphereGeometry(3.1, 24, 16), PM.hoodLt, chest); hoodBack.position.set(0, 16.4, 3.2); hoodBack.scale.set(1.15, 0.8, 0.75);
  // drawstrings with aglets
  [-1, 1].forEach((s) => { capsule(0.14, 3.6, PM.string, chest, V(s * 0.95, 16.4, -2.5), V(s * 1.15, 12.6, -3.85)); part(new THREE.CapsuleGeometry(0.2, 0.5, 3, 8), PM.ink, chest, false).position.set(s * 1.17, 12.1, -3.9); });
}
// neck and head live on the chest so they lean with it
const neck = capsule(1.35, 2.6, PM.skin, chest); neck.position.set(0, 18.6, 0.2);
const head = new THREE.Group(); chest.add(head); head.position.set(0, 21.2, -0.1);
const face = new THREE.Group(); head.add(face); face.position.set(0, 1.9, 0);   // pivot at the neck, face sits above it
{
  // skull: a sphere pulled into a face shape (narrow jaw, soft chin)
  const g = new THREE.SphereGeometry(3.7, 48, 36), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const low = Math.max(0, -y / 3.7);
    x *= 1 - 0.22 * low * low; z *= 1 - 0.1 * low;
    if (z < 0) z -= 0.35 * low * low;
    y *= y < 0 ? 1.18 : 1.05;
    if (z > 0) z *= 1.06;                                 // back of the skull
    p.setXYZ(i, x * 0.95, y, z);
  }
  g.computeVertexNormals();
  part(g, PM.skin, face);
  // ears (mostly under the headphones)
  [-1, 1].forEach((s) => { const e = part(new THREE.SphereGeometry(0.75, 12, 10), PM.skinDk, face); e.position.set(s * 3.45, 0, 0.3); e.scale.set(0.5, 1.1, 0.8); });
  // eyes: white, iris, pupil, glint, a heavy upper lash line and a lid that blinks
  face.userData.lids = [];
  [-1, 1].forEach((s) => {
    const eye = new THREE.Group(); face.add(eye); eye.position.set(s * 1.32, 0.05, -3.12); eye.rotation.y = s * 0.28;
    const w = new THREE.Mesh(new THREE.SphereGeometry(0.62, 20, 14), PM.white); w.scale.set(1, 0.78, 0.55); eye.add(w);
    const ir = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), PM.iris); ir.position.set(0, -0.06, -0.18); ir.scale.set(1, 1, 0.5); eye.add(ir);
    const pu = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), PM.pupil); pu.position.set(0, -0.08, -0.33); pu.scale.set(1, 1, 0.4); eye.add(pu);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), PM.white); gl.position.set(s * -0.12, 0.08, -0.4); eye.add(gl);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.68, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), PM.skin); lid.scale.set(1, 0.85, 0.62); lid.rotation.x = -0.95; eye.add(lid);
    const lash = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 6, 20, Math.PI), PM.ink); lash.scale.set(1.04, 0.7, 1); lash.position.set(0, 0.02, -0.12); lash.rotation.x = -0.55; eye.add(lash);
    const wing = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.35, 3, 6), PM.ink); wing.position.set(s * 0.68, 0.1, -0.05); wing.rotation.z = -s * 1.0; eye.add(wing);
    face.userData.lids.push(lid);
    const brow = part(new THREE.CapsuleGeometry(0.13, 1.0, 4, 8), PM.hair, face, false); brow.position.set(s * 1.35, 1.12, -3.25); brow.rotation.set(0, s * 0.25, Math.PI / 2 + s * 0.12);
    const bl = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20), PM.blush); bl.position.set(s * 2.0, -1.0, -2.92); bl.lookAt(bl.position.clone().multiplyScalar(2)); face.add(bl);
  });
  // nose, mouth
  const nose = part(new THREE.SphereGeometry(0.42, 16, 12), PM.skin, face); nose.position.set(0, -0.85, -3.62); nose.scale.set(0.85, 0.75, 1);
  const bridge = part(new THREE.CapsuleGeometry(0.2, 1.0, 4, 8), PM.skin, face, false); bridge.position.set(0, -0.25, -3.45); bridge.rotation.x = -0.35;
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 14, Math.PI), PM.ink); mouth.position.set(0, -1.82, -3.28); mouth.rotation.set(-0.25, 0, Math.PI); face.add(mouth);
  const lip = part(new THREE.CapsuleGeometry(0.13, 0.45, 4, 8), PM.lip, face, false); lip.position.set(0, -2.12, -3.18); lip.rotation.z = Math.PI / 2;
  // hair: a cap over the skull, a fringe of tapered locks, side locks, a bun
  const cap = part(new THREE.SphereGeometry(3.98, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.56), PM.hair, face); cap.rotation.x = 0.62; cap.scale.set(0.97, 1.05, 1.05);
  const fringe = [[-2.5, 0.5, 0.55], [-1.6, 0.2, 0.3], [-0.7, 0.05, 0.12], [0.25, 0.0, -0.1], [1.15, 0.1, -0.3], [2.05, 0.35, -0.5], [2.75, 0.6, -0.7]];
  fringe.forEach(([x, dy, rz], i) => {
    const len = 2.4 + (i % 2) * 0.7, lock = part(new THREE.ConeGeometry(0.78, len, 8), PM.hair, face);
    lock.position.set(x, 2.55 - dy - len * 0.3, -3.05 - Math.abs(x) * -0.12 - 0.25 + Math.abs(x) * 0.18);
    lock.rotation.set(Math.PI + 0.35, 0, rz * 0.5);
  });
  [-1, 1].forEach((s) => {
    for (let j = 0; j < 2; j++) { const lk = part(new THREE.ConeGeometry(0.7, 4.8 - j, 8), PM.hair, face); lk.position.set(s * (3.15 + j * 0.15), -0.9 - j * 0.2, -1.6 + j * 1.0); lk.rotation.set(Math.PI - 0.12, 0, -s * 0.1); }
  });
  const hl = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.16, 6, 30, 1.1), PM.hairHi); hl.position.set(0, 0.4, 0.4); hl.rotation.set(0.35, Math.PI / 2, 1.35); face.add(hl);
  const bun = part(new THREE.SphereGeometry(1.75, 20, 16), PM.hair, face); bun.position.set(0, 4.1, 1.8);
  const tie = part(new THREE.TorusGeometry(1.15, 0.32, 8, 20), PM.phones, face); tie.position.set(0, 3.25, 1.25); tie.rotation.x = Math.PI / 2 + 0.6;
  [[-0.6, 0.5], [0.7, -0.3]].forEach(([x, r]) => { const fl = part(new THREE.ConeGeometry(0.22, 1.8, 6), PM.hair, face); fl.position.set(x, 4.9, 2.6); fl.rotation.set(0.9, 0, r); });
  // headphones
  const band = part(new THREE.TorusGeometry(4.3, 0.34, 10, 40, Math.PI), PM.phones, face); band.position.set(0, 0.2, 0.6); band.rotation.y = 0.0; band.scale.set(0.97, 1.08, 1);
  const pad = part(new THREE.TorusGeometry(4.0, 0.22, 8, 30, Math.PI * 0.6), PM.phonesDk, face, false); pad.position.set(0, 0.2, 0.6); pad.rotation.z = Math.PI * 0.2;
  [-1, 1].forEach((s) => {
    const cup = part(new THREE.CylinderGeometry(1.45, 1.45, 1.1, 28), PM.phones, face); cup.position.set(s * 3.95, -0.1, 0.45); cup.rotation.z = Math.PI / 2;
    const cush = part(new THREE.TorusGeometry(1.25, 0.38, 10, 24), PM.phonesDk, face, false); cush.position.set(s * 3.45, -0.1, 0.45); cush.rotation.y = Math.PI / 2;
    const logo = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), PM.string); logo.position.set(s * 4.52, -0.1, 0.45); logo.rotation.y = s * Math.PI / 2; face.add(logo);
  });
}

// ── arms (solved each frame) and hands with jointed fingers
const L1 = 9.6, L2 = 9.2;
const arms = [-1, 1].map((s) => {
  const upper = capsule(1.6, L1 - 1.2, PM.hood, person), fore = capsule(1.4, L2 - 1.4, PM.hood, person);
  const elbowFold = part(new THREE.CapsuleGeometry(0.08, 1.6, 3, 6), PM.ink, fore, false); elbowFold.position.set(0, -L2 / 2 + 1.6, -1.35); elbowFold.rotation.z = Math.PI / 2;
  const cuff = part(new THREE.CylinderGeometry(1.25, 1.25, 1.2, 20), PM.hoodLt, fore); cuff.position.y = L2 / 2 - 0.4;
  const hand = new THREE.Group(); person.add(hand);
  part(new RoundedBoxGeometry(2.3, 0.85, 2.5, 3, 0.35), PM.skin, hand).position.set(0, 0, -1.1);
  const fingers = [];
  [-0.78, -0.27, 0.25, 0.74].forEach((fx, i) => {
    const k = new THREE.Group(); hand.add(k); k.position.set(fx * s * -1, -0.05, -2.3); // knuckle
    const l1 = [0.75, 0.88, 0.82, 0.62][i], l2 = l1 * 0.85;
    const p1 = part(new THREE.CapsuleGeometry(0.24, l1, 4, 10), PM.skin, k); p1.rotation.x = -Math.PI / 2; p1.position.z = -l1 / 2;
    const j = new THREE.Group(); k.add(j); j.position.z = -l1;
    const p2 = part(new THREE.CapsuleGeometry(0.21, l2, 4, 10), PM.skin, j); p2.rotation.x = -Math.PI / 2; p2.position.z = -l2 / 2;
    fingers.push({ k, j, ph: rng() * 6.28, f: 5 + rng() * 4 });
  });
  const th = new THREE.Group(); hand.add(th); th.position.set(1.1 * s, -0.1, -0.9); th.rotation.set(-0.5, s * 0.7, 0);
  const tp = part(new THREE.CapsuleGeometry(0.27, 1.1, 4, 10), PM.skin, th); tp.rotation.x = -Math.PI / 2; tp.position.z = -0.6;
  return { s, upper, fore, hand, fingers };
});
const _S = V(0, 0, 0), _W = V(0, 0, 0), _E = V(0, 0, 0), _d = V(0, 0, 0), _p = V(0, 0, 0), _m4 = new THREE.Matrix4();
const _x = V(0, 0, 0), _y = V(0, 0, 0), _z = V(0, 0, 0);
function updatePerson(time) {
  // breathing and a little sway
  chest.rotation.x = -0.16 + Math.sin(time * 1.7) * 0.012;
  chest.rotation.z = Math.sin(time * 0.31) * 0.015;
  // head: looking down at the keys, glancing at the screen now and then
  const glance = smooth(0.7, 1, Math.sin(time * 0.22) * 0.5 + 0.5);
  head.rotation.set(-0.32 + Math.sin(time * 0.9) * 0.03 + glance * 0.18, glance * 0.35 + Math.sin(time * 0.37) * 0.04, Math.sin(time * 0.5) * 0.03);
  // blink every few seconds
  const bt = (time % 3.7), blink = bt < 0.14 ? Math.sin(bt / 0.14 * Math.PI) : 0;
  face.userData.lids.forEach((l) => { l.rotation.x = -0.95 + blink * 1.0; });
  chest.updateMatrix();
  arms.forEach((a) => {
    const s = a.s;
    _S.set(s * 5.5, 15.4, 0.2).applyMatrix4(chest.matrix);
    _W.set(s * 3.5 + Math.sin(time * 0.8 + s) * 0.5, 11.4 + Math.max(0, Math.sin(time * 9 + s * 2)) * 0.12, -12.2 + Math.sin(time * 0.6 + s * 1.3) * 0.5);
    // two-bone IK with the elbow pushed out and back
    _d.subVectors(_W, _S); const d = Math.min(_d.length(), L1 + L2 - 0.05); _d.normalize();
    const A = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - A * A));
    _p.set(s * 1, -0.7, 0.6); _p.addScaledVector(_d, -_p.dot(_d)).normalize();
    _E.copy(_S).addScaledVector(_d, A).addScaledVector(_p, h);
    between(a.upper, _S, _E); between(a.fore, _E, _W);
    // hand: palm down, fingers following the forearm toward the keys
    a.hand.position.copy(_W);
    _z.subVectors(_E, _W); _z.y = _z.y * 0.25 + 0.35; _z.normalize();     // +z points back up the forearm
    _x.crossVectors(Y_UP, _z).normalize(); _y.crossVectors(_z, _x);
    a.hand.quaternion.setFromRotationMatrix(_m4.makeBasis(_x, _y, _z));
    // typing: each finger presses on its own rhythm
    a.fingers.forEach((f, i) => {
      const press = Math.pow(Math.max(0, Math.sin(time * f.f + f.ph)), 10);
      f.k.rotation.x = -0.45 - press * 0.45 + (i === 3 ? -0.1 : 0);
      f.j.rotation.x = -0.55 - press * 0.3;
    });
  });
}
const rimLight = new THREE.PointLight('#ffb060', 3, 60, 1); rimLight.position.set(0, 26, 36); room.add(rimLight);
const screenLight = new THREE.PointLight('#d8f2ff', 2.4, 40, 1); screenLight.position.set(-4, 14, 2); room.add(screenLight);   // the monitor lights their face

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

// the city beyond: indigo apartment blocks, every window a little life (curtains, lamps, TV glow, people, cats)
const BLOCK_COLS = 4, BLOCK_ROWS = 8, BCELL = 64;
const LIT = ['#ffcf7a', '#ffcf7a', '#ffb347', '#ffe3a3', '#ff9a4a', '#f2643a', '#7fc8ff', '#b5e07a', '#ffd9a0'];
const tint = (hex, k) => { const c = col(hex); c.multiplyScalar(k); return '#' + c.getHexString(); };
const BLOCK_SKINS = ['#2e2a5c', '#383370', '#272350', '#423c7c', '#2a2f66', '#33295e'].map((base, si) => {
  const W = BLOCK_COLS * BCELL, H = BLOCK_ROWS * BCELL, [c, g] = cnv(W, H), [ec, e] = cnv(W, H), K = '#120f26';
  g.fillStyle = base; g.fillRect(0, 0, W, H); e.fillStyle = '#000'; e.fillRect(0, 0, W, H);
  const both = (f) => { f(g); f(e); };
  // faint brick courses and weathering
  g.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < H; y += 8) g.fillRect(0, y, W, 1);
  for (let i = 0; i < 30; i++) { g.fillStyle = pick(['rgba(0,0,0,.08)', 'rgba(255,255,255,.03)']); g.fillRect(rng() * W, rng() * H, 6 + rng() * 30, 10 + rng() * 50); }
  const balconyRows = new Set([...Array(BLOCK_ROWS).keys()].filter(() => rng() < (si % 2 ? 0.45 : 0.15)));
  for (let r = 0; r < BLOCK_ROWS; r++) for (let q = 0; q < BLOCK_COLS; q++) {
    const x = q * BCELL + 15, y = r * BCELL + 12, w = 34, h = 40;
    g.fillStyle = tint(base, 1.45); g.fillRect(x - 5, y - 6, w + 10, 4);              // lintel
    g.fillStyle = tint(base, 1.6); g.fillRect(x - 6, y + h + 1, w + 12, 4);            // sill
    g.fillStyle = K; g.fillRect(x - 2, y - 2, w + 4, h + 4);
    const lit = rng() < 0.42;
    if (lit) {
      const L = pick(LIT);
      both((q2) => { const gr = q2.createRadialGradient(x + w * 0.5, y + h * 0.35, 2, x + w * 0.5, y + h * 0.4, w * 0.9); gr.addColorStop(0, '#fff6dc'); gr.addColorStop(0.35, L); gr.addColorStop(1, tint(L, 0.62)); q2.fillStyle = gr; q2.fillRect(x, y, w, h); });
      // curtains: one side, both sides, or a half-drawn blind
      const cur = rng(), cc = tint(pick(['#c8402f', '#e08a3c', '#f4e6c4', '#7a4a8a', '#3f8f6b']), 1);
      both((q2) => {
        q2.fillStyle = q2 === g ? cc : tint(cc, 0.45);
        if (cur < 0.35) { q2.beginPath(); q2.moveTo(x, y); q2.lineTo(x + 11, y); q2.quadraticCurveTo(x + 6, y + h * 0.6, x + 9, y + h); q2.lineTo(x, y + h); q2.fill(); q2.beginPath(); q2.moveTo(x + w, y); q2.lineTo(x + w - 11, y); q2.quadraticCurveTo(x + w - 6, y + h * 0.6, x + w - 9, y + h); q2.lineTo(x + w, y + h); q2.fill(); }
        else if (cur < 0.6) { q2.beginPath(); q2.moveTo(x, y); q2.lineTo(x + 15, y); q2.quadraticCurveTo(x + 9, y + h * 0.6, x + 13, y + h); q2.lineTo(x, y + h); q2.fill(); }
        else if (cur < 0.75) { q2.fillRect(x, y, w, h * 0.35); }
      });
      // who's home
      const who = rng(), sx = x + w * (0.35 + rng() * 0.35), by = y + h;
      both((q2) => {
        q2.fillStyle = '#1a1024';
        if (who < 0.22) { q2.beginPath(); q2.arc(sx, by - 25, 4.5, 0, Math.PI * 2); q2.fill(); q2.beginPath(); q2.moveTo(sx - 8, by); q2.quadraticCurveTo(sx - 7, by - 19, sx, by - 19); q2.quadraticCurveTo(sx + 7, by - 19, sx + 8, by); q2.fill(); }
        else if (who < 0.32) { q2.beginPath(); q2.ellipse(sx, by - 4, 6, 4, 0, 0, Math.PI * 2); q2.fill(); q2.beginPath(); q2.arc(sx + 5, by - 9, 3, 0, Math.PI * 2); q2.fill(); q2.beginPath(); q2.moveTo(sx + 3, by - 11); q2.lineTo(sx + 4, by - 14); q2.lineTo(sx + 6, by - 11); q2.moveTo(sx + 6, by - 11); q2.lineTo(sx + 7.5, by - 14); q2.lineTo(sx + 8, by - 10); q2.fill(); q2.strokeStyle = '#1a1024'; q2.lineWidth = 1.5; q2.beginPath(); q2.moveTo(sx - 6, by - 3); q2.quadraticCurveTo(sx - 12, by - 3, sx - 11, by - 10); q2.stroke(); }
        else if (who < 0.45) { q2.fillRect(sx - 1, by - 22, 2, 22); q2.beginPath(); q2.moveTo(sx - 7, by - 22); q2.lineTo(sx + 7, by - 22); q2.lineTo(sx + 4, by - 30); q2.lineTo(sx - 4, by - 30); q2.fill(); }   // floor lamp
        else if (who < 0.55) { q2.beginPath(); q2.ellipse(sx, by - 8, 6, 8, 0, 0, Math.PI * 2); q2.fill(); q2.fillRect(sx - 4, by - 4, 8, 4); }             // plant
      });
    } else {
      g.fillStyle = pick(['#17143a', '#1b1842', '#15123a']); g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(160,150,255,.08)'; g.beginPath(); g.moveTo(x + 6, y + h); g.lineTo(x + 18, y); g.lineTo(x + 24, y); g.lineTo(x + 12, y + h); g.fill();
    }
    // mullions
    g.fillStyle = K; g.fillRect(x + w / 2 - 1.5, y, 3, h); g.fillRect(x, y + h * 0.3, w, 2.5);
    e.fillStyle = '#000'; e.fillRect(x + w / 2 - 1.5, y, 3, h); e.fillRect(x, y + h * 0.3, w, 2.5);
    // balcony rail
    if (balconyRows.has(r)) {
      g.fillStyle = K; g.fillRect(x - 9, y + h - 12, w + 18, 2.5); g.fillRect(x - 9, y + h + 4, w + 18, 2);
      for (let bx = x - 8; bx <= x + w + 8; bx += 5) g.fillRect(bx, y + h - 12, 1.5, 16);
      e.fillStyle = '#000'; e.fillRect(x - 9, y + h - 12, w + 18, 2.5); for (let bx = x - 8; bx <= x + w + 8; bx += 5) e.fillRect(bx, y + h - 12, 1.5, 16);
    }
  }
  const t = tex(c), te = tex(ec); [t, te].forEach((q2) => { q2.wrapS = q2.wrapT = THREE.RepeatWrapping; });
  return [t, te];
});
const CELL_W = 15, CELL_H = 16;                       // world size of one window cell on a block
const roofMat = toon({ color: '#211d45' }), hutMat = toon({ color: '#3a3470' }), railMat = new THREE.MeshBasicMaterial({ color: '#120f26' });
const SKIN_MATS = new Map();
function apartmentBlock(x, z, wCells, dCells, floors, rotY) {
  const w = wCells * CELL_W, d = dCells * CELL_W, h = floors * CELL_H;
  const [s0, s1] = pick(BLOCK_SKINS), oy = Math.floor(rng() * BLOCK_ROWS) / BLOCK_ROWS, ox = Math.floor(rng() * BLOCK_COLS) / BLOCK_COLS;
  if (!SKIN_MATS.has(s0)) SKIN_MATS.set(s0, toon({ map: s0, emissive: 0xffffff, emissiveMap: s1 }));
  const skin = SKIN_MATS.get(s0), geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
  const done = new Set();
  geo.groups.forEach((gr, gi) => { if (gi === 2 || gi === 3) return; const cells = gi < 2 ? dCells : wCells; for (let v = gr.start; v < gr.start + gr.count; v++) { const vi = geo.index.array[v]; if (done.has(vi)) continue; done.add(vi); uv.setXY(vi, uv.getX(vi) * cells / BLOCK_COLS + ox, uv.getY(vi) * floors / BLOCK_ROWS + oy); } });
  const m = new THREE.Mesh(geo, [skin, skin, roofMat, roofMat, skin, skin]);
  m.position.set(x, -260 + h / 2, z); m.rotation.y = rotY; edges(m); outside.add(m);
  // cornice, roof rail, little rooftop huts and water tanks
  const cor = new THREE.Mesh(new THREE.BoxGeometry(w + 3, 2.2, d + 3), hutMat); cor.position.y = h / 2 + 1.1; edges(cor); m.add(cor);
  if (rng() < 0.55) { const rail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.5, 0.5), railMat); rail.position.set(0, h / 2 + 5, -d / 2 + 1); m.add(rail); for (let i = 0; i <= 8; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3, 0.4), railMat); p.position.set(-w * 0.35 + i * w * 0.7 / 8, h / 2 + 3.6, -d / 2 + 1); m.add(p); } }
  if (rng() < 0.6) {
    const hut = new THREE.Mesh(new THREE.BoxGeometry(9, 9, 9), hutMat); hut.position.set((rng() - 0.5) * w * 0.5, h / 2 + 6.7, (rng() - 0.5) * d * 0.4); edges(hut); m.add(hut);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.5, 5.5, 4), roofMat); roof.position.y = 7.2; roof.rotation.y = Math.PI / 4; edges(roof); hut.add(roof);
    const wl = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.6), new THREE.MeshBasicMaterial({ color: rng() < 0.5 ? '#ffcf7a' : '#17143a' })); wl.position.set(0, 0.5, -4.55); wl.rotation.y = Math.PI; hut.add(wl);
  }
  if (rng() < 0.4) { const tk = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 7, 12), hutMat); tk.position.set((rng() - 0.5) * w * 0.6, h / 2 + 7.5, (rng() - 0.5) * d * 0.5); edges(tk); m.add(tk); }
  if (rng() < 0.3) { const an = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 22, 5), railMat); an.position.set((rng() - 0.5) * w * 0.4, h / 2 + 11, 0); m.add(an); }
}
// rows of blocks across the view from the window (toward -z), staggered in depth, plus a ring behind for the street shot
for (let row = 0; row < 5; row++) {
  const z = -235 - row * 100, n = 7 + row * 2, span = 260 + row * 170;
  for (let i = 0; i < n; i++) {
    const x = -span / 2 + (i + 0.5) * span / n + (rng() - 0.5) * 20;
    const floors = 14 + Math.floor(rng() * 6) + row * 2 + (rng() < 0.2 ? 6 : 0);
    apartmentBlock(x, z + (rng() - 0.5) * 40, 3 + Math.floor(rng() * 4), 3 + Math.floor(rng() * 3), floors, (rng() - 0.5) * 0.25);
  }
}
for (let i = 0; i < 40; i++) {
  const a = rng() * Math.PI * 2, r = 220 + rng() * 380;
  if (Math.sin(a) < -0.3) continue;                  // that side is already built up
  apartmentBlock(Math.cos(a) * r, Math.sin(a) * r, 3 + Math.floor(rng() * 4), 3 + Math.floor(rng() * 4), 16 + Math.floor(rng() * 12), rng() * Math.PI);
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
  const tall = aspect() < 0.8;                 // phones: push the keyboard below the title
  kf(I, [ox * 0.6, 10.5 * m, 12.8 * m], [ox, -0.6, tall ? -6.5 : -1.4]);
  kf(I + 1, [ox * 0.5, 9.0 * m, 11 * m], [ox * 0.8, -0.6, tall ? -5.5 : -1.0]);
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
document.body.style.setProperty('--accent', '#f2b233');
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
  watercolor.uniforms.uRes.value.set(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
  PATH = buildPath(); curveP = posCurve(); curveT = tgtCurve(); setHeight();
});
dispatchEvent(new Event('resize'));

const clock = new THREE.Clock();
const camP = new THREE.Vector3(), camT = new THREE.Vector3(), tmpC = new THREE.Color();
let idleT = 0, readyAt = Infinity, typingStarted = false;
const INK_C = col(INK), SEPIA = col('#8a735c');
const NIGHT_TOP = PAL.skyTopB.clone(), NIGHT_BOT = PAL.skyBotB.clone();
const FOG_OUT = col('#0f1736'), HEMI_OUT = col('#6577b8'), HEMI_OUT_G = col('#1a1a30');
const opening = $('#opening');
const PARK_GREEN = col('#b9b48a');
// night mode: the same painted city after sunset — indigo sky, moonlight, lit windows, glowing lanterns
const NIGHT_C = { top: col('#0a0f2e'), bot: col('#3b3570'), fog: col('#1d2146'), hemi: col('#6a74b8'), gnd: col('#241f3a'), moon: col('#aebcff'), sun: col('#fff0d6') };
let darkT = localStorage.getItem('7arat-mode') === 'night' ? 1 : 0, dark = darkT;
const modeBtn = $('#mode');
const setMode = (n) => { darkT = n ? 1 : 0; localStorage.setItem('7arat-mode', n ? 'night' : 'day'); modeBtn.setAttribute('aria-pressed', n ? 'true' : 'false'); modeBtn.title = n ? 'Day · نهار' : 'Night · ليل'; document.body.classList.toggle('night', !!n); };
setMode(darkT); modeBtn.addEventListener('click', () => setMode(!darkT));
const occRay = new THREE.Raycaster(), _sp = new THREE.Vector3(); let occTick = 0;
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
  dark = reduced ? darkT : lerp(dark, darkT, 1 - Math.exp(-dt * 2.5));
  const nd = dark * night;                       // how much of the city is in its night version right now
  const isDay = T > 0.6 && dark < 0.5;
  if (isDay !== document.body.classList.contains('day')) document.body.classList.toggle('day', isDay);
  uCity.value = smooth(0.3, 0.75, T);

  // camera
  cameraAt(clamp(u, 0, PATH.END), camP, camT);
  if (uk < 1.2) { const s = 1 - smooth(0.4, 1.2, uk); camP.x += Math.sin(time * 0.25) * 0.25 * s; camP.y += Math.sin(time * 0.33) * 0.12 * s; }
  camera.position.copy(camP); camera.lookAt(camT);
  sky.position.copy(camP);

  // atmosphere
  skyU.t.value = 1;                              // night outside the window; the city below is an afternoon
  skyU.bTop.value.lerpColors(NIGHT_TOP, PAL.skyTopD, night).lerp(NIGHT_C.top, nd); skyU.bBot.value.lerpColors(NIGHT_BOT, PAL.skyBotD, night).lerp(NIGHT_C.bot, nd);
  scene.fog.color.lerpColors(FOG_OUT, PAL.fogB, night).lerp(NIGHT_C.fog, nd);
  { // hazy skyline outside, clear room, then darkness swallows the room as we dive into the keys
    let fn = lerp(260, 200, out), ff = lerp(1300, 1300, out);
    const a = smooth(0, 0.35, T), b = smooth(0.4, 1, T);
    fn = lerp(lerp(fn, 5, a), 9, b); ff = lerp(lerp(ff, 24, a), 52, b);
    scene.fog.near = fn; scene.fog.far = ff;
  }
  hemi.color.lerpColors(PAL.hemiSkyA, PAL.hemiSkyB, night).lerp(HEMI_OUT, out);
  hemi.groundColor.lerpColors(PAL.hemiGndA, PAL.hemiGndB, night).lerp(HEMI_OUT_G, out);
  hemi.intensity = lerp(lerp(1.25, 1.0, night), 0.85, out);
  hemi.color.lerp(NIGHT_C.hemi, nd); hemi.groundColor.lerp(NIGHT_C.gnd, nd); hemi.intensity *= 1 - 0.35 * nd;
  sun.intensity = 1.7 * (1 - night); sun.visible = night < 0.99;
  moonLight.intensity = 1.9 * night * (1 - 0.62 * nd); moonLight.color.lerpColors(NIGHT_C.sun, NIGHT_C.moon, nd); moonLight.visible = night > 0.01;
  // the city's shadows only change while it grows; after that a refresh every few frames covers the walkers
  moonLight.shadow.needsUpdate = Math.abs(T - lastShadowT) > 1e-4 || ++shadowTick % 3 === 0; lastShadowT = T;
  watercolor.uniforms.uAmt.value = smooth(0.3, 0.8, T); watercolor.enabled = watercolor.uniforms.uAmt.value > 0.002; watercolor.uniforms.uNight.value = nd;
  { const sp = smooth(0.4, 0.9, T); INK_MAT.color.lerpColors(INK_C, SEPIA, sp); poles.material.color.lerpColors(INK_C, SEPIA, sp); cableMat.color.lerpColors(INK_C, SEPIA, sp); }
  room.visible = outside.visible = T < 0.4;
  person.visible = u < 1.5;
  if (person.visible && room.visible) updatePerson(time);
  roomLight.intensity = 2.2 * (1 - smooth(0, 0.3, T));
  roomWall.emissiveIntensity = 0.85 * out; backWall.emissiveIntensity = 0.9 * out; roomFloor.emissiveIntensity = 0.6 * out;   // from the street the room reads as warm orange light
  desk.visible = T > 0.3;
  desk.material.color.copy(PAL.deskB);
  desk.position.y = -0.02;
  kbCase.material.color.lerpColors(PAL.caseA, PAL.caseB, T);
  const cw = lerp(16.3, cityW + 1.4, tp), cd = lerp(6.9, 5 * PITCH_Z + BLOCK_D + 1.6, tp);
  kbCase.scale.set(cw, 1, cd); fitHull(caseHull, cw, 0.45, cd);
  bloom.strength = 0.12 * night * (1 - nd) + 0.55 * nd; bloom.enabled = bloom.strength > 0.002;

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
    k.mats.front.color.copy(tmpC); k.mats.depth.color.copy(k.capCol).lerp(k.park ? PARK_GREEN : k.cityD || k.city, tp);
    k.mats.back.color.copy(k.capCol).lerp(k.park ? PARK_GREEN : k.city2, tp);
    const glow = smooth(0.45, 1, T) * (k.app ? 1.25 : 0.9) * (k.r === 0 ? 0.9 : 1) * (0.35 + 1.1 * nd);   // daylight: only shop interiors glow a little; at night every lit window does
    k.mats.front.emissiveIntensity = k.mats.depth.emissiveIntensity = k.mats.back.emissiveIntensity = glow;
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
      k.sign.material.opacity = show * k.sign.userData.occ;
      k.sign.visible = show > 0.01;
      k.band.scale.set(w + 0.05, 0.06, d + 0.05);
      k.band.position.set(x, h - 0.14, z);
      k.band.material.opacity = smooth(0.78, 1, T);
      k.band.visible = k.band.material.opacity > 0.01;
    }
  }
  const pk = park.cur, treeS = smooth(0.6, 1, T);
  trees.position.set(pk.x, pk.h, pk.z); trees.scale.setScalar(Math.max(0.001, treeS)); trees.visible = treeS > 0.01;
  nightAmt = nd;
  updateCairo(T, time);
  updateLife(T, time);
  updateBirds(T, time);
  if (ferris && T > 0.6) { ferris.wheel.rotation.z = time * 0.25; ferris.cabins.forEach((c) => { c.rotation.z = -ferris.wheel.rotation.z; }); }

  const ls = smooth(0.6, 1, T);
  lampsGroup.scale.y = Math.max(0.001, ls); lampsGroup.visible = ls > 0.01;
  lampGlow.material.opacity = ls * (0.2 + 0.7 * nd); lampGlow.material.size = 0.42 * (0.92 + 0.08 * Math.sin(time * 3));
  streets.forEach((m) => { m.material.opacity = ls; m.visible = ls > 0.01; });
  stars.material.opacity = Math.max(1 - night, nd);
  stars.position.copy(camP);
  moon.position.copy(camP).addScaledVector(MOON_DIR, 330);
  moon.lookAt(camP);
  const moonA = Math.max(1 - night, nd);
  moonDisc.material.opacity = moonA; moonHalo.material.opacity = 0.55 * moonA; moon.visible = moonA > 0.01;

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
  // signs over the finished painting; a sign hidden behind a building fades out instead of showing through
  if (T > 0.75) {
    if (++occTick % 4 === 0) for (const sp of signs) {
      if (!sp.visible) continue;
      _sp.copy(sp.position); _sp.y += 0.25; const d = _sp.distanceTo(camera.position);
      occRay.set(camera.position, _sp.sub(camera.position).normalize()); occRay.far = d - 0.3;
      sp.userData.occT = occRay.intersectObjects(keyMeshes, false).some((h) => h.object !== sp.userData.key.mesh) ? 0 : 1;
    }
    for (const sp of signs) sp.userData.occ = lerp(sp.userData.occ, sp.userData.occT ?? 1, 1 - Math.exp(-dt * 10));
    renderer.autoClear = false; renderer.clearDepth(); renderer.render(signScene, camera); renderer.autoClear = true;
  }
  requestAnimationFrame(frame);
}

// ───────────────────────── static batching
// Everything that never moves on its own (skyline, room furniture, gates, domes, trees, street dressing) is merged
// into one mesh per material inside its group, so the group can still be shown, hidden or grown as a whole.
const _rel = new THREE.Matrix4();
function batchStatic(root, skip = () => false) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), buckets = new Map();
  const collect = (o) => {
    _rel.multiplyMatrices(inv, o.matrixWorld);
    if (_rel.determinant() <= 0) return;                     // mirrored pieces would flip their faces: leave them
    const line = !!o.isLineSegments, mats = Array.isArray(o.material) ? o.material : [o.material];
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const n = src.attributes.position.count;
    if (!line) { if (!src.attributes.normal) src.computeVertexNormals(); if (!src.attributes.uv) src.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2)); }
    src.applyMatrix4(_rel);
    const groups = Array.isArray(o.material) && src.groups.length ? src.groups : [{ start: 0, count: n, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex]; if (!mat) continue;
      const keep = line ? ['position'] : mat.vertexColors && src.attributes.color ? ['position', 'normal', 'uv', 'color'] : ['position', 'normal', 'uv'];
      const piece = new THREE.BufferGeometry();
      keep.forEach((a) => { const at = src.attributes[a], sz = at.itemSize; piece.setAttribute(a, new THREE.BufferAttribute(at.array.slice(gr.start * sz, (gr.start + gr.count) * sz), sz)); });
      const key = `${mat.uuid}|${line}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}|${keep.length}`;
      if (!buckets.has(key)) buckets.set(key, { mat, line, cast: o.castShadow, recv: o.receiveShadow, order: o.renderOrder, parts: [] });
      buckets.get(key).parts.push(piece);
    }
    o.layers.disableAll();                                   // the original stays in the tree but is never drawn
  };
  const walk = (o) => {
    if (o !== root && (o.userData.dynamic || !o.visible || skip(o))) return;
    if (((o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh) || o.isLineSegments) && o.geometry.attributes.position) collect(o);
    o.children.slice().forEach(walk);
  };
  walk(root);
  let made = 0;
  for (const b of buckets.values()) {
    const g = mergeGeometries(b.parts, false); if (!g) continue;
    const m = b.line ? new THREE.LineSegments(g, b.mat) : new THREE.Mesh(g, b.mat);
    m.castShadow = b.cast; m.receiveShadow = b.recv; m.renderOrder = b.order; m.userData.batched = true; m.raycast = () => {};
    root.add(m); made++;
  }
  return made;
}
person.userData.dynamic = true;
[outside, room, trees, decoGroup, lampsGroup, ...gates.map((g) => g.g), ...landmarks.map((l) => l.g)].forEach((r) => batchStatic(r));

if (new URLSearchParams(location.search).has('debug')) window.__7arat = { renderer, composer, scene, camera, keys };
requestAnimationFrame(frame);
setTimeout(() => { document.body.classList.add('ready'); readyAt = clock.elapsedTime; }, reduced ? 300 : 4200);   // let the loader sketch finish
