// Jetstorm in 3D: suited-up pilots with jetpacks, their guns, pickups and
// explosions, fought over the five arenas in arenas.js. Reads the simulation, never changes it.

import { THREE, Stage3D, Fx, Tags, Crowd, slab, tint, merge, contactShadow, colorOf } from '../kit/gfx.js';
import { pop } from '../kit/hud.js';
import { WORLD } from './map.js';
import { PICKUP_LIFETIME, GUN_TIME } from './game.js';
import { buildArena, U, X, Y, EYE } from './arenas.js';

const FOV = 30, HALF_H = WORLD.h * U / 2, HALF_W = WORLD.w * U / 2, DIST = HALF_H / Math.tan(FOV * Math.PI / 360), MID = Y(WORLD.h / 2);
const SIZE = 1.5;    // pilots are drawn a little larger than their hit box, so they read from the sofa

export const PICKUP_COLOR = { shotgun: '#ff5fc0', sniper: '#39e0ff', nades: '#ffd23f', health: '#4dff8a', shield: '#5a94ff', speed: '#fff27a', power: '#ff5a4f', fuel: '#ffa53a' };

const mv = (g, x, y, z) => { g.translate(x, y, z); return g; };
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1, w = 20) => { const g = new THREE.SphereGeometry(r, w, Math.round(w * 0.7)); g.scale(sx, sy, sz); return mv(g, x, y, z); };
const tube = (r0, r1, h, x, y, z, axis = 'y', n = 14) => { const g = new THREE.CylinderGeometry(r0, r1, h, n); if (axis === 'x') g.rotateZ(-Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); return mv(g, x, y, z); };
const bx = (w, h, d, x, y, z, r = 0.04) => mv(slab(w, h, d, r, 2), x, y - h / 2, z);

/** Pilot facing +x, feet at y = 0, about 1.35 tall. */
function pilotGeo() {
  const suit = [], trim = [], glow = [];
  suit.push(ball(0.37, 0.02, 1.0, 0, 1, 0.98, 1, 28));                                    // helmet
  suit.push(ball(0.3, 0, 0.56, 0, 0.95, 1.02, 1.05));                                      // chest
  for (const s of [-1, 1]) { trim.push(tint(tube(0.1, 0.1, 0.1, 0, 1.0, s * 0.35, 'z'), '#f4f2ff')); suit.push(ball(0.12, 0, 0.68, s * 0.31)); }
  const visor = new THREE.SphereGeometry(0.375, 28, 14, -1.08 + Math.PI, 2.16, 1.08, 0.86); visor.scale(1.03, 1, 1.03); trim.push(tint(mv(visor, 0.03, 1.0, 0), '#0c1130'));
  const shine = new THREE.SphereGeometry(0.385, 12, 6, -0.75 + Math.PI, 0.5, 1.22, 0.24); shine.scale(1.03, 1, 1.03); glow.push(tint(mv(shine, 0.035, 1.0, 0), '#bfeaff'));
  trim.push(tint(tube(0.3, 0.32, 0.09, 0, 0.74, 0), '#f4f2ff'), tint(tube(0.29, 0.29, 0.1, 0, 0.36, 0), '#2a2744'), tint(bx(0.09, 0.12, 0.15, 0.28, 0.36, 0), '#ffcf4a'));
  trim.push(tint(bx(0.05, 0.16, 0.24, 0.27, 0.6, 0), '#f4f2ff')); glow.push(tint(bx(0.03, 0.05, 0.05, 0.3, 0.62, -0.05, 0.01), '#6affc8'), tint(bx(0.03, 0.05, 0.05, 0.3, 0.62, 0.05, 0.01), '#ff6a6a'));
  trim.push(tint(bx(0.44, 0.05, 0.08, -0.02, 1.38, 0, 0.02), '#ffffff'));
  // Jetpack: twin tanks, nozzles, fins.
  for (const s of [-1, 1]) {
    trim.push(tint(tube(0.13, 0.13, 0.42, -0.4, 0.62, s * 0.15), '#dfe2f4'), tint(ball(0.13, -0.4, 0.83, s * 0.15), '#ff8a3a'), tint(tube(0.08, 0.14, 0.13, -0.4, 0.35, s * 0.15), '#33304f'));
    const fin = slab(0.26, 0.05, 0.3, 0.02); fin.rotateX(s * 0.5); suit.push(mv(fin, -0.44, 0.6, s * 0.34));
  }
  trim.push(tint(bx(0.16, 0.3, 0.18, -0.3, 0.62, 0), '#33304f'));
  const leg = [], boot = [];   // hip at the origin
  leg.push(tube(0.115, 0.1, 0.24, 0, -0.1, 0)); boot.push(tint(ball(0.13, 0.05, -0.27, 0, 1.35, 0.72, 1), '#f4f2ff'), tint(bx(0.34, 0.06, 0.24, 0.05, -0.325, 0, 0.02), '#2a2744'));
  return { suit: merge(suit), trim: merge(trim), glow: merge(glow), leg: merge(leg), boot: merge(boot) };
}

