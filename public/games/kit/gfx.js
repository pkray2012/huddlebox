// Shared 3D kit for the hub's games: a WebGL stage that keeps itself smooth on
// slow TVs, studio lighting, painted textures (wood, marble, felt), particles,
// glows and name tags. Everything is generated in code, so games ship no art files.
// Not a game: it has no game.json and is not listed in games/index.json.

import * as THREE from '/vendor/three.min.js';
export { THREE };
import { noGraphicsChip } from './gpu.js';

// Some TV brands ship older browser software without this (before Chrome 99).
CanvasRenderingContext2D.prototype.roundRect ??= function (x, y, w, h, r = 0) {
  r = Math.min(Array.isArray(r) ? r[0] : r, w / 2, h / 2);
  this.moveTo(x + r, y);
  this.arcTo(x + w, y, x + w, y + h, r);
  this.arcTo(x + w, y + h, x, y + h, r);
  this.arcTo(x, y + h, x, y, r);
  this.arcTo(x, y, x + w, y, r);
  this.closePath();
};

// Signs and name tags are painted onto textures, so the fonts must be in before anything draws.
await Promise.all([['Baloo 2', 'baloo2', '400 800'], ['Outfit', 'outfit', '100 900']].map(([name, file, weight]) =>
  new FontFace(name, `url(/fonts/${file}.woff2)`, { weight }).load().then((f) => document.fonts.add(f)).catch(() => {})));

// ---- Quality ------------------------------------------------------------------
// The stage starts at full quality and steps down when frames take too long.
// Sharpness goes last: on a big TV, missing shadows go unnoticed but blocky edges don't.
// So shadows go first, then glossy materials, and only then resolution, and edges
// are always smoothed.
// The level is remembered, so a slow TV starts the next game at the right one.

const LEVELS = [
  { height: 1440, shadows: 2048 }, // for 4K screens; see `height` below
  { height: 1080, shadows: 2048 },
  { height: 1080, shadows: 1024 },
  { height: 1080, shadows: 0 },
  { height: 1080, shadows: 0, matte: true },
  { height: 900, shadows: 0, matte: true },
  { height: 720, shadows: 0, matte: true },
  { height: 540, shadows: 0, matte: true }, // only for TVs under 25 fps at 720
];
const LOWEST = LEVELS.length - 2, LAST_RESORT = LEVELS.length - 1, SHARPEST_MATTE = LEVELS.findIndex((l) => l.matte);
// Without a graphics chip nothing sharp is playable. Only emulators and test machines end up here.
const SOFTWARE = { height: 432, shadows: 0, matte: true };

// With a pre-drawn picture behind them, the few live pieces are cheap: they keep their gloss, and the picture stays sharp whatever happens.
const LEVELS_OVER_PICTURE = [{ height: 1440, shadows: 0 }, { height: 1080, shadows: 0 }, { height: 900, shadows: 0 }, { height: 720, shadows: 0 }];

const KEY = 'hub-gfx-quality';
const readLevel = (key, last) => { try { return Math.min(last, Math.max(0, Number(localStorage.getItem(key)) || 0)); } catch { return 0; } };
/** Lines the screen itself has. Drawing more than that is wasted work. */
const screenLines = () => Math.max(720, Math.round(Math.min(innerHeight, innerWidth * 9 / 16) * (devicePixelRatio || 1)));
const saveLevel = (key, l) => { try { localStorage.setItem(key, String(l)); } catch { /* private mode */ } };

/**
 * Watches frame times and says how many levels to drop, and the frame time that led to it. A hiccup (a scene loading, a
 * hidden tab) never counts, but a TV that stays slow is judged by the clock, not by a
 * number of frames, so the slowest TVs are helped soonest.
 */
