// The cricket ground. The stadium is two very detailed pictures drawn ahead of time
// (tools/scenery/cricket): one from behind the batter, one from high up. The world cuts between
// them like a TV broadcast, and zooms into the high one to follow the ball. Players, ball
// and stumps are drawn live on top. This file only shows what tv.js tells it; it decides nothing.

import { THREE, Stage3D, Fx, Crowd, tint, merge } from '../kit/gfx.js';
import { VIEWS, SUN } from './view.js';
import { People, POSE, FLATTEN, shadowMaterial, batting, bowling, throwing, blend, shotPose, SWING, BOWL_STRIDE } from './people.js';
import { PITCH, RELEASE, CONTACT_Z, FIELD, fieldersOf, pathAt, RUN_START, RUN_TIME } from './engine.js';

const SKINS = ['#e6b48a', '#c08a5e', '#9a643f', '#d9a273', '#7c4a2a', '#b27a50'];
const HAIR = ['#1a1210', '#2a1a12', '#120d10', '#3a2416'];
export const RUNUP = 1.75;        // seconds from the start of the run to the ball leaving the hand
const CUT = 0.3;                  // seconds after the hit until the high camera takes over
const BALL_R = 0.062;
const MEN_FROM_ABOVE = 1.8;       // drawn larger in the high view, so they read well on a small TV
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v), lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);
const toward = (dx, dz) => Math.atan2(dx, dz);

/** Kit colors: the player's color for the shirt, navy trousers. */
const kits = new Map();
function kit(color) {
  if (!kits.has(color)) {
    const c = new THREE.Color(color), h = c.getHSL({});
    kits.set(color, { shirt: `#${c.clone().setHSL(h.h, Math.min(1, h.s), clamp(h.l, 0.36, 0.55)).getHexString()}`, pants: '#222b52' });
  }
  return kits.get(color);
}

