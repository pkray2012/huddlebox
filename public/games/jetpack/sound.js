// Tiny synthesized sound effects, so the game ships with no audio files.
// Browsers only allow sound after a click or key press on the TV page.

let ac = null;
let lastShot = 0;

export function unlockAudio() {
  if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
  if (ac.state === 'suspended') ac.resume();
}

function tone({ freq = 440, to = freq, dur = 0.1, type = 'square', vol = 0.08 }) {
  if (!ac || ac.state !== 'running') return;
  const t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination);
  o.start(t); o.stop(t + dur);
}

function noise(dur = 0.4, vol = 0.25) {
  if (!ac || ac.state !== 'running') return;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 900;
  src.buffer = buf; g.gain.value = vol;
  src.connect(f).connect(g).connect(ac.destination);
  src.start();
}

export function playEvent(e) {
  switch (e.type) {
    case 'shot': {
      // Cap the blaster's sound rate so 4 players firing doesn't get harsh.
      const now = performance.now();
      if (e.weapon === 'blaster' && now - lastShot < 50) return;
      lastShot = now;
      if (e.weapon === 'sniper') tone({ freq: 1800, to: 120, dur: 0.35, type: 'sawtooth', vol: 0.09 });
      else if (e.weapon === 'shotgun') noise(0.18, 0.3);
      else tone({ freq: 880, to: 300, dur: 0.07, vol: 0.035 });
      break;
    }
    case 'hit': tone({ freq: 220, to: 110, dur: 0.06, type: 'triangle', vol: 0.12 }); break;
    case 'kill': tone({ freq: 600, to: 60, dur: 0.4, type: 'sawtooth', vol: 0.1 }); break;
    case 'explosion': noise(0.6, 0.45); break;
    case 'pickup': tone({ freq: 500, to: 1200, dur: 0.15, type: 'sine', vol: 0.12 }); break;
    case 'spawn': tone({ freq: 300, to: 700, dur: 0.2, type: 'sine', vol: 0.06 }); break;
    case 'countdown': tone({ freq: e.go ? 880 : 440, dur: e.go ? 0.4 : 0.15, type: 'square', vol: 0.08 }); break;
  }
}
