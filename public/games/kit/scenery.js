// Roadside scenery shared by the racing games: sky, palms, buildings, street lamps.
// Each kind is one instanced draw call.

import { THREE, paint, rng, makeNoise, tint, merge, slab, Crowd } from './gfx.js';

/** Painted sky with sun, clouds, mountains and a far skyline. Horizon sits at `horizon` (0..1 from the top). */
export function skyTexture({ stops, sun = null, clouds = '#ffb08a', cloudAlpha = 0.6, hills = ['#6a3a6e', '#43284f'], city = '#2c1c3c', stars = 0, horizon = 0.62, seed = 4, ground = null }) {
  return paint(2048, 1024, (g, w, h) => {
    const hz = h * horizon, r = rng(seed), n = makeNoise(seed);
    const sky = g.createLinearGradient(0, 0, 0, hz);
    stops.forEach(([k, c]) => sky.addColorStop(k, c));
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (let i = 0; i < stars; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.8})`; const s = r() * 1.6 + 0.6; g.fillRect(r() * w, r() * hz * 0.75, s, s); }
    if (sun) {
      const [sx, sy, sr, core, glow] = sun, x = sx * w, y = sy * h;
      const gl = g.createRadialGradient(x, y, sr * 0.6, x, y, sr * 7);
      gl.addColorStop(0, glow); gl.addColorStop(1, 'rgba(255,120,80,0)');
      g.fillStyle = gl; g.fillRect(0, 0, w, h);
      const d = g.createRadialGradient(x, y, 0, x, y, sr);
      d.addColorStop(0, '#fffdf0'); d.addColorStop(0.75, core); d.addColorStop(1, core);
      g.fillStyle = d; g.beginPath(); g.arc(x, y, sr, 0, 7); g.fill();
    }
    // Clouds: stretched noise, brighter underneath where the low sun catches them.
    const c = document.createElement('canvas'); c.width = 512; c.height = 256;
    const cg = c.getContext('2d'), img = cg.createImageData(512, 256), rgb = new THREE.Color(clouds);
    rgb.convertLinearToSRGB();
    for (let y = 0, i = 0; y < 256; y++) for (let x = 0; x < 512; x++, i += 4) {
      const v = y / 256, f = n.fbm(x / 64, (y / 256) * 11, 5), below = n.fbm(x / 64, ((y + 7) / 256) * 11, 5);
      const a = Math.max(0, f - 0.5) * 3.4 * Math.sin(Math.min(1, v * 1.12) * Math.PI);
      const lit = Math.min(1, Math.max(0, 0.72 + (f - below) * 5));
      img.data[i] = rgb.r * 255 * lit + 40 * (1 - lit); img.data[i + 1] = rgb.g * 255 * lit + 20 * (1 - lit); img.data[i + 2] = rgb.b * 255 * lit + 70 * (1 - lit);
      img.data[i + 3] = Math.min(1, a) * cloudAlpha * 255;
    }
    cg.putImageData(img, 0, 0);
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, w, hz);
    g.fillStyle = ground || city || hills[hills.length - 1] || stops[stops.length - 1][1]; g.fillRect(0, hz, w, h - hz);
    // Mountains, two ranges.
    hills.forEach((col, k) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, hz + 4);
      for (let x = 0; x <= w; x += 8) g.lineTo(x, hz - 12 - n.fbm(x / (190 - k * 60) + k * 20, k * 9, 5) ** 1.6 * (230 - k * 110));
      g.lineTo(w, hz + 4); g.fill();
    });
    if (city) {
      for (let x = 0; x < w;) {
        const bw = 14 + r() * 34, bh = 20 + r() ** 2.4 * 120;
        g.fillStyle = city; g.fillRect(x, hz - bh, bw, bh + 6);
        g.fillStyle = 'rgba(255,214,140,.75)';
        for (let wy = hz - bh + 5; wy < hz - 5; wy += 6) for (let wx = x + 3; wx < x + bw - 3; wx += 5) if (r() < 0.3) g.fillRect(wx, wy, 2, 3);
        x += bw + r() * 8;
      }
    }
  }, { mips: false });
}

/** A backdrop plane with the sky painted on it. Keep it centred on the camera with follow(). */
export class Sky {
  constructor(scene, tex, { dist = 380, width = 900, horizon = 0.62 } = {}) {
    const h = width / 2;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, h), new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = -10;
    this.dist = dist; this.up = h * (horizon - 0.5);
    scene.add(this.mesh);
  }
  follow(cam, y = 0) { this.mesh.position.set(cam.position.x, y + this.up, cam.position.z - this.dist); }
}

export function lampGeo() {
  const parts = [];
  const pole = new THREE.CylinderGeometry(0.07, 0.12, 8, 8); pole.translate(0, 4, 0); parts.push(tint(pole, '#3b3a4c'));
  const arm = slab(2.6, 0.1, 0.12, 0.04); arm.translate(1.2, 7.9, 0); parts.push(tint(arm, '#3b3a4c'));
  const head = slab(0.9, 0.12, 0.34, 0.05); head.translate(2.4, 7.78, 0); parts.push(tint(head, '#fff2cf'));
  return merge(parts);
}

// ---- Pre-drawn surfaces (tools/scenery/racing) ----------------------------------------------

const loads = [], loader = new THREE.TextureLoader();
/** A drawn surface from kit/art. repeat: how often it fits on the mesh; its pattern has no seams. */
export function art(name, repeat = null) {
  const t = loader.load(`/games/kit/art/${name}.webp`, () => done(), undefined, () => done());
  let done; loads.push(new Promise((ok) => { done = ok; }));
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
/** Resolves once every art() so far has loaded. Wait for it before hub.connect(). */
export const artReady = () => Promise.all(loads);

/** Buildings with real-looking fronts: rooms, balconies, brick. put(x, z, w, h, d, tone, style) each frame, then flush(). */
export class Towers {
  constructor(scene, max) {
    const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
    // The light is in the drawing already. Sides turned from the sun are darker, and roofs are plain.
    const n = g.attributes.normal, col = [];
    for (let i = 0; i < n.count; i++) { const k = Math.abs(n.getY(i)) > 0.5 ? 0.12 : n.getX(i) < -0.5 ? 1 : n.getX(i) > 0.5 ? 0.6 : 0.78; col.push(k, k, k); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.styles = [0, 1, 2, 3].map((i) => {
      const mat = new THREE.MeshBasicMaterial({ map: art(`front${i}`, [1, 1]), vertexColors: true });
      // A front is 8 rooms of 3 m wide and 8 floors of 3.5 m high. Show whole ones, however big the building is.
      mat.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vMapUv *= floor(vec2(length((abs(normal.x) > 0.5 ? instanceMatrix[2] : instanceMatrix[0]).xyz) / 3.0, length(instanceMatrix[1].xyz) / 3.5) + 0.5) / 8.0;`); };
      mat.customProgramCacheKey = () => 'front';
      return new Crowd(scene, g, mat, max, { colors: true });
    });
    this.m = new THREE.Matrix4();
  }
  put(x, z, w, h, d, tone = '#ffffff', style = 0) { this.m.makeScale(w, h, d).setPosition(x, 0, z); this.styles[style % 4].put(this.m, tone); }
  flush() { for (const s of this.styles) s.flush(); }
}

/** Palms, drawn on cards that face the camera. put(x, z, size, kind) from far to near, then flush(). */
export class Palms {
  constructor(scene, max) {
    this.kinds = [0, 1].map((i) => new Crowd(scene, new THREE.PlaneGeometry(9.2, 10).translate(0, 4.8, 0), new THREE.MeshBasicMaterial({ map: art(`palm${i}`), transparent: true, alphaTest: 0.3 }), max));
    this.m = new THREE.Matrix4();
  }
  put(x, z, size, kind) { this.kinds[kind % 2].put(this.m.makeScale(size, size, size).setPosition(x, -0.1, z)); }
  flush() { for (const k of this.kinds) k.flush(); }
}