export class Governor {
  constructor(onDrop) { this.onDrop = onDrop; this.last = 0; this.stalls = 0; this.#wait(0, 3000); }
  #wait(now, ms) { this.times = []; this.since = now; this.from = now + ms; }
  frame(now) {
    if (!this.last) { this.last = now; this.#wait(now, 3000); return; }
    const ms = now - this.last;
    this.last = now;
    if (now < this.from) return;
    if (ms > 250) {
      // One long frame is a hiccup. Six in a row means this TV can't draw the scene.
      if (++this.stalls >= 6) { this.stalls = 0; this.#wait(now, 1500); this.onDrop(9, ms); }
      return;
    }
    this.stalls = 0;
    this.times.push(ms);
    if (this.times.length < 90 && !(this.times.length >= 12 && now - this.since > 4000)) return;
    const mid = this.times.sort((a, b) => a - b)[this.times.length >> 1];
    this.#wait(now, mid > 23.5 ? 1500 : 0);
    if (mid > 23.5) this.onDrop(mid > 90 ? 9 : mid > 45 ? 2 : 1, mid); // below ~43 fps (50 Hz TVs run at 20 ms)
  }
}

/** Stand-in for polished things on slow TVs (userData.shine): their reflections come from one painted ball. */
let ball = null;
function painted({ color, vertexColors, fog }) {
  ball ||= paint(256, 256, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h);
    [[0, '#ffffff'], [0.2, '#e6e6e6'], [0.42, '#b8b8b8'], [0.5, '#d2d2d2'], [0.54, '#6e6e6e'], [0.75, '#7c7c7c'], [1, '#4a4a4a']].forEach(([k, c]) => l.addColorStop(k, c)); g.fillStyle = l; g.fillRect(0, 0, w, h);
    g.filter = 'blur(5px)'; g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(w * 0.34, h * 0.24, 34, 13, -0.5, 0, 7); g.fill(); g.fillRect(w * 0.12, h * 0.45, w * 0.76, 5); g.filter = 'none';
  });
  const m = new THREE.MeshMatcapMaterial({ color, vertexColors, fog, matcap: ball });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;', 'vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb * 1.5 + max(matcapColor.rgb - 0.72, 0.0) * 1.6;'); };
  return m;
}

export class Stage3D {
  /**
   * @param {object} o
   * @param {number} o.fov        vertical field of view in degrees
   * @param {boolean} o.shadows   allow real-time shadows (dropped on slow TVs)
   * @param {string} o.backdrop  a picture drawn ahead of time from this camera; the 3D goes on top, see-through.
   *   '' for a game that picks its picture later with show()
   */
  constructor({ fov = 45, near = 0.1, far = 400, shadows = true, exposure = 1, backdrop = null } = {}) {
    this.software = noGraphicsChip();
    const over = backdrop !== null;
    this.levels = over ? LEVELS_OVER_PICTURE : LEVELS;
    this.key = over ? `${KEY}-over-picture` : KEY;
    if (over) shadows = false;
    this.level = Math.max(readLevel(this.key, this.levels.length - 1), screenLines() > 1080 ? 0 : 1); // level 0 only differs on 4K
    this.sharpMs = 0; // frame time measured at full resolution, before lowering it
    this.wantShadows = shadows;
    const canvas = document.createElement('canvas');
    canvas.id = 'stage3d';
    document.body.prepend(canvas);
    if (over) {
      const img = new Image();
      img.id = 'backdrop'; img.alt = ''; if (backdrop) img.src = backdrop;
      document.body.prepend(img);
      /** Resolves once the picture can be shown. Wait for it before hub.connect(). */
      this.ready = (backdrop ? img.decode() : Promise.resolve()).catch(() => {});
      this.picture = img;
    }
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !this.software, alpha: over, powerPreference: 'high-performance', stencil: false });
    } catch (e) {
      document.body.insertAdjacentHTML('beforeend', '<p class="no-webgl">This TV can\'t show 3D graphics. Update "Android System WebView" from the Play Store and try again.</p>');
      throw e;
    }
    const r = this.renderer;
    r.toneMapping = THREE.NeutralToneMapping;   // keeps player colors vivid
    r.toneMappingExposure = exposure;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(fov, 16 / 9, near, far);
    this.governor = new Governor((n, ms) => this.#drop(n, ms));
    this.onLevel = null;
    this.frames = 0;
    this.warmed = false;
    this.plain = new Map(); // full material -> its cheap stand-in
    this.#apply();
  }

  /** Put another picture (an <img>) behind the 3D. Wait for its decode() first, so it doesn't pop in. */
  show(img) {
    img.id = 'backdrop'; img.alt = ''; img.className = this.picture.className; img.style.transform = this.picture.style.transform;
    this.picture.replaceWith(img); this.picture = img;
  }
  /** Move the picture by this many percent of the screen. It is drawn 4% oversized, so up to 2 leaves no gap. */
  slide(x, y) {
    const to = `translate(${x.toFixed(2)}%, ${y.toFixed(2)}%)`;
    if (to === this.slid || !this.picture) return;
    this.slid = to; this.picture.classList.add('roomy'); this.picture.style.transform = `${to} scale(1.04)`;
  }
  /** How many lines the screen can show. */
  get lines() { return screenLines(); }
  get quality() { return this.software ? { ...SOFTWARE, matte: this.levels === LEVELS } : this.levels[this.level]; }
  get shadowsOn() { return this.wantShadows && this.quality.shadows > 0; }
  /** True on slow TVs. Games can skip extras then. */
  get low() { return !!this.quality.matte; }

  #apply() {
    const height = Math.min(this.quality.height, screenLines());
    this.renderer.setSize(Math.round(height * 16 / 9), height, false);
    this.renderer.shadowMap.enabled = this.shadowsOn;
  }

  #drop(n, ms) {
    if (this.software || this.settled) return;
    if (this.levels !== LEVELS) {
      if (this.level === this.levels.length - 1) return;
      this.level++;
    } else if (this.level >= LOWEST) {
      const helped = !this.sharpMs || ms < this.sharpMs * 0.85, lower = helped && ms > 40 && this.level === LOWEST;
      this.settled = !lower;
      // If fewer pixels barely helped, pixels aren't what's slow: take the sharp picture back.
      if (lower) this.level = LAST_RESORT; else if (!helped) this.level = SHARPEST_MATTE; else return;
    } else {
      // Try every step that keeps the picture sharp before touching the resolution.
      const next = Math.min(LOWEST, this.level + n);
      if (this.level >= SHARPEST_MATTE) this.sharpMs ||= ms;
      this.level = this.level < SHARPEST_MATTE ? Math.min(next, SHARPEST_MATTE) : next;
    }
    saveLevel(this.key, this.level);
    const had = this.renderer.shadowMap.enabled;
    this.#apply();
    this.warmed = false;
    if (had !== this.renderer.shadowMap.enabled) this.scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
    this.onLevel?.(this.level);
  }

  /**
   * On slow TVs, swaps glossy materials for matte ones, which cost a fraction as much per
   * pixel, and halves texture sharpening. Matte surfaces don't see the reflections, so a soft light stands in for them.
   */
  #simplify() {
    if (this.fill && !this.fillLight) {
      const [top, floor, k] = this.fill;
      this.fillLight = new THREE.HemisphereLight(top, floor, k * 1.5);
      this.scene.add(this.fillLight);
    }
    this.scene.traverse((o) => {
      const m = o.material;
      for (const t of [m?.map, m?.emissiveMap]) if (t?.anisotropy > 2) { t.anisotropy = 2; t.needsUpdate = true; }
      if (!m?.isMeshStandardMaterial) return;
      if (!this.plain.has(m)) {
        const { color, map, emissive, emissiveMap, emissiveIntensity, vertexColors, transparent, opacity, side, alphaTest, depthWrite, depthTest, blending, toneMapped, fog, flatShading } = m;
        this.plain.set(m, m.userData.shine ? painted(m) : new THREE.MeshLambertMaterial({ color, map, emissive, emissiveMap, emissiveIntensity, vertexColors, transparent, opacity, side, alphaTest, depthWrite, depthTest, blending, toneMapped, fog, flatShading }));
      }
      o.material = this.plain.get(m);
    });
  }

  /** A sun or lamp that casts soft shadows over a `size`-wide area. */
  keyLight(color, intensity, pos, size = 10, target = [0, 0, 0]) {
    const l = new THREE.DirectionalLight(color, intensity);
    l.position.set(...pos);
    l.target.position.set(...target);
    l.castShadow = this.wantShadows;
    const s = this.quality.shadows || 1024;
    l.shadow.mapSize.set(s, s);
    Object.assign(l.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.5, far: l.position.length() * 2 + size });
    l.shadow.bias = -0.0006;
    l.shadow.normalBias = 0.03;
    l.shadow.radius = 3;
    this.scene.add(l, l.target);
    return l;
  }

  /** Reflections and soft fill light from a small painted studio. */
  environment({ top = '#8fb4ff', side = '#40507a', floor = '#1a1420', lamps = [['#ffffff', 6, 0, 0.95, 0.2, 0.5]], intensity = 1 } = {}) {
    const s = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
    const pos = room.geometry.attributes.position, col = new Float32Array(pos.count * 3);
    const a = new THREE.Color(top), b = new THREE.Color(side), c = new THREE.Color(floor), t = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 10;
      if (y > 0) t.copy(b).lerp(a, Math.pow(y, 0.7)); else t.copy(b).lerp(c, Math.min(1, -y * 4));
      t.toArray(col, i * 3);
    }
    room.geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
    s.add(room);
    // Lamps: [color, power, x, y, z, size] on the unit sphere. Tall soft boxes give cars and pieces their highlights.
    for (const [color, power, x, y, z, size] of lamps) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 10, size * 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
      m.position.set(x, y, z).normalize().multiplyScalar(8);
      m.lookAt(0, 0, 0);
      s.add(m);
    }
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(s, 0.03).texture;
    this.scene.environmentIntensity = intensity;
    this.fill = [top, floor, intensity];
    pm.dispose();
  }

  /** World position -> 1920x1080 screen position. */
  project(v) {
    const p = _v.copy(v).project(this.camera);
    return { x: (p.x + 1) * 960, y: (1 - p.y) * 540, behind: p.z > 1 };
  }

  render() {
    this.governor.frame(performance.now());
    if (this.low && this.frames++ % 60 === 0) this.#simplify(); // also catches scenery added later
    if (!this.warmed) { this.warmed = true; this.#warm(); }
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Draws everything once into a single pixel, hidden things included. The first time a
   * graphics chip sees a material or picture it stops to prepare it, which shows as a stutter
   * when the first spark or name tag appears. This way it happens under the loading screen.
   */
  #warm() {
    const undo = [], set = (o, k, v) => { const old = o[k]; if (old !== v) { undo.push(() => { o[k] = old; }); o[k] = v; } };
    const visit = (o, shown) => {
      if (o.isLight) { if (!shown) set(o, 'visible', false); return; } // a different set of lights would prepare the wrong thing
      shown &&= o.visible;
      set(o, 'visible', true);
      set(o, 'frustumCulled', false);
      if (o.isInstancedMesh && !o.count) set(o, 'count', 1);
      for (const c of o.children) visit(c, shown);
    };
    const tag = nameTag(' ', '#ffffff');
    this.scene.add(tag);
    visit(this.scene, true);
    const r = this.renderer;
    r.setScissorTest(true);
    r.setScissor(0, 0, 1, 1);
    r.render(this.scene, this.camera);
    r.setScissorTest(false);
    undo.reverse().forEach((f) => f());
    this.scene.remove(tag);
    tag.material.map.dispose(); tag.material.dispose();
  }
}
const _v = new THREE.Vector3();

