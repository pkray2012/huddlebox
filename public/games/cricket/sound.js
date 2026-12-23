// The sound of a cricket ground, made in code: a murmuring crowd that swells and roars,
// the crack of the bat, the clatter of stumps.

let ctx = null, crowd = null, roar = null, hiss = null;

function start() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  hiss = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = hiss.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const bed = (freq, q, gain, wobble) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
    s.buffer = hiss; s.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain;
    l.frequency.value = wobble; lg.gain.value = freq * 0.12; l.connect(lg).connect(f.frequency); l.start();
    s.connect(f).connect(g).connect(ctx.destination); s.start(0, Math.random() * 2);
    return g;
  };
  crowd = bed(480, 0.6, 0.02, 0.23);
  roar = bed(900, 0.5, 0, 0.9);
}
addEventListener('keydown', start);
addEventListener('pointerdown', start);

const live = () => { if (!ctx) start(); return ctx?.state === 'running'; };
/** The crowd rises to `level` (0 to 1) and settles again after `hold` seconds. */
export function cheer(level, hold = 1.2) {
  if (!live()) return;
  const t = ctx.currentTime;
  for (const [g, base, k] of [[roar, 0, 0.17], [crowd, 0.02, 0.09]]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(base + level * k, t, 0.12); g.gain.setTargetAtTime(base, t + hold, 0.7); }
}
function hit(freq, q, dur, vol, delay = 0, type = 'bandpass') {
  if (!live()) return;
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = hiss; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(ctx.destination); s.start(t, Math.random() * 2, dur + 0.02);
}
function thump(freq, dur, vol, delay = 0) {
  if (!live()) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.45, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
}
export const crack = (power) => { hit(1700 + power * 900, 1.6, 0.09, 0.5 + power * 0.5); thump(420 + power * 160, 0.09, 0.3 + power * 0.25); };
export const bounce = () => { hit(320, 1, 0.07, 0.3); thump(150, 0.07, 0.16); };
export const stumps = () => { for (let i = 0; i < 5; i++) { hit(2100 + Math.random() * 1200, 5, 0.09, 0.7, i * 0.045); thump(700 + Math.random() * 500, 0.06, 0.13, i * 0.05); } };
export const whoosh = () => hit(900, 0.8, 0.16, 0.12);
export const glove = () => { hit(600, 1.2, 0.06, 0.4); thump(190, 0.08, 0.25); };
export const firework = () => { for (let i = 0; i < 3; i++) { thump(90, 0.35, 0.3, i * 0.45 + 0.2); hit(2600, 0.7, 0.5, 0.09, i * 0.45 + 0.25); } };