export class World {
  constructor() {
    const s = this.stage = new Stage3D({ fov: VIEWS.pitch.fov, near: 0.5, far: 260, exposure: 1.05, backdrop: `/games/cricket/${VIEWS.pitch.picture}` });
    // Both pictures stay loaded, side by side with the canvas, so a cut is instant.
    this.ground = document.createElement('div');
    this.ground.id = 'ground';
    const first = document.getElementById('backdrop'), second = new Image();
    second.src = `/games/cricket/${VIEWS.field.picture}`; second.alt = '';
    document.body.prepend(this.ground);
    this.ground.append(first, second);
    this.pictures = { pitch: first, field: second };
    this.ready = Promise.all([s.ready, second.decode().catch(() => {})]);

    const scene = s.scene;
    s.environment({ top: '#93a8ea', side: '#e8a48e', floor: '#3d6a2c', intensity: 0.85, lamps: [['#ffe9c4', 22, ...SUN, 0.3], ['#ffffff', 7, 0.9, 0.55, -0.4, 0.3], ['#ffffff', 6, -0.8, 0.5, -0.9, 0.3]] });
    s.keyLight('#ffe6c0', 2.9, SUN);
    scene.add(new THREE.HemisphereLight('#cdd8ff', '#5a7a3a', 0.45));

    this.people = new People(scene, 16);
    const shade = shadowMaterial();
    const ballGeo = merge([tint(new THREE.SphereGeometry(BALL_R, 20, 14), '#ffffff'), tint(new THREE.TorusGeometry(BALL_R, 0.006, 6, 24), '#d8402a')]);
    this.ballMesh = new THREE.Mesh(ballGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: '#ffffff', emissiveIntensity: 0.18 }));
    this.ballCast = new THREE.Mesh(ballGeo, shade); this.ballCast.renderOrder = -5; this.ballCast.matrixAutoUpdate = false; this.ballCast.frustumCulled = false;
    scene.add(this.ballMesh, this.ballCast);
    const stump = new THREE.CylinderGeometry(0.021, 0.021, 0.7, 14); stump.translate(0, 0.35, 0);
    const parts = [tint(stump, '#fff4dc'), ...[[0.64, '#ff5a2a'], [0.12, '#ff5a2a']].map(([y, c]) => tint(new THREE.CylinderGeometry(0.0225, 0.0225, 0.06, 14).translate(0, y, 0), c))];
    const bail = new THREE.CylinderGeometry(0.012, 0.012, 0.115, 8); bail.rotateZ(Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });
    this.stumps = new Crowd(scene, merge(parts), mat, 6); this.bails = new Crowd(scene, tint(bail, '#ff5a2a'), mat, 4);
    this.stumpCasts = new Crowd(scene, merge(parts), shade, 6); this.stumpCasts.mesh.renderOrder = -5;
    const spot = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.2, 40), new THREE.MeshBasicMaterial({ color: '#ffe14a', transparent: true, depthWrite: false }));
    spot.rotation.x = -Math.PI / 2; spot.renderOrder = -4; spot.visible = false;
    this.spot = spot; scene.add(spot);
    this.fx = new Fx(scene, 900);

    this.t = 0;
    this.sides = { bat: '#ff7a3d', bowl: '#39f0ff' };
    this.setting = 'normal';
    this.view = ''; this.zoom = 1; this.at = { x: 0.5, y: 0.5 };
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.v1 = new THREE.Vector3(1, 1, 1); this.e = new THREE.Euler();
    this.newBall();
    this.#look('pitch', 1, 0.5, 0.5);
  }

  // ---- What tv.js tells it -------------------------------------------------------------

  setSides(bat, bowl) { this.sides = { bat, bowl }; }
  setField(name) { this.setting = name; }
  /** Everyone back to their marks. */
  newBall() { Object.assign(this, { mode: 'wait', t0: this.t, d: null, swing: null, hit: null, play: null, broken: null, runs: 0, ran: 0, lateThrow: 0, mood: null, trail: [] }); this.spot.visible = false; }
  runup() { this.mode = 'runup'; this.t0 = this.t; this.leave = null; }
  /** The ball leaves the hand `wait` seconds from now. */
  release(d, wait) { this.d = d; this.leave = this.t + wait; }
  /** Seconds since the ball left the hand. */
  get ballTime() { return this.leave === null || this.leave === undefined ? -1 : this.clock ?? 0; }
  /** The batter swings; the bat gets to the ball `wait` seconds from now. */
  swingBat(swing, wait) { this.swing = { kind: shotPose(swing.angle, swing.loft, swing.block), at: this.t + wait }; }
  /** The bat met the ball: show how it is fielded (see engine.js field()). */
  startPlay(play, d, power) {
    this.play = play; this.hit = this.t; this.mode = 'play'; this.spot.visible = false;
    const c = d.contact;
    this.fx.burst(c.x, c.y, CONTACT_Z, '#fff2c0', 10 + power * 26, { speed: 2 + power * 5, size: 0.1 + power * 0.08, life: 0.4, gravity: 5 });
    if (power > 0.8) this.fx.ring(c.x, c.y, CONTACT_Z, '#ffe9a0', 0.45, 0.25, 'camera');
  }
  setRuns(n) { this.runs = n; }
  breakStumps(end) { this.broken = { end, t: this.t }; const z = end === 'bat' ? 0 : -PITCH; this.fx.burst(0, 0.6, z, '#ff7a3d', 40, { speed: 5, size: 0.14, life: 0.7 }); }
  /** 'six' | 'four' | 'out' | 'wide' | null: how everyone reacts. */
  setMood(mood) { this.mood = mood; this.moodT = this.t; }
  get playTime() { return this.hit === null ? 0 : this.t - this.hit; }

  // ---- Camera -----------------------------------------------------------------------------

  /** Show part of a picture: `zoom` times, around the point (x, y) of it, 0 to 1. */
  #look(view, zoom, x, y) {
    const cam = this.stage.camera, v = VIEWS[view];
    if (view !== this.view) {
      this.view = view;
      for (const k in this.pictures) this.pictures[k].style.opacity = k === view ? 1 : 0;
      cam.fov = v.fov; cam.position.set(...v.from); cam.lookAt(...v.to); cam.updateMatrixWorld();
    }
    const w = 1 / zoom, ox = clamp(x - w / 2, 0, 1 - w), oy = clamp(y - w / 2, 0, 1 - w);
    cam.setViewOffset(1920, 1080, ox * 1920, oy * 1080, w * 1920, w * 1080);
    this.pictures[view].style.transform = `translate(${(-ox * zoom * 100).toFixed(3)}%, ${(-oy * zoom * 100).toFixed(3)}%) scale(${zoom.toFixed(5)})`;
  }
  /** Where a spot on the ground is in the whole high picture, 0 to 1. */
  #spotOf(x, z) {
    const cam = this.stage.camera; cam.clearViewOffset();
    const p = this.p.set(x, 0, z).project(cam);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
  }

  #camera(dt) {
    const pt = this.playTime;
    if (this.mode === 'play' && pt > CUT) {
      const b = this.ballAt || RELEASE, start = this.view !== 'field';
      if (start) this.#look('field', 1, 0.5, 0.5);
      // Keep both the ball and the middle in the picture; the farther the ball, the wider the shot.
      const far = Math.hypot(b.x, b.z + 8), s = this.#spotOf(clamp(b.x * 0.62, -30, 30), -8 + clamp((b.z + 8) * 0.55, -26, 16));
      const zoom = clamp(2.45 - far * 0.024, 1.45, 2.3), k = start ? 1 : 1 - Math.exp(-dt * 2.4);
      this.zoom = lerp(this.zoom, zoom, k); this.at.x = lerp(this.at.x, s.x, k); this.at.y = lerp(this.at.y, s.y + 0.04, k);
      this.#look('field', this.zoom, this.at.x, this.at.y);
      return;
    }
    if (this.view !== 'pitch') this.zoom = 1;
    // A slow push in while the bowler runs, held for the ball.
    const to = this.mode === 'runup' ? 1.13 : 1;
    this.zoom = lerp(this.zoom, to, 1 - Math.exp(-dt * (to > 1 ? 1.1 : 3)));
    this.#look('pitch', this.zoom, 0.5, 0.56);
  }

  // ---- People --------------------------------------------------------------------------------

  #person(i, x, z, yaw, pose, side, o = {}) {
    const k = kit(this.sides[side]), scale = this.view === 'field' ? MEN_FROM_ABOVE : 1;
    this.people.draw({ x, z, yaw, scale, shirt: k.shirt, sleeves: null, pants: k.pants, skin: SKINS[i % SKINS.length], hair: HAIR[i % HAIR.length], wear: 'cap', hatColor: k.shirt, ...o }, pose);
  }

  #batters() {
    const t = this.t, pt = this.playTime, k = kit(this.sides.bat), gear = { wear: 'helmet', hatColor: k.shirt, pads: true, gloves: '#ffffff', bat: true };
    const running = this.mode === 'play' && pt > RUN_START && this.runs > 0, u = this.ran;
    const done = running && u >= this.runs, a = -1.15, b = -PITCH + 1.15;
    const lane = (from, to, x, i, idle) => {
      const leg = Math.min(this.runs - 1, Math.floor(u)), f = clamp(u - leg, 0, 1), up = leg % 2 === 0, p0 = up ? from : to, p1 = up ? to : from, z = lerp(p0, p1, ease(f) * 0.35 + f * 0.65);
      if (!running) { idle(); return; }
      const run = done ? POSE.stand(t) : POSE.run(t * 13 + i, 0.3);
      this.#person(i, lerp(up ? idle.x : x, x, Math.min(1, u * 5)), z, toward(0, p1 - p0), { ...run, rh: done ? run.rh : [-0.24, 0.95, 0.32], batDir: done ? [0, -0.98, 0.15] : [0, -0.35, 0.95], batFace: [0, 1, 0.3] }, 'bat', gear);
    };
    const striker = () => {
      const s = this.swing, up = this.mode === 'runup' && this.leave !== null ? clamp((this.t - this.leave + 0.25) / 0.35, 0, 1) : 0;
      let pose = batting(s ? t - s.at : null, s?.kind, up, t);
      if (this.mood === 'out') pose = blend(pose, { ...POSE.sad(), batDir: [0.1, -0.95, 0.2], look: 0 }, clamp((t - this.moodT - 0.5) * 2, 0, 1));
      this.#person(0, -0.52, -1.35, Math.PI / 2, pose, 'bat', gear);
    };
    striker.x = -0.9;
    lane(a, b, -1.35, 0, striker);
    const partner = () => this.#person(4, -1.7, -PITCH + (this.mode === 'runup' && this.leave !== null ? 2.4 : 1.0), 0.1, { ...POSE.stand(t), rh: [-0.24, 0.8, 0.2], lean: 0.12, batDir: [-0.12, -0.96, 0.2], batFace: [0, 0, 1] }, 'bat', gear);
    partner.x = -1.7;
    lane(b, a, 1.5, 4, partner);
  }

  #bowler() {
    const t = this.t, since = t - this.t0, start = -32, X = 0.62;
    if (this.mode === 'play' || (this.mode === 'after' && !this.d)) return; // he is one of the fielders then
    if (this.mode === 'wait') { this.#person(1, X, start, 0, POSE.hips(t), 'bowl'); return; }
    const end = this.leave ?? Infinity, b = t - end;
    const go = Math.min(1, since / (RUNUP - 0.1)), z = lerp(start, RELEASE.z - 0.45, go * 0.8 + go * go * 0.2);
    if (b > -BOWL_STRIDE) {
      const pose = bowling(b), cheer = this.mood === 'out' && t - this.moodT > 0.25;
      this.#person(1, X - Math.min(0.1, Math.max(0, b)) , RELEASE.z - 0.45 + clamp(b, 0, 0.6) * 2.2 + Math.min(0, b) * 5, 0, cheer ? POSE.cheer(t) : pose, 'bowl');
    } else this.#person(1, X, z, 0, POSE.run(since * 13.5), 'bowl');
  }

  #fielders() {
    const t = this.t, pt = this.playTime, play = this.mode === 'play' ? this.play : null, men = fieldersOf(this.setting);
    const cheer = this.mood === 'out' && t - this.moodT > 0.3, high = this.view === 'field';
    // Nobody chasing alone: the next nearest man runs too.
    let second = -1;
    const goal = play ? play.at || pathAt(play.path, (play.rope?.t ?? 1) - 0.05) : null;
    if (play) { let best = 1e9; men.forEach(([x, z], i) => { const d = Math.hypot(goal.x - x, goal.z - z); if (i !== play.by && d < best) { best = d; second = i; } }); }
    men.forEach(([hx, hz], i) => {
      if (i === 10 && !play) return;                                   // the bowler, shown bowling
      if (!high && (hz > 5 || (i === 9))) return;                       // behind the camera
      let x = hx, z = hz, yaw = toward(-hx, -2 - hz), pose = null;
      const ball = this.ballAt || { x: 0, y: 1, z: -2 };
      if (play && i === play.by) {
        const from = 0.28, need = Math.hypot(goal.x - hx, goal.z - hz), reach = play.dive ? 1.15 : 0.35, dist = Math.max(0, need - reach), go = clamp((pt - from) / Math.max(0.15, play.t - from), 0, 1);
        const dx = goal.x - hx, dz = goal.z - hz, l = need || 1, k = (dist * go) / l;
        x = hx + dx * k; z = hz + dz * k; yaw = need > 0.4 ? toward(dx, dz) : yaw;
        const left = play.t - pt, held = pt - play.t;
        if (left > 0.28) pose = dist > 0.6 ? POSE.run(t * 14 + i, 0.4) : POSE.ready(t);
        else if (play.dive && held < 0.55) { pose = blend(POSE.run(t * 14, 0.5), POSE.dive(), clamp((0.28 - left) / 0.22, 0, 1)); }
        else if (left > 0 || held < 0.12) { if (dist < 0.6) yaw = toward(-hx, -hz); pose = POSE.catch(goal.y); }
        else if (play.caught) pose = cheer ? POSE.cheer(t) : POSE.catch(1.2);
        else if (pt < play.pick) pose = play.dropped ? blend(POSE.catch(1), POSE.sad(), 0.7) : POSE.catch(0.1);
        else { yaw = toward(play.throwTo.x - x, play.throwTo.z - z); pose = throwing(pt - play.pick); }
      } else if (play && i === second && !this.mood && need2(goal, hx, hz) > 2) {
        const dx = goal.x - hx, dz = goal.z - hz, l = Math.hypot(dx, dz), stop = play.t ?? play.rope?.t ?? 2, d = Math.min(l - 2.2, Math.max(0, Math.min(pt, stop) - 0.35) * 5.6);
        x += (dx / l) * d; z += (dz / l) * d; yaw = toward(dx, dz); pose = pt > 0.35 && pt < stop && d < l - 2.3 ? POSE.run(t * 13 + i) : POSE.stand(t + i);
      } else if (play && !play.caught && !play.runs && (i === 9 || i === 10)) {
        // Keeper and bowler run up to the stumps for the throw.
        const to = i === 9 ? [0.1, 0.75] : [0.1, -PITCH - 0.6], k = clamp((pt - 0.3) / 1.2, 0, 1);
        x = lerp(hx, to[0], k); z = lerp(hz, to[1], k); yaw = k < 1 ? toward(to[0] - hx, to[1] - hz) : toward(ball.x - x, ball.z - z); pose = k < 1 ? POSE.run(t * 13 + i) : POSE.catch(0.8);
      }
      if (!pose) { pose = cheer ? POSE.cheer(t + i * 0.7) : this.mode === 'runup' ? POSE.ready(t + i) : play ? POSE.stand(t + i) : POSE.hips(t + i * 2); if (play && !cheer) yaw = toward(ball.x - x, ball.z - z); }
      this.#person(i + 2, x, z, yaw, pose, 'bowl', i === 9 ? { pads: true, gloves: '#ffd23f' } : {});
    });
    // The umpire behind the far stumps.
    const s = this.mood && t - this.moodT > 0.35 && POSE[this.mood] ? POSE[this.mood](t) : POSE.stand(t);
    this.people.draw({ x: -0.35, z: -PITCH - 2.2, yaw: 0, scale: high ? MEN_FROM_ABOVE : 1, shirt: '#2a3152', pants: '#15182a', skin: SKINS[1], wear: 'hat', hatColor: '#f7f4ea' }, s);
  }

  // ---- Ball and stumps ---------------------------------------------------------------------------

  #ball(dt) {
    let b = null;
    const pt = this.playTime, play = this.play;
    if (this.mode === 'runup' && this.d && this.t >= this.leave) b = this.d.at(this.clock);
    else if (this.mode === 'play') {
      const p = play;
      if (p.t === undefined || pt < p.t) b = pathAt(p.path, pt);
      else if (p.caught) b = null;
      else if (pt < p.pick + 0.38) { const drop = p.dropped ? Math.max(0.05, p.at.y - (pt - p.t) ** 2 * 5) : 0.12; b = { x: p.at.x, y: drop, z: p.at.z }; if (!p.dropped && pt > p.pick) b = null; }
      else {
        const out = this.lateThrow || 0, k = clamp((pt - p.pick - 0.38) / Math.max(0.2, p.back + out - p.pick - 0.38), 0, 1), far = Math.hypot(p.at.x - p.throwTo.x, p.at.z - p.throwTo.z);
        b = k < 1 || this.broken ? { x: lerp(p.at.x, p.throwTo.x, k), y: lerp(1.7, p.throwTo.y, k) + Math.sin(k * Math.PI) * far * 0.075, z: lerp(p.at.z, p.throwTo.z, k) } : null;
      }
    }
    if (b) this.ballAt = b;
    const grow = this.view === 'field' ? 3.4 : 1.25;
    this.ballMesh.visible = this.ballCast.visible = !!b && !(this.mode === 'runup' && b.z > 7.5);
    if (!this.ballMesh.visible) { this.trail.length = 0; return; }
    this.ballMesh.position.set(b.x, b.y + BALL_R * grow, b.z); this.ballMesh.scale.setScalar(grow); this.ballMesh.rotation.x += dt * 18; this.ballMesh.updateMatrix();
    this.ballCast.matrix.multiplyMatrices(FLATTEN, this.ballMesh.matrix); this.ballCast.matrixWorldNeedsUpdate = true;
    // A soft streak, so the eye can follow it on any TV.
    this.trail.push({ x: b.x, y: b.y + BALL_R * grow, z: b.z, t: this.t });
    while (this.trail.length && this.t - this.trail[0].t > 0.2) this.trail.shift();
    const size = this.view === 'field' ? 1.5 : 0.3;
    for (let i = 0; i < this.trail.length - 1; i++) {
      const p = this.trail[i], n = this.trail[i + 1], k = 1 - (this.t - p.t) / 0.2;
      for (let j = 0; j < 3; j++) this.fx.glow(lerp(p.x, n.x, j / 3), lerp(p.y, n.y, j / 3), lerp(p.z, n.z, j / 3), this.hot ? '#ffb040' : '#fff6da', size * (0.35 + k * 0.5), 0.2 * k);
    }
  }

  #wickets() {
    const m = this.m;
    ['bat', 'bowl'].forEach((end) => {
      const z = end === 'bat' ? 0 : -PITCH, b = this.broken?.end === end ? this.t - this.broken.t : -1, big = this.view === 'field' ? 1.3 : 1;
      for (let i = -1; i <= 1; i++) {
        const k = b < 0 ? 0 : Math.min(1, b / 0.5), fall = (end === 'bat' ? 1 : -1) * (i === 0 ? 1.5 : 0.35 + i * 0.12) * ease(k), away = i === 0 ? k * 0.9 : 0;
        m.compose(this.p.set(i * 0.105 * big, i === 0 && b >= 0 ? Math.max(0.03, Math.sin(k * 3.1) * 0.35) : 0, z + away * (end === 'bat' ? 1 : -1)), this.q.setFromEuler(this.e.set(fall, 0, b < 0 ? 0 : -i * 0.22 * k)), this.v1.setScalar(big));
        this.stumps.put(m); this.stumpCasts.put(this.m2(m));
        if (b >= 0 && b < 1.6) this.fx.glow(i * 0.12, 0.45, z, '#ff3a1a', 0.7, 0.5 * (Math.sin(b * 22) > 0 ? 1 : 0.35));
      }
      for (const i of [-1, 1]) {
        const s = Math.max(0, b), y = Math.max(0.02, 0.712 * big + s * 3.1 - s * s * 4.9);
        m.compose(this.p.set((i * 0.055 + i * s * 0.8) * big, y, z + s * 0.9), this.q.setFromEuler(this.e.set(s * 9, s * 5, i * Math.min(s, 1) * 8)), this.v1.setScalar(big));
        this.bails.put(m);
      }
    });
    this.stumps.flush(); this.bails.flush(); this.stumpCasts.flush();
  }
  m2(m) { return (this.tmp ||= new THREE.Matrix4()).multiplyMatrices(FLATTEN, m); }

  // ---- Every frame -----------------------------------------------------------------------------------

  draw(dt) {
    this.t += dt;
    // The ball has its own clock: once it is past the bat it slows for a blink, so a swing that is
    // still on its way from the phone can count (tv.js sets `slow`).
    if (this.mode === 'runup' && this.d && this.t >= this.leave) this.clock = this.clock === undefined || this.clock === null ? this.t - this.leave : this.clock + dt * (this.slow || 1); else if (this.mode !== 'play') this.clock = null;
    this.#camera(dt);
    // How many runs the pair have finished so far.
    if (this.mode === 'play' && this.playTime > RUN_START) this.ran = Math.min(this.runs, this.ran + dt / RUN_TIME);
    this.#batters(); this.#bowler(); this.#fielders();
    this.people.flush();
    this.#ball(dt); this.#wickets();
    if (this.mode === 'runup' && this.d && this.t >= this.leave && this.clock < this.d.bounce.t + 0.12) {
      this.spot.visible = true; this.spot.position.set(this.d.bounce.x, 0.03, this.d.bounce.z); this.spot.scale.setScalar(1 + Math.max(0, 0.5 - this.clock) * 1.6);
      if (this.clock >= this.d.bounce.t && !this.dusted) { this.dusted = true; this.fx.burst(this.d.bounce.x, 0.05, this.d.bounce.z, '#d8b27a', 14, { speed: 1.6, size: 0.12, life: 0.4, gravity: 3, up: 0.9 }); }
    } else { this.spot.visible = false; if (this.mode !== 'runup') this.dusted = false; }
    // Camera flashes in the stands, and fireworks for a six.
    if (Math.random() < dt * (this.mode === 'wait' ? 1.5 : 7)) {
      const a = Math.random() < 0.5 ? 25 + Math.random() * 40 : 115 + Math.random() * 40, r = 46 + Math.random() * 7, c = Math.cos((a * Math.PI) / 180), s = Math.sin((a * Math.PI) / 180);
      this.flash = { x: FIELD.x + c * r, y: 2.4 + (r - 43.6) * 0.54, z: FIELD.z - s * r, t: this.t };
    }
    if (this.flash && this.t - this.flash.t < 0.09) this.fx.glow(this.flash.x, this.flash.y, this.flash.z, '#ffffff', 3.4, 0.9);
    if ((this.mood === 'six' || this.mood === 'win') && Math.random() < dt * 5) {
      const c = ['#ffd23f', '#ff5fa8', '#59e0ff', '#8dff6a', '#ff8a3d'][Math.floor(Math.random() * 5)], high = this.view === 'field';
      this.fx.burst((Math.random() - 0.5) * (high ? 60 : 34), high ? 16 + Math.random() * 8 : 13 + Math.random() * 6, high ? -56 : -60, c, 46, { speed: high ? 14 : 10, size: high ? 1.1 : 0.8, life: 1.3, gravity: 5, up: 0, drag: 1.6 });
    }
    this.fx.update(dt, this.stage);
    this.stage.render();
  }
}
const need2 = (g, x, z) => Math.hypot(g.x - x, g.z - z);