// ---- Textures -------------------------------------------------------------------

/** Paint a texture with Canvas 2D. fn(ctx, w, h). */
export function paint(w, h, fn, { srgb = true, repeat = null, mips = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  fn(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (!mips) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Smooth value noise that tiles every `period` cells. */
export function makeNoise(seed = 1, period = 64) {
  const r = rng(seed), g = Float32Array.from({ length: period * period }, () => r());
  const at = (x, y) => g[((y % period + period) % period) * period + ((x % period + period) % period)];
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  n.fbm = (x, y, oct = 4) => { let v = 0, amp = 0.5, tot = 0; for (let i = 0; i < oct; i++) { v += n(x, y) * amp; tot += amp; amp /= 2; x *= 2; y *= 2; } return v / tot; };
  return n;
}

const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** Fill a canvas pixel by pixel from a 0..1 value and a list of colors to blend through. */
export function pixels(g, w, h, colors, fn) {
  const img = g.createImageData(w, h), d = img.data, cs = colors.map(hexRgb);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const v = Math.min(0.9999, Math.max(0, fn(x / w, y / h))) * (cs.length - 1), k = Math.floor(v), f = v - k;
    const a = cs[k], b = cs[k + 1];
    d[i] = a[0] + (b[0] - a[0]) * f; d[i + 1] = a[1] + (b[1] - a[1]) * f; d[i + 2] = a[2] + (b[2] - a[2]) * f; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

/** Straight wood grain along x. */
export function paintWood(g, w, h, { colors = ['#3a1f10', '#6d3f20', '#8a5630'], seed = 3, rings = 9 } = {}) {
  const n = makeNoise(seed);
  pixels(g, w, h, colors, (u, v) => {
    const warp = n.fbm(u * 2, v * 6, 3) * 1.6;
    const ring = (Math.sin((v * rings + warp) * 6.283) + 1) / 2;
    return ring * 0.45 + n(u * 6, v * 180) * 0.35 + n.fbm(u * 4, v * 30, 2) * 0.25;
  });
}

/** Polished stone with veins. */
export function paintMarble(g, w, h, { colors = ['#f4efe6', '#e6ddcf', '#b9a98f'], seed = 5, scale = 4, vein = 0.75 } = {}) {
  const n = makeNoise(seed);
  pixels(g, w, h, colors, (u, v) => {
    const f = n.fbm(u * scale, v * scale, 5);
    const line = 1 - Math.abs(Math.sin((u * 3 + v * 2 + f * 3.2) * 3.1416));
    return Math.pow(line, 7) * vein + f * 0.28;
  });
}

// ---- Shapes ------------------------------------------------------------------------

const { RoundedBoxGeometry, mergeGeometries } = THREE;

/** Rounded box with its bottom at y = 0. */
export function slab(w, h, d, r = 0.1, seg = 3) {
  const g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, h / 2.01, w / 2.01, d / 2.01));
  g.translate(0, h / 2, 0);
  return g;
}

/** Give a whole geometry one color (for merged meshes with vertexColors). */
export function tint(geo, color) {
  const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/** Merge parts into one draw call. */
export function merge(list) {
  const clean = list.map((g) => {
    const x = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'color'].includes(k)) x.deleteAttribute(k);
    return x;
  });
  return mergeGeometries(clean);
}

const softDot = paint(64, 64, (g) => {
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,.55)');
  grad.addColorStop(0.55, 'rgba(255,255,255,.14)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
});

/** Dark soft spot under an object, so it sits on the ground even with shadows off. */
export function contactShadow(w, d = w, opacity = 0.55) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: softDot, color: 0x000000, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

/** Soft pool of light on the ground. */
export function lightPool(color, w, d = w, opacity = 0.6) {
  const m = contactShadow(w, d, opacity);
  m.material.color.set(color);
  m.material.blending = THREE.AdditiveBlending;
  return m;
}

// ---- Particles and glows ---------------------------------------------------------------
// One draw call for every spark, flame and glow on screen.

// Adds light and leaves see-through alone, so glows also brighten a picture behind the canvas.
/** Blending for light: brightens what's behind it, also when that is a pre-drawn picture under the canvas. */
export const GLOW = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

export class Fx {
  constructor(scene, max = 900) {
    this.max = max;
    this.list = [];
    this.rings = [];
    this.glows = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: softDot }, h: { value: 1080 } },
      vertexShader: 'attribute vec4 color; attribute float size; varying vec4 vC; uniform float h; void main(){ vC=color; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=min(900., size*h*projectionMatrix[1][1]*.5/-p.z); }',
      fragmentShader: 'uniform sampler2D map; varying vec4 vC; void main(){ float a=texture2D(map,gl_PointCoord).a*vC.a; gl_FragColor=vec4(vC.rgb*a+vec3(a*a*a*.35)*vC.a, 1.); }',
      ...GLOW, depthWrite: false, transparent: true,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    scene.add(this.points);
    this.ringPool = Array.from({ length: 10 }, () => {
      const m = new THREE.Mesh(RING_GEO, new THREE.MeshBasicMaterial({ transparent: true, ...GLOW, depthWrite: false, side: THREE.DoubleSide }));
      m.visible = false; m.renderOrder = 19;
      scene.add(m);
      return m;
    });
  }

  /** Sparks from a point. `up` biases them upward, `gravity` pulls them down. */
  burst(x, y, z, color, n = 14, { speed = 5, life = 0.6, size = 0.25, gravity = 6, up = 0.5, drag = 1.5 } = {}) {
    const c = colorOf(color);
    for (let i = 0; i < n && this.list.length < this.max * 0.8; i++) {
      const a = Math.random() * 6.283, e = Math.random() * 2 - 1, k = Math.sqrt(1 - e * e), s = speed * (0.25 + Math.random() * 0.75);
      const l = life * (0.5 + Math.random() * 0.5);
      this.list.push({ x, y, z, vx: Math.cos(a) * k * s, vy: (e * (1 - up) + up * Math.random()) * s, vz: Math.sin(a) * k * s, life: l, max: l, c, size: size * (0.5 + Math.random() * 0.8), gravity, drag });
    }
  }

  /** One particle with a set velocity (exhaust, smoke trails). */
  puff(x, y, z, vx, vy, vz, color, size, life, gravity = 0) {
    if (this.list.length < this.max * 0.8) this.list.push({ x, y, z, vx, vy, vz, life, max: life, c: colorOf(color), size, gravity, drag: 1 });
  }

  /** A glow for this frame only. Call every frame from the draw function. */
  glow(x, y, z, color, size, alpha = 0.6) {
    const i = this.glows;
    if (i >= this.max * 0.2) return;
    this.glows++;
    this.#put(i, x, y, z, colorOf(color), size, alpha);
  }

  /** Shock wave. `face` is 'floor' or 'camera'. */
  ring(x, y, z, color, max = 2, life = 0.45, face = 'floor') {
    const m = this.ringPool.find((r) => !r.visible) || this.ringPool[0];
    m.visible = true;
    m.position.set(x, y, z);
    m.material.color.copy(colorOf(color));
    m.rotation.set(face === 'floor' ? -Math.PI / 2 : 0, 0, 0);
    m.userData = { t: 0, life, max };
    this.rings.push(m);
  }

  #put(i, x, y, z, c, size, a) {
    const p = i * 3, q = i * 4;
    this.pos[p] = x; this.pos[p + 1] = y; this.pos[p + 2] = z;
    this.col[q] = c.r; this.col[q + 1] = c.g; this.col[q + 2] = c.b; this.col[q + 3] = a;
    this.size[i] = size;
  }

  /** Move everything and upload. Call once per frame, after the glow() calls. */
  update(dt, stage) {
    if (stage) this.mat.uniforms.h.value = stage.renderer.domElement.height;
    let n = this.glows;
    const keep = [];
    for (const p of this.list) {
      p.life -= dt;
      if (p.life <= 0) continue;
      keep.push(p);
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy = p.vy * d - p.gravity * dt; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (n < this.max) { const k = p.life / p.max; this.#put(n++, p.x, p.y, p.z, p.c, p.size * (0.4 + 0.6 * k), k); }
    }
    this.list = keep;
    this.glows = 0;
    this.geo.setDrawRange(0, n);
    for (const k of ['position', 'color', 'size']) this.geo.attributes[k].needsUpdate = true;
    this.rings = this.rings.filter((m) => {
      const u = m.userData;
      u.t += dt;
      const k = Math.min(1, u.t / u.life);
      m.scale.setScalar(Math.max(0.001, u.max * (1 - (1 - k) ** 2)));
      m.material.opacity = (1 - k) * 0.9;
      m.visible = k < 1;
      return m.visible;
    });
  }

  clear() { this.list.length = 0; }
}
const RING_GEO = new THREE.RingGeometry(0.82, 1, 48);
const colors = new Map();
export function colorOf(c) {
  if (c.isColor) return c;
  if (!colors.has(c)) colors.set(c, new THREE.Color(c));
  return colors.get(c);
}

