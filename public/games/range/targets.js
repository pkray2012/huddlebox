// Holo Range targets: what spawns, how it moves and what it's worth.
// Pure logic, no drawing.

export const ROUND_SECONDS = 75;
export const CLIP = 6;
export const RELOAD_TIME = 0.9;

/** Target types. r = hit radius, life = seconds on screen. */
export const TYPES = {
  disc:  { points: 50,   r: 46, life: 2.6, color: '#39f0ff', label: 'Holo disc' },
  drone: { points: 100,  r: 38, life: 6,   color: '#7dff6a', label: 'Drone' },
  jet:   { points: 200,  r: 34, life: 3,   color: '#ffd23f', label: 'Jet' },
  orb:   { points: 500,  r: 26, life: 2.2, color: '#ff4fd8', label: 'Gold orb' },
  decoy: { points: -150, r: 44, life: 3,   color: '#ff4f6a', label: 'Decoy' },
};

let nextId = 1;

/** A new target. `k` (0..1) is how far into the round we are: later = faster and busier. */
export function spawn(type, k, rand = Math.random) {
  const t = TYPES[type];
  const base = { id: nextId++, type, age: 0, life: t.life * (1 - k * 0.3), r: t.r, hit: false, seed: rand() * 10 };
  switch (type) {
    case 'disc':
    case 'decoy':
      return { ...base, x: 200 + rand() * 1520, y: 220 + rand() * 600 };
    case 'drone': {
      const left = rand() < 0.5;
      return { ...base, x: left ? -60 : 1980, y: 200 + rand() * 500, vx: (left ? 1 : -1) * (180 + k * 200), vy: 0, amp: 40 + rand() * 60 };
    }
    case 'jet': {
      const left = rand() < 0.5;
      return { ...base, x: left ? -80 : 2000, y: 140 + rand() * 300, vx: (left ? 1 : -1) * (700 + k * 400), vy: (rand() - 0.5) * 120, amp: 0 };
    }
    case 'orb':
      return { ...base, x: 300 + rand() * 1320, y: 200 + rand() * 500, vx: (rand() - 0.5) * 500, vy: (rand() - 0.5) * 400, amp: 0 };
  }
}

/** Move a target; returns false once it should disappear. */
export function step(t, dt) {
  t.age += dt;
  if (t.vx !== undefined) {
    t.x += t.vx * dt;
    t.y += t.vy * dt + Math.cos(t.age * 3 + t.seed) * t.amp * dt * 3;
    if (t.type === 'orb') { if (t.x < 100 || t.x > 1820) t.vx *= -1; if (t.y < 150 || t.y > 850) t.vy *= -1; }
  }
  const gone = t.x < -150 || t.x > 2070;
  return !t.hit && t.age < t.life && !gone;
}

/** What to spawn this second, rising with time. */
export function schedule(k, rand = Math.random) {
  const list = [];
  const busy = 1 + k * 2;
  if (rand() < 0.55 * busy) list.push('disc');
  if (rand() < 0.4 * busy) list.push('drone');
  if (rand() < 0.12 + k * 0.25) list.push('jet');
  if (rand() < 0.06 + k * 0.06) list.push('orb');
  if (rand() < 0.15 + k * 0.25) list.push('decoy');
  return list;
}
