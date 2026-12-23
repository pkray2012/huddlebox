// Shapes the scenery of several games share. Only used by tools/scenery/<game>/scene.js.
import { THREE, slab, tint, merge } from '/games/kit/gfx.js';

/** Collects { name, geo, at } parts for export.cjs. */
export function collector() {
  const parts = [];
  return { parts, add: (name, geo, at) => parts.push({ name, geo, at }) };
}
/** Rounded box by its middle and the height of its top. */
export const box = (w, h, d, r, x, top, z, seg = 8) => { const g = slab(w, h, d, r, seg); g.translate(x, top - h, z); return g; };
/** Turned shape from [[radius, height], ...], smoothed between the points unless `crisp`. */
export function lathe(points, { seg = 128, crisp = false } = {}) {
  const p = points.map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(crisp ? p : new THREE.SplineCurve(p).getPoints(points.length * 12), seg);
}
export const torus = (r, thick, x, y, z, seg = 160) => { const g = new THREE.TorusGeometry(r, thick, 20, seg); g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; };
/** A flat figure with a small bevel lying on the table, its top at `top`. points: [[x, z], ...] */
export function plate(points, h, bevel, top) {
  const s = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 24 });
  g.rotateX(-Math.PI / 2); g.translate(0, top - h - bevel, 0);
  return g;
}
export const starPoints = (x, z, r, inner = 0.45, n = 5) => Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * 6.28318 - Math.PI / 2, q = i % 2 ? r * inner : r; return [x + Math.cos(a) * q, z + Math.sin(a) * q]; });
export const matrix = (x, y, z, { ry = 0, rx = 0, rz = 0, s = 1 } = {}) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s)).elements.slice();
/** Paints a picture for a material. */
export function picture(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d'), w, h);
  return c.toDataURL('image/png');
}
export { THREE, tint, merge };
/** A box whose uv counts windows, for Mat.windows() in blender.py. */
export function tower(x, base, z, w, h, d, color, seedU) {
  const g = new THREE.BoxGeometry(w, h, d), n = g.attributes.normal, p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const side = Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) + d / 2 + w : p.getX(i) + w / 2, roof = Math.abs(n.getY(i)) > 0.5;
    uv.setXY(i, roof ? -5 : side / 0.62 + seedU * 37, roof ? -5 : (p.getY(i) + h / 2) / 0.82);
  }
  g.translate(x, base + h / 2, z);
  return tint(g, color);
}