/** Guns point along +x with the grip at the origin; both gloves hold on. */
function gunGeo() {
  const dark = '#2b2947', pale = '#eceaff';
  const arms = (x2) => [tint(ball(0.1, 0.06, -0.06, 0.02), pale), tint(ball(0.095, x2, -0.09, 0), pale)];
  return {
    blaster: { body: merge([...arms(0.34), tint(bx(0.62, 0.17, 0.15, 0.26, 0.04, 0, 0.05), pale), tint(bx(0.3, 0.1, 0.17, 0.12, 0.11, 0), dark), tint(tube(0.05, 0.065, 0.2, 0.62, 0.04, 0, 'x'), dark), tint(bx(0.1, 0.2, 0.09, 0.04, -0.12, 0), dark)]), glow: merge([tint(bx(0.34, 0.04, 0.17, 0.3, 0.03, 0, 0.01), '#7affea')]) },
    shotgun: { body: merge([...arms(0.44), tint(tube(0.07, 0.07, 0.66, 0.5, 0.09, 0, 'x'), '#8a86b0'), tint(tube(0.07, 0.07, 0.66, 0.5, -0.02, 0, 'x'), '#8a86b0'), tint(bx(0.34, 0.24, 0.17, 0.06, 0.03, 0, 0.05), '#ff5fc0'), tint(bx(0.26, 0.13, 0.19, 0.46, -0.07, 0, 0.05), dark), tint(bx(0.28, 0.15, 0.12, -0.2, -0.05, 0, 0.05), '#a8603a')]), glow: merge([tint(tube(0.05, 0.05, 0.02, 0.84, 0.09, 0, 'x'), '#ffcf6a'), tint(tube(0.05, 0.05, 0.02, 0.84, -0.02, 0, 'x'), '#ffcf6a')]) },
    sniper: { body: merge([...arms(0.46), tint(bx(1.1, 0.07, 0.08, 0.55, 0.11, 0, 0.02), pale), tint(bx(1.1, 0.07, 0.08, 0.55, -0.03, 0, 0.02), pale), tint(bx(0.46, 0.24, 0.16, 0.05, 0.03, 0, 0.05), '#2f6ad8'), tint(tube(0.07, 0.07, 0.34, 0.14, 0.24, 0, 'x'), dark)]), glow: merge([tint(bx(1.0, 0.045, 0.05, 0.6, 0.04, 0, 0.01), '#4ff0ff'), tint(tube(0.055, 0.055, 0.02, 0.32, 0.24, 0, 'x'), '#ff6a8a')]) },
  };
}