// ---- Name tags ----------------------------------------------------------------------------

/** Floating name tag that keeps the same size on screen. Add it to an object or the scene. */
export function nameTag(text, color, { px = 34 } = {}) {
  const H = 72, c = document.createElement('canvas');
  let g = c.getContext('2d');
  const font = '700 40px "Baloo 2", system-ui, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 56;
  c.width = w; c.height = H;
  g = c.getContext('2d');
  g.beginPath(); g.roundRect(3, 3, w - 6, H - 6, 33);
  g.fillStyle = 'rgba(9,8,20,.82)'; g.fill();
  g.lineWidth = 4; g.strokeStyle = color; g.stroke();
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#fff'; g.fillText(text, w / 2, H / 2 + 5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }));
  s.userData.fit = (camera) => { const k = (px / 1080) * 2 * Math.tan(camera.fov * Math.PI / 360); s.scale.set((k * w) / H, k, 1); };
  s.center.set(0.5, 0);
  s.renderOrder = 30;
  return s;
}

/** Keeps one name tag per player and rebuilds it when the name changes. */
export class Tags {
  constructor(stage, opts) { this.stage = stage; this.opts = opts; this.map = new Map(); this.seen = new Set(); }
  /** Show a tag this frame. */
  at(id, text, color, x, y, z, alpha = 1) {
    let e = this.map.get(id);
    if (!e || e.key !== text + color) {
      if (e) this.#drop(e);
      e = { key: text + color, s: nameTag(text, color, this.opts) };
      this.stage.scene.add(e.s);
      this.map.set(id, e);
    }
    e.s.userData.fit(this.stage.camera);
    e.s.position.set(x, y, z);
    e.s.material.opacity = alpha;
    e.s.visible = alpha > 0.01;
    this.seen.add(id);
  }
  /** Hide tags that weren't placed this frame. */
  flush() {
    for (const [id, e] of this.map) if (!this.seen.has(id)) e.s.visible = false;
    this.seen.clear();
  }
  #drop(e) { this.stage.scene.remove(e.s); e.s.material.map.dispose(); e.s.material.dispose(); }
}

/** Many copies of one model in one draw call. Set them each frame with put(), then flush(). */
export class Crowd {
  constructor(scene, geo, mat, max, { shadow = false, colors: tinted = false } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    if (tinted) for (let i = 0; i < max; i++) this.mesh.setColorAt(i, WHITE);
    this.n = 0; this.max = max;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }
  put(matrix, color) {
    if (this.n >= this.max) return;
    this.mesh.setMatrixAt(this.n, matrix);
    if (color) this.mesh.setColorAt(this.n, colorOf(color));
    this.n++;
  }
  flush() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.n = 0;
  }
}
const WHITE = new THREE.Color(1, 1, 1);
