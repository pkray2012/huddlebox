// Still-life backdrops: a small 3D scene that is lit and rendered once, then left
// alone, so the drawing games get rich scenery at no cost per frame.
// Everything is placed in screen pixels (1920x1080); height is toward the viewer.

import { THREE, Stage3D, paint, paintWood, slab, tint, merge, rng } from './gfx.js';

const S = 1 / 100;
export const at = (x, y, z = 0) => [(x - 960) * S, (540 - y) * S, z];

export class Still {
  constructor({ env, key = '#fff2dc', fill = ['#ffffff', '#b08a70', 0.9] }) {
    this.stage = new Stage3D({ fov: 2 * Math.atan(5.4 / 40) * 180 / Math.PI, near: 1, far: 80 });
    this.scene = this.stage.scene;
    this.stage.environment({ top: '#ffffff', side: '#d8c8c0', floor: '#8a7a78', intensity: 0.7, lamps: [['#ffffff', 5, -0.5, 0.6, 0.6, 0.6]], ...env });
    this.stage.keyLight(key, 2.4, [-9, 11, 15], 12);
    this.scene.add(new THREE.HemisphereLight(...fill));
    this.stage.camera.position.set(0, 0, 40);
    addEventListener('resize', () => this.shoot());
    document.addEventListener('visibilitychange', () => this.shoot());
  }
  /** Take the picture. */
  shoot() { this.stage.renderer.render(this.scene, this.stage.camera); }

  add(geo, x, y, z = 0, { color, mat, rot = 0, shadow = true, ...o } = {}) {
    const m = new THREE.Mesh(geo, mat || new THREE.MeshStandardMaterial({ roughness: 0.5, ...(color ? { color } : { vertexColors: true }), ...o }));
    m.position.set(...at(x, y, z)); m.rotation.z = rot; m.castShadow = shadow; m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  wood(x, y, w, h, colors, { seed = 4, rings = 7, planks = 0, tex = [2048, 1152], rough = 0.55 } = {}) {
    const map = paint(...tex, (g, W, H) => {
      paintWood(g, W, H, { colors, seed, rings });
      for (let i = 1; i < planks; i++) { g.fillStyle = 'rgba(40,16,8,.5)'; g.fillRect(0, (H / planks) * i, W, 4); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, (H / planks) * i + 4, W, 2); }
    });
    return this.add(new THREE.PlaneGeometry(w * S, h * S), x, y, 0, { mat: new THREE.MeshStandardMaterial({ map, roughness: rough }), shadow: false });
  }

  /** A flat board or sheet: w x h pixels, `d` thick. */
  board(x, y, w, h, d, color, { z = 0, r = 0.05, rot = 0, ...o } = {}) {
    const g = slab(w * S, d, h * S, r); g.rotateX(Math.PI / 2);
    return this.add(g, x, y, z, { color, rot, ...o });
  }

  pencil(x, y, len, color, rot) {
    const L = len * S, p = [], cyl = (r0, r1, h, at, c, n = 6) => { const g = new THREE.CylinderGeometry(r0, r1, h, n); g.translate(0, at + h / 2, 0); p.push(tint(g, c)); };
    cyl(0.13, 0.13, L, 0, color); cyl(0.05, 0.13, 0.34, L, '#f2cf9c', 12); cyl(0.005, 0.05, 0.14, L + 0.34, color, 10); cyl(0.135, 0.135, 0.22, -0.22, '#d8d8e4', 14); cyl(0.12, 0.12, 0.22, -0.44, '#ff8a9c', 14);
    return this.add(merge(p), x, y, 0.13, { rot, roughness: 0.35 });
  }

  marker(x, y, color, rot) {
    const p = [], cyl = (r0, r1, h, at, c) => { const g = new THREE.CylinderGeometry(r0, r1, h, 20); g.translate(0, at + h / 2, 0); p.push(tint(g, c)); };
    cyl(0.2, 0.2, 1.7, 0, '#ffffff'); cyl(0.21, 0.21, 0.95, 1.7, color); cyl(0.15, 0.21, 0.08, 2.65, color); cyl(0.21, 0.21, 0.24, -0.1, color); cyl(0.205, 0.205, 0.3, 0.7, color);
    return this.add(merge(p), x, y, 0.21, { rot, roughness: 0.22 });
  }

  chalk(x, y, color, rot = Math.PI / 2, len = 0.8) {
    const g = new THREE.CylinderGeometry(0.075, 0.09, len, 14);
    return this.add(g, x, y, 0.2, { color, rot, roughness: 1 });
  }
}
export { THREE, paint, rng, slab, tint, merge };
