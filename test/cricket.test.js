// Rules tests for Sixer Smash. Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { bowl, shot, field, madeIt, runTime, overs, Match, Bot, BALLS, FIELDS, CONTACT_Z, FIELD, RULES } from '../public/games/cricket/engine.js';

function seeded(seed) { let s = seed; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const flat = () => 0.5;
const match = () => new Match([{ slot: 0, name: 'A', color: '#fff' }, { slot: 1, name: 'B', color: '#000' }], 0);

test('cricket: a well-timed ball lands where it was aimed and bounces at a sane height', () => {
  for (const kind of Object.keys(BALLS)) for (const z of [-11, -6, -2]) {
    const d = bowl({ kind, x: 0.1, z, q: 1 }, flat), land = d.at(d.bounce.t);
    assert.ok(Math.abs(land.x - 0.1) < 0.02 && Math.abs(land.z - z) < 0.1 && land.y < 0.02, `${kind} ${z}`);
    assert.ok(Math.abs(d.contact.z - CONTACT_Z) < 0.01);
    assert.ok(d.contact.y >= 0 && d.contact.y < 1.6);
    assert.ok(d.contactT > 0.6 && d.contactT < 1.4, 'enough time to react');
  }
});

test('cricket: swing moves the ball the right way, and a slower ball takes longer', () => {
  const at = (kind) => bowl({ kind, x: 0, z: -5, q: 1 }, flat);
  assert.ok(at('in').contact.x < at('fast').contact.x - 0.1);
  assert.ok(at('out').contact.x > at('fast').contact.x + 0.1);
  assert.ok(at('slow').contactT > at('fast').contactT + 0.2);
});

test('cricket: missing a straight ball is bowled; a perfect loft clears the rope; a perfect ground shot stays down', () => {
  const d = bowl({ kind: 'fast', x: 0.05, z: -5, q: 1 }, flat);
  assert.equal(shot(d, null, flat).bowled, true);
  assert.equal(shot(d, { angle: 0, loft: true, dt: 0.3 }, flat).hit, false);
  const six = shot(d, { angle: 0, loft: true, dt: 0 }, flat), four = shot(d, { angle: 0, loft: false, dt: 0 }, flat);
  assert.equal(field(six, d.contact, 'attack', flat).runs, 6);
  assert.ok(four.elev < 8);
  assert.notEqual(field(four, d.contact, 'normal', flat).caught, true);
});

test('cricket: every ball ends in exactly one way, with fielders who could get there', () => {
  const rnd = seeded(5), seen = new Set();
  for (let i = 0; i < 4000; i++) {
    const d = bowl(Bot.delivery(rnd), rnd), s = shot(d, Bot.swing(d, {}, rnd), rnd);
    if (!s.hit) { seen.add(s.bowled ? 'bowled' : s.wide ? 'wide' : 'miss'); continue; }
    const p = field(s, d.contact, Object.keys(FIELDS)[i % 3], rnd);
    if (p.caught) { seen.add('caught'); assert.ok(p.air); } else if (p.rope) { seen.add(p.runs); assert.ok(p.runs === 4 || p.runs === 6); } else {
      seen.add('fielded');
      assert.ok(p.back > p.t && p.safe >= 0 && p.safe <= 3);
      assert.ok(Math.hypot(p.at.x - FIELD.x, p.at.z - FIELD.z) <= FIELD.r + 1.5);
      if (p.safe) assert.ok(madeIt(p, runTime(p.safe)), 'a safe run is always safe');
    }
  }
  for (const k of ['bowled', 'wide', 'miss', 'caught', 'fielded', 4, 6]) assert.ok(seen.has(k), `saw ${k}`);
});

test('cricket: good timing beats bad timing', () => {
  const rnd = seeded(9), avg = (off) => {
    let runs = 0;
    for (let i = 0; i < 1500; i++) { const d = bowl(Bot.delivery(rnd), rnd), s = shot(d, { ...Bot.swing(d, {}, rnd), angle: d.contact.x * 100, loft: false, dt: off * (rnd() < 0.5 ? 1 : -1) }, rnd); if (s.hit) { const p = field(s, d.contact, 'normal', rnd); runs += p.caught ? 0 : p.rope ? p.runs : p.safe; } }
    return runs / 1500;
  };
  assert.ok(avg(0.01) > avg(0.09) + 0.3);
});

test('cricket: innings end after 12 legal balls or 3 wickets, and the chase stops at the target', () => {
  const m = match();
  for (let i = 0; i < RULES.balls - 1; i++) assert.equal(m.score({ runs: 1 }), 'ball');
  assert.equal(m.score({ wide: true }), 'ball');           // extras don't use up a ball
  assert.equal(m.score({ runs: 4, boundary: 4 }), 'innings');
  assert.equal(m.target, 17);
  assert.equal(m.bat.name, 'B');
  assert.equal(m.score({ runs: 6, boundary: 6 }), 'ball');
  assert.equal(m.score({ runs: 6, boundary: 6 }), 'ball');
  assert.equal(m.score({ runs: 6, boundary: 6 }), 'match');
  assert.equal(m.winner, 1);
  assert.equal(m.margin(), 'with 9 balls left');

  const n = match();
  n.score({ out: 'Bowled' }); n.score({ out: 'Caught' });
  assert.equal(n.score({ out: 'Bowled' }), 'innings');
  n.score({ out: 'Bowled' }); n.score({ out: 'Bowled' });
  assert.equal(n.score({ out: 'Bowled' }), 'match');
  assert.equal(n.winner, null);
});

test('cricket: a no-ball gives a run and a free hit, on which only a run-out counts', () => {
  const m = match();
  m.score({ runs: 0, out: 'Bowled', noBall: true });
  assert.deepEqual([m.bat.runs, m.bat.wickets, m.bat.balls, m.freeHit], [1, 0, 0, true]);
  m.score({ wide: true });
  assert.equal(m.freeHit, true);                           // a wide keeps the free hit
  m.score({ out: 'Caught' });
  assert.deepEqual([m.bat.wickets, m.freeHit], [0, false]);
  m.freeHit = true;
  m.score({ runs: 1, out: 'Run out' });
  assert.deepEqual([m.bat.runs, m.bat.wickets], [3, 1]);
  assert.equal(overs(m.bat.balls), '0.2');
});

test('cricket: two computers can finish many matches', () => {
  const rnd = seeded(3);
  for (let g = 0; g < 60; g++) {
    const m = match();
    let state = 'ball', n = 0;
    while (state !== 'match') {
      assert.ok(n++ < 80);
      const d = bowl(Bot.delivery(rnd), rnd), s = shot(d, Bot.swing(d, { need: m.need, balls: m.ballsLeft }, rnd), rnd);
      const p = s.hit ? field(s, d.contact, 'normal', rnd) : null;
      state = m.score(!s.hit ? { out: s.bowled ? 'Bowled' : null, wide: s.wide } : p.caught ? { out: 'Caught' } : p.rope ? { runs: p.runs, boundary: p.runs } : { runs: p.safe });
    }
    assert.ok(m.sides.every((x) => x.balls <= RULES.balls && x.wickets <= RULES.wickets));
  }
});
