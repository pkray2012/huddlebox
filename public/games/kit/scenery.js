// Roadside scenery shared by the racing games: painted sunset sky, palms,
// buildings with lit windows, street lamps. Each kind is one instanced draw call.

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

export function palmGeo(seed = 1) {
  const r = rng(seed), parts = [], H = 7.5, bend = 0.9;
  const trunk = [];
  for (let i = 0; i <= 10; i++) { const k = i / 10; trunk.push(new THREE.Vector3(bend * k * k, H * k, 0)); }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunk), 26, 0.19, 7);
  parts.push(tint(tube, '#7a563c'));
  // Bark rings and a crown bulb.
  for (let i = 1; i < 14; i++) { const k = i / 14, g = new THREE.CylinderGeometry(0.2, 0.215, 0.09, 7); g.translate(bend * k * k, H * k, 0); parts.push(tint(g, '#5d3f2c')); }
  const bulb = new THREE.SphereGeometry(0.36, 8, 6); bulb.translate(bend, H - 0.05, 0); parts.push(tint(bulb, '#4c6a34'));
  // Fronds: folded, drooping strips.
  for (let f = 0; f < 13; f++) {
    const a = (f / 13) * 6.283 + r() * 0.3, len = 3.6 + r() * 0.9, pos = [], idx = [];
    for (let i = 0; i <= 6; i++) {
      const k = i / 6, x = len * k, y = 0.7 * Math.sin(k * 2.2) - 2.2 * k * k * (0.7 + (f % 3) * 0.25), w = 0.66 * Math.sin(Math.min(1, k * 1.25 + 0.12) * Math.PI) + 0.02;
      pos.push(x, y - w * 0.45, -w, x, y, 0, x, y - w * 0.45, w);
      if (i) { const b = i * 3; idx.push(b - 3, b - 2, b, b, b - 2, b + 1, b - 2, b - 1, b + 1, b + 1, b - 1, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.rotateY(a); g.translate(bend, H, 0);
    parts.push(tint(g, ['#2f8f58', '#3aa565', '#27784c'][f % 3]));
  }
  return merge(parts);
}

export function lampGeo() {
  const parts = [];
  const pole = new THREE.CylinderGeometry(0.07, 0.12, 8, 8); pole.translate(0, 4, 0); parts.push(tint(pole, '#3b3a4c'));
  const arm = slab(2.6, 0.1, 0.12, 0.04); arm.translate(1.2, 7.9, 0); parts.push(tint(arm, '#3b3a4c'));
  const head = slab(0.9, 0.12, 0.34, 0.05); head.translate(2.4, 7.78, 0); parts.push(tint(head, '#fff2cf'));
  return merge(parts);
}

/** Window lights for tower blocks: dark glass with warm and cool rooms. */
export function windowTexture(seed = 3, lit = 0.42) {
  const r = rng(seed);
  return paint(256, 512, (g, w, h) => {
    g.fillStyle = '#15121f'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 12; x++) {
      const on = r() < lit, c = on ? ['#ffd48a', '#ffbf6e', '#fff0c8', '#9fd8ff', '#ff9ad0'][Math.floor(r() * 5)] : ['#2a2540', '#322b4a', '#241f38'][Math.floor(r() * 3)];
      g.fillStyle = c; g.fillRect(x * 21.3 + 4, y * 16 + 4, 14, 9);
    }
  }, { repeat: [1, 1] });
}

/** Tower blocks. put(x, z, w, h, d, tone) each frame, then flush(). */
export class Towers {
  constructor(scene, max, seed = 3, glow = 0.9, lit = 0.42) {
    const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
    for (let i = 8; i < 16; i++) g.attributes.uv.setXY(i, 0.004, 0.004);   // plain roofs, no windows on top
    const tex = windowTexture(seed, lit);
    this.crowd = new Crowd(scene, g, new THREE.MeshStandardMaterial({ color: '#8a7fa8', map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: glow, roughness: 0.35, metalness: 0.2 }), max, { colors: true });
    this.m = new THREE.Matrix4();
  }
  put(x, z, w, h, d, tone = '#ffffff') { this.m.makeScale(w, h, d).setPosition(x, 0, z); this.crowd.put(this.m, tone); }
  flush() { this.crowd.flush(); }
}