/** Icon models that float inside the pickup bubbles. */
function pickupGeo(guns) {
  const ex = (pts, d = 0.2) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth: d, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }); return mv(g, 0, 0, -d / 2); };
  const small = (g, k, x) => { const c = g.clone(); c.translate(-x, 0, 0); c.scale(k, k, k); c.rotateZ(0.35); return c; };
  const digit = (w, h, x, y, a = 0) => { const g = slab(w, h, 0.2, 0.04, 2); g.translate(0, -h / 2, 0); g.rotateZ(a); return mv(g, x, y, 0); };
  const shield = new THREE.Shape(); shield.moveTo(0, 0.42); shield.quadraticCurveTo(0.18, 0.32, 0.36, 0.3); shield.quadraticCurveTo(0.36, -0.2, 0, -0.44); shield.quadraticCurveTo(-0.36, -0.2, -0.36, 0.3); shield.quadraticCurveTo(-0.18, 0.32, 0, 0.42);
  const sg = mv(new THREE.ExtrudeGeometry(shield, { depth: 0.14, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 10 }), 0, 0, -0.07);
  const inner = sg.clone().scale(0.68, 0.68, 1.2);
  const P = PICKUP_COLOR;
  return {
    shotgun: small(guns.shotgun.body, 0.78, 0.32), sniper: small(guns.sniper.body, 0.68, 0.45),
    nades: merge([tint(ball(0.3, 0, -0.06, 0), '#5aa84a'), tint(new THREE.TorusGeometry(0.3, 0.035, 6, 24).translate(0, -0.06, 0).rotateX(0), '#3a7a34'), tint(tube(0.1, 0.12, 0.14, 0, 0.28, 0), '#d8d4e8'), tint(bx(0.34, 0.07, 0.12, 0.1, 0.38, 0), P.nades), tint(new THREE.TorusGeometry(0.1, 0.03, 6, 16).translate(-0.18, 0.32, 0), P.nades)]),
    health: merge([tint(digit(0.24, 0.76, 0, 0), '#ffffff'), tint(digit(0.76, 0.24, 0, 0), '#ffffff'), tint(mv(slab(0.14, 0.62, 0.26, 0.04, 2), 0, -0.31, 0), P.health), tint(mv(slab(0.62, 0.14, 0.26, 0.04, 2), 0, -0.07, 0), P.health)]),
    shield: merge([tint(sg, '#e8f0ff'), tint(inner, P.shield)]),
    speed: tint(ex([[0.1, 0.44], [-0.28, -0.06], [-0.03, -0.06], [-0.12, -0.44], [0.28, 0.1], [0.04, 0.1]]), P.speed),
    power: tint(merge([digit(0.32, 0.1, -0.2, 0.28), digit(0.1, 0.3, -0.08, 0.14), digit(0.32, 0.1, -0.2, 0), digit(0.1, 0.3, -0.32, -0.14), digit(0.34, 0.1, -0.19, -0.28), digit(0.1, 0.46, 0.22, -0.1, 0.65), digit(0.1, 0.46, 0.22, -0.1, -0.65)]), '#ff7a5a'),
    fuel: merge([tint(mv(slab(0.5, 0.6, 0.3, 0.08), -0.02, -0.38, 0), P.fuel), tint(bx(0.22, 0.1, 0.12, -0.1, 0.28, 0), '#3a3658'), tint(tube(0.06, 0.06, 0.14, 0.18, 0.28, 0), '#3a3658'), tint(bx(0.3, 0.09, 0.33, -0.02, -0.08, 0, 0.02), '#fff0d0')]),
  };
}

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: FOV, near: 5, far: 420, exposure: 1.05 });
    const scene = s.scene;
    this.key = s.keyLight('#ffffff', 2.4, [-14, 26, 24], 27, [0, 11, 0]);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#444466', 1); scene.add(this.hemi);
    scene.fog = new THREE.Fog('#000000', 50, 200);
    this.arenas = new Map();

    const g = pilotGeo(), guns = gunGeo();
    const paintMat = () => new THREE.MeshStandardMaterial({ roughness: 0.24, metalness: 0.08 }), trimMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.15 }), litMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.suit = new Crowd(scene, g.suit, paintMat(), 8, { shadow: true, colors: true });
    this.trim = new Crowd(scene, g.trim, trimMat(), 8, { shadow: true });
    this.lights = new Crowd(scene, g.glow, litMat(), 8);
    this.legs = new Crowd(scene, g.leg, paintMat(), 16, { shadow: true, colors: true });
    this.boots = new Crowd(scene, g.boot, trimMat(), 16, { shadow: true });
    this.arms = new Crowd(scene, mv(tube(0.085, 0.085, 1, 0, 0, 0, 'x', 10), 0.5, 0, 0), paintMat(), 16, { colors: true });
    this.guns = {}; for (const k in guns) this.guns[k] = [new Crowd(scene, guns[k].body, trimMat(), 8, { shadow: true }), new Crowd(scene, guns[k].glow, litMat(), 8)];
    this.parts = [this.suit, this.trim, this.lights, this.legs, this.boots, this.arms, ...Object.values(this.guns).flat()];

    const pg = pickupGeo(guns); this.pick = {};
    for (const k in pg) { this.pick[k] = new Crowd(scene, pg[k], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1, emissive: '#ffffff', emissiveIntensity: 0.3 }), 4); this.parts.push(this.pick[k]); }
    const add = (geo, mat, n) => { const c = new Crowd(scene, geo, mat, n, { colors: true }); this.parts.push(c); return c; };
    const rim = new THREE.ShaderMaterial({   // glass bubble: clear in the middle, bright at the edge
      vertexShader: 'varying vec3 vN; varying vec3 vC; void main(){ vC=instanceColor; vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.); vN=normalize(mat3(modelViewMatrix)*mat3(instanceMatrix)*normal); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vC; void main(){ float f=pow(1.-abs(vN.z),2.2); float h=pow(max(0.,dot(vN,normalize(vec3(-.5,.7,.55)))),24.); gl_FragColor=vec4(vC*(.45+f)+vec3(h+f*.25), min(1., .2+f*.8+h)); }',
      transparent: true, depthWrite: false });
    this.bubbles = add(new THREE.SphereGeometry(1, 28, 20), rim, 14);
    this.bubbles.mesh.renderOrder = 12;
    this.bolts = add(mv(new THREE.CapsuleGeometry(0.5, 1, 4, 8).rotateZ(Math.PI / 2).scale(0.5, 1, 1), -0.5, 0, 0), new THREE.MeshBasicMaterial({ toneMapped: false }), 160);
    this.shards = add(slab(1, 1, 1, 0.2, 1), new THREE.MeshStandardMaterial({ roughness: 0.3 }), 60);
    this.nades = new Crowd(scene, pg.nades, trimMat(), 24, { shadow: true }); this.parts.push(this.nades);
    this.bars = add(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true, toneMapped: false, fog: false }), 60);
    this.bars.mesh.renderOrder = 31;
    const blob = contactShadow(1); blob.geometry.rotateX(-Math.PI / 2); this.blobs = new Crowd(scene, blob.geometry, blob.material, 8); this.parts.push(this.blobs);
    // Dial rings: pickup time left, respawn progress.
    this.dials = Array.from({ length: 12 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 48, 1, Math.PI / 2, -Math.PI * 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })); m.visible = false; m.renderOrder = 13; scene.add(m); return m; });

    this.fx = new Fx(scene, 1000);
    this.tags = new Tags(s, { px: 27 });
    this.look = new Map();
    this.debris = [];
    this.shake = 0; this.panX = 0; this.t = 0;
    this.m = new THREE.Matrix4(); this.body = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.q2 = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.w = new THREE.Vector3(); this.s = new THREE.Vector3();
  }

  // ---- Arenas ----------------------------------------------------------------------------

  /** Build an arena ahead of time, so switching to it doesn't stall the countdown. */
  prepare(map) {
    if (this.arenas.has(map.id)) return this.arenas.get(map.id);
    const a = buildArena(map), scene = this.stage.scene, env = scene.environment, k = scene.environmentIntensity;
    this.stage.environment(a.light.env);
    a.env = scene.environment; scene.environment = env; scene.environmentIntensity = k;
    a.group.visible = false; scene.add(a.group);
    this.arenas.set(map.id, a);
    return a;
  }

  #sync(map) {
    if (this.mapId === map.id) return;
    this.mapId = map.id;
    const a = this.prepare(map), scene = this.stage.scene, L = a.light;
    for (const o of this.arenas.values()) o.group.visible = o === a;
    this.arena = a;
    scene.environment = a.env; scene.environmentIntensity = L.env.intensity ?? 1;
    this.key.color.set(L.key[0]); this.key.intensity = L.key[1]; this.key.position.set(...L.key[2]);
    this.hemi.color.set(L.hemi[0]); this.hemi.groundColor.set(L.hemi[1]); this.hemi.intensity = L.hemi[2];
    scene.fog.color.set(L.fog[0]); scene.fog.near = L.fog[1] + DIST * 0.4; scene.fog.far = L.fog[2] + DIST * 0.4;
    this.fx.clear(); this.debris.length = 0;
  }

  // ---- Effects, fed by game events -----------------------------------------------------------

  effect(e, players) {
    const x = X(e.x), y = Y(e.y), fx = this.fx, z = 0.4;
    switch (e.type) {
      case 'spark': fx.burst(x, y, z, e.color, 5, { speed: 5, size: 0.3, life: 0.25 }); break;
      case 'hit': {
        const c = players.get(e.slot)?.color || '#ffffff';
        fx.burst(x, y, z, c, e.big ? 18 : 6, { speed: 8, size: 0.34, life: 0.35 }); fx.puff(x, y, z + 0.3, 0, 0, 0, '#ffffff', e.big ? 2.4 : 1.2, 0.1);
        const L = this.look.get(e.slot); if (L) L.flash = 1;
        break;
      }
      case 'kill':
        fx.burst(x, y, z, e.color, 44, { speed: 14, size: 0.5, life: 0.9 }); fx.burst(x, y, z, '#ffffff', 14, { speed: 7, size: 0.7, life: 0.3 });
        fx.puff(x, y, z, 0, 0, 0, '#ffffff', 7, 0.16);
        fx.ring(x, y, z, e.color, 3.8, 0.5, 'camera'); fx.ring(x, y, z, '#ffffff', 2, 0.3, 'camera');
        for (let i = 0; i < 9; i++) { const a = Math.random() * 6.283, s = 6 + Math.random() * 9; this.debris.push({ x, y, z: Math.random() - 0.5, vx: Math.cos(a) * s, vy: Math.sin(a) * s + 7, vz: Math.random() * 6, r: Math.random() * 6, w: Math.random() * 16 - 8, s: 0.18 + Math.random() * 0.26, c: i % 3 ? e.color : '#f4f2ff', t: 1.2 }); }
        pop(e.x, e.y - 60, 'K.O.', e.color, 'ko');
        this.shake = Math.max(this.shake, 0.35);
        break;
      case 'explosion':
        fx.puff(x, y, 1, 0, 0, 0, '#fff2c0', 13, 0.18); fx.burst(x, y, z, '#ffb547', 46, { speed: 16, size: 0.75, life: 0.7 }); fx.burst(x, y, z, '#ff4f2a', 24, { speed: 9, size: 1.3, life: 0.55, gravity: -2 });
        for (let i = 0; i < 9; i++) fx.puff(x, y, z, Math.random() * 6 - 3, Math.random() * 5, 0, '#6a4a5a', 2.6, 1.1, -1);
        fx.ring(x, y, z, '#ffd23f', e.radius * U, 0.38, 'camera'); this.shake = Math.max(this.shake, 0.55);
        break;
      case 'spawn': { const c = players.get(e.slot)?.color || '#ffffff'; fx.ring(x, y, z, c, 2, 0.45, 'camera'); for (let i = 0; i < 16; i++) fx.puff(x + Math.random() * 1.2 - 0.6, y - 0.8, z, 0, 6 + Math.random() * 6, 0, c, 0.5, 0.5); break; }
      case 'pickup-expired': fx.burst(x, y, z, PICKUP_COLOR[e.kind], 10, { speed: 4, size: 0.3, life: 0.4 }); break;
      case 'pickup': fx.burst(x, y, z, PICKUP_COLOR[e.kind], 20, { speed: 7, size: 0.4, life: 0.5 }); fx.ring(x, y, z, PICKUP_COLOR[e.kind], 1.8, 0.35, 'camera'); pop(e.x, e.y - 50, e.label, PICKUP_COLOR[e.kind], 'got'); break;
      case 'shot': {
        const big = e.weapon !== 'blaster', L = this.look.get(e.slot); if (L) L.kick = big ? 1 : 0.4;
        fx.puff(x + Math.cos(e.angle) * 0.4, y - Math.sin(e.angle) * 0.4, z + 0.4, 0, 0, 0, e.weapon === 'sniper' ? '#7af4ff' : '#ffe0a0', big ? 2.6 : 1.3, 0.09);
        if (e.weapon === 'sniper') this.shake = Math.max(this.shake, 0.14);
      }
    }
  }

  // ---- Frame -------------------------------------------------------------------------------

  draw(game, dt) {
    this.t += dt;
    this.#sync(game.map);
    const { fx, stage, arena, m } = this, low = stage.low;
    for (const [mesh, i] of arena.movers) { const b = game.map.blocks[i]; mesh.position.set(X(b.x + b.w / 2), Y(b.y), 0); }
    arena.air(this.t, dt, fx, low);
    this.dial = 0;
    for (const d of this.dials) d.visible = false;

    let sum = 0, n = 0;
    for (const p of game.players.values()) {
      if (p.alive) { this.#pilot(p, game, dt); sum += p.x; n++; }
      else if (p.ghost && p.respawnIn > 0) this.#ghost(p);
    }
    this.#pickups(game);
    for (const b of game.bullets) {
      const a = -Math.atan2(b.vy, b.vx), rail = b.kind === 'sniper', len = rail ? 4.4 : 1.1, x = X(b.x), y = Y(b.y);
      this.q.setFromAxisAngle(AXIS_Z, a);
      this.bolts.put(m.compose(this.v.set(x, y, 0.35), this.q, this.s.set(len, rail ? 0.16 : 0.13, 0.13)), '#ffffff');
      fx.glow(x - Math.cos(a) * len * 0.3, y - Math.sin(a) * len * 0.3, 0.35, b.power ? '#ff4a3a' : rail ? '#5af0ff' : b.color, rail ? 2 : 1.15, 0.95);
      if (rail) for (let i = 0; i < 3; i++) fx.puff(x - Math.cos(a) * i, y - Math.sin(a) * i, 0.35, 0, 0, 0, '#5af0ff', 0.5, 0.35);
    }
    for (const g of game.grenades) {
      const hot = Math.floor(g.fuse * (g.fuse < 0.6 ? 20 : 6)) % 2 === 0;
      this.q.setFromAxisAngle(AXIS_Z, -g.x * 0.03);
      this.nades.put(m.compose(this.v.set(X(g.x), Y(g.y), 0.2), this.q, this.s.setScalar(0.8)));
      if (hot) fx.glow(X(g.x), Y(g.y), 0.5, '#ff4f3a', 1.8, 0.9);
    }
    this.debris = this.debris.filter((d) => {
      d.t -= dt; d.vy -= 30 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.r += d.w * dt;
      this.e.set(d.r, d.r * 0.7, d.r); this.shards.put(m.compose(this.v.set(d.x, d.y, d.z), this.q.setFromEuler(this.e), this.s.set(d.s * 1.4, d.s, d.s * 0.7)), d.c);
      return d.t > 0;
    });

    // The camera drifts with the crowd. The fight plane stays pinned to the screen and the scenery slides behind it.
    const want = n ? (X(sum / n)) * 0.22 : 0;
    this.panX += (want - this.panX) * (1 - Math.exp(-dt * 1.6));
    this.shake *= Math.exp(-dt * 8);
    const jx = Math.sin(this.t * 71) * this.shake * 0.5, jy = Math.cos(this.t * 57) * this.shake * 0.5;
    const cam = stage.camera, cx = this.panX + Math.sin(this.t * 0.2) * 0.8, cy = EYE;
    cam.position.set(cx, cy, DIST); cam.rotation.set(0, 0, 0); cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] = -(cx + jx) / HALF_W; cam.projectionMatrix.elements[9] = (MID - cy + jy) / HALF_H;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    for (const c of this.parts) c.flush();
    this.tags.flush();
    fx.update(dt, stage);
    stage.render();
  }

  #dial(x, y, z, r, color, k, alpha = 1) {
    const d = this.dials[this.dial++];
    if (!d) return;
    d.visible = true; d.position.set(x, y, z); d.scale.setScalar(r); d.material.color.copy(colorOf(color)); d.material.opacity = alpha;
    d.geometry.setDrawRange(0, Math.max(0, Math.round(48 * k)) * 6);
  }

  #bar(x, y, w, h, color, k) {
    if (k <= 0) return;
    this.bars.put(this.m.makeScale(w * k, h, 1).setPosition(x - w / 2, y, 0.8), color);
  }

  #pilot(p, game, dt) {
    const { fx, m, body, v, q, e, s } = this;
    let L = this.look.get(p.slot);
    if (!L) this.look.set(p.slot, L = { aim: p.aim, lean: 0, yaw: 0, run: 0, fly: 0, flash: 0, kick: 0 });
    const ease = (k) => 1 - Math.exp(-dt * k);
    // Smooth the aim, so motion reads fluidly even though phones send input 30 times a second.
    L.aim += Math.atan2(Math.sin(p.aim - L.aim), Math.cos(p.aim - L.aim)) * ease(25);
    const f = Math.cos(L.aim) >= 0 ? 1 : -1;
    L.yaw += ((f > 0 ? -0.62 : Math.PI + 0.62) - L.yaw) * ease(16);
    L.lean += (Math.max(-1.3, Math.min(1.3, p.vx / 430)) * (p.onGround ? 0.12 : 0.3) - L.lean) * ease(10);
    L.fly += ((p.onGround ? 0 : 1) - L.fly) * ease(12);
    L.run += Math.abs(p.vx) * dt * 0.028;
    L.flash = Math.max(0, L.flash - dt * 7); L.kick = Math.max(0, L.kick - dt * 8);
    const cx = X(p.x + p.w / 2), foot = Y(p.y + p.h), moving = Math.min(1, Math.abs(p.vx) / 200) * (1 - L.fly);
    const bob = Math.abs(Math.sin(L.run)) * 0.09 * moving + Math.sin(this.t * 3 + p.slot) * 0.012;
    const ghosted = !p.connected && Math.sin(this.t * 9) > 0;   // phone dropped: flickers until they return
    const color = L.flash > 0.3 ? '#ffffff' : p.color, tilt = -L.lean;

    e.set(0, L.yaw, 0); q.setFromEuler(e); this.q2.setFromAxisAngle(AXIS_Z, tilt); q.premultiply(this.q2);
    body.compose(v.set(cx, foot + bob * SIZE + 0.02, 0), q, s.setScalar(SIZE));
    if (!ghosted) {
      this.suit.put(body, color); this.trim.put(body); this.lights.put(body);
      for (const side of [-1, 1]) {
        const swing = Math.sin(L.run + (side > 0 ? Math.PI : 0)) * 0.85 * moving + L.fly * (-0.45 - side * 0.18 + Math.sin(this.t * 9 + side) * 0.06);
        e.set(0, 0, swing); m.compose(v.set(0, 0.34, side * 0.15), this.q2.setFromEuler(e), s.setScalar(1)); m.premultiply(body);
        this.legs.put(m, color); this.boots.put(m);
      }
    }
    // Gun and arms, always in the fight plane so they show exactly where the shot goes.
    const id = p.weapons[p.current], ax = Math.cos(L.aim), ay = -Math.sin(L.aim), hx = cx + 0.05 * f, hy = Y(p.y + p.h * 0.42) + bob, out = 0.34 - L.kick * 0.22;
    this.q2.setFromAxisAngle(AXIS_Z, Math.atan2(ay, ax)); if (f < 0) this.q2.multiply(FLIP);
    m.compose(v.set(hx + ax * out, hy + ay * out, 0.52), this.q2, s.setScalar(1.25));
    if (!ghosted) {
      for (const c of this.guns[id]) c.put(m);
      for (const [sx, sz, gx] of [[0, 0.44, 0.1], [0.02, -0.2, 0.42]]) {   // shoulder to glove
        const from = this.w.set(cx + sx * f, foot + 1.02 + bob, sz), to = v.set(gx * 1.12, -0.07 * f, 0).applyQuaternion(this.q2.setFromAxisAngle(AXIS_Z, Math.atan2(ay, ax))).add(TMP.set(hx + ax * out, hy + ay * out, 0.5)).sub(from), len = to.length();
        this.q2.setFromUnitVectors(AXIS_X, to.normalize()); this.arms.put(this.m.compose(from, this.q2, s.set(len, 1.1, 1.1)), color);
      }
    }
    // Jet flames.
    const jx = cx + Math.cos(L.yaw) * -0.52, jy = foot + 0.42 + bob;
    if (p.jetting > 0) {
      for (let i = 0; i < (this.stage.low ? 1 : 2); i++) fx.puff(jx + (Math.random() - 0.5) * 0.3, jy, -0.1 + Math.random() * 0.4, Math.random() * 1.6 - 0.8 + p.vx * U * 0.3, -9 - Math.random() * 6, 0, i ? '#ffb547' : p.buffs.fuel > 0 ? '#5affc8' : '#ff7a2a', 0.75 + Math.random() * 0.4, 0.26);
      fx.glow(jx, jy - 0.15, 0.2, '#fff0c0', 1 + Math.random() * 0.3, 1); fx.glow(jx, jy - 0.7, 0, '#ff8a2a', 2.2, 0.55);
    }
    fx.glow(cx, foot + 0.8, -1, p.buffs.power > 0 ? '#ff4a3a' : p.color, p.buffs.power > 0 ? 5.4 : 3.6, p.buffs.power > 0 ? 0.75 : 0.36);
    if (p.buffs.speed > 0 && Math.abs(p.vx) > 50) fx.puff(cx, foot + 0.3 + Math.random() * 1.2, -0.3, 0, 0, 0, '#fff27a', 0.7, 0.3);

    // Bubbles: spawn protection (white) and the shield power-up (blue).
    if (p.shield > 0) this.bubbles.put(m.makeScale(1.5, 1.5, 1.5).setPosition(cx, foot + 0.98, 0), '#ffffff');
    else if (p.armor > 0 && !(p.buffs.shield < 2.5 && Math.floor(game.time * 10) % 2)) this.bubbles.put(m.makeScale(1.5, 1.5, 1.5).setPosition(cx, foot + 0.98, 0), '#5a94ff');
    // Shadow on whatever is underneath.
    let top = -99; const fx0 = p.x + p.w / 2, fy = p.y + p.h - 2;
    for (const b of game.map.blocks) if (fx0 > b.x && fx0 < b.x + b.w && b.y >= fy) top = Math.max(top, Y(b.y));
    if (top > -99) { const k = 1 / (1 + (foot - top) * 0.35); if (k > 0.25) this.blobs.put(m.makeScale(1.9 * k, 1, 1.5 * k).setPosition(cx, top + 0.04, 0.1)); }

    // Name, health, gun time and fuel.
    const hy2 = foot + 2.4;
    this.tags.at(p.slot, p.name, p.color, cx, hy2 + 0.24, 0.8, p.connected ? 1 : 0.45);
    this.#bar(cx, hy2, 1.66, 0.25, '#0d0b1c', 1); this.#bar(cx, hy2, 1.54, 0.14, p.hp > 60 ? '#4dff8a' : p.hp > 30 ? '#ffd23f' : '#ff4a5e', Math.max(0, p.hp) / 100);
    if (p.weapons.length > 1) this.#bar(cx, hy2 - 0.17, 1.54, 0.08, PICKUP_COLOR[p.weapons[1]], Math.max(0, p.gunTime) / GUN_TIME);
    if (p.fuel < 0.99) this.#bar(cx, hy2 - (p.weapons.length > 1 ? 0.28 : 0.17), 1.54, 0.08, '#ffa53a', p.fuel);
  }

  /** Where a player went down: a ring that fills until they are back. */
  #ghost(p) {
    const x = X(p.deathX), y = Y(p.deathY);
    this.#dial(x, y, 0.5, 0.8, '#ffffff', 1, 0.16);
    this.#dial(x, y, 0.52, 0.8, p.color, 1 - p.respawnIn / 3);
    this.fx.glow(x, y, 0.4, p.color, 2, 0.35);
    this.tags.at(`g${p.slot}`, `${p.name}  ${Math.ceil(p.respawnIn)}`, p.color, x, y + 1.05, 0.8, 0.9);
  }

  #pickups(game) {
    const { fx, m, q, e } = this;
    for (const k of game.pickups) {
      const c = PICKUP_COLOR[k.kind], age = game.time - k.born, left = PICKUP_LIFETIME - age, x = X(k.x), y = Y(k.y) + Math.sin(age * 3) * 0.13;
      const s = Math.min(1, age * 4, left * 3), dim = left < 4 && Math.floor(age * (left < 1.5 ? 12 : 6)) % 2 === 0;
      e.set(0.12, Math.sin(age * 1.8) * 0.7, 0);
      this.pick[k.kind].put(m.compose(this.v.set(x, y, 0.2), q.setFromEuler(e), this.s.setScalar(s * 1.12 * (dim ? 0.86 : 1))));
      this.bubbles.put(m.makeScale(s * 0.84, s * 0.84, s * 0.84).setPosition(x, y, 0.2), c);
      fx.glow(x, y, -0.6, c, 3.6, dim ? 0.25 : 0.6);
      this.#dial(x, y, 0.3, 1.02 * s, '#ffffff', 1, 0.14); this.#dial(x, y, 0.32, 1.02 * s, c, Math.max(0, left / PICKUP_LIFETIME));
    }
  }
}
const AXIS_X = new THREE.Vector3(1, 0, 0), AXIS_Z = new THREE.Vector3(0, 0, 1), TMP = new THREE.Vector3();
const FLIP = new THREE.Quaternion().setFromAxisAngle(AXIS_X, Math.PI);
