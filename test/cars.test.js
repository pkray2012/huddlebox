// Rules tests for the two car games. Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { HighwaySim, RULES } from '../public/games/highway/sim.js';
import { DragCar, Bot, DRAG } from '../public/games/drag/engine.js';

/** A bot that changes lane when traffic is close ahead and uses nitro when it falls back. */
function highwayBot(sim, c) {
  const danger = (l) => sim.traffic.some((t) => t.lane === l && t.x + t.len > c.x - 60 && t.x < c.x + 450);
  if (danger(c.lane)) {
    const opts = [c.lane - 1, c.lane + 1].filter((l) => l >= 0 && l < RULES.lanes && !danger(l));
    if (opts.length) sim.steer(c.slot, opts[0] - c.lane);
  }
  sim.setNitro(c.slot, c.x < 600 && c.nitro > 0.1);
}

test('highway rush: every traffic row leaves a lane open', () => {
  const sim = new HighwaySim(() => {}, 42);
  sim.time = 200; // hardest level
  for (let i = 0; i < 500; i++) {
    sim.traffic = [];
    sim.spawnRow();
    const blocked = new Set(sim.traffic.map((t) => t.lane));
    assert.ok(blocked.size <= RULES.lanes - 2);
    assert.ok(!blocked.has(sim.safeLane));
  }
});

test('highway rush: a driver who never steers crashes and goes out; a dodging one outlasts them', () => {
  const events = [];
  const sim = new HighwaySim((e) => events.push(e), 7);
  sim.addCar(0, 'idle', '#fff');
  sim.addCar(1, 'bot', '#fff');
  sim.reset();
  sim.racing = true;
  for (let t = 0; t < 120 * 120 && !sim.cars.get(0).out; t++) { highwayBot(sim, sim.cars.get(1)); sim.update(1 / 120); }
  const idle = sim.cars.get(0), bot = sim.cars.get(1);
  assert.ok(idle.out, 'idle car went out');
  assert.ok(idle.crashes > 0);
  assert.equal(idle.place, 2);
  assert.ok(!bot.out, 'dodging car still driving');
  assert.ok(events.some((e) => e.type === 'out' && e.slot === 0));
});

test('highway rush: lane changes stay on the road', () => {
  const sim = new HighwaySim(() => {}, 1);
  sim.addCar(0, 'a', '#fff');
  sim.reset();
  for (let i = 0; i < 10; i++) sim.steer(0, -1);
  assert.equal(sim.cars.get(0).lane, 0);
  for (let i = 0; i < 10; i++) sim.steer(0, 1);
  assert.equal(sim.cars.get(0).lane, RULES.lanes - 1);
});

function dragRun(shiftAt, react = 0.2) {
  const c = new DragCar();
  c.launch(react);
  for (let i = 0; i < 120 * 30 && !c.done; i++) {
    c.update(1 / 120);
    if (c.moving && c.shifting === 0 && c.rpm >= shiftAt) c.shift();
  }
  return c;
}

test('drag duel: shifting in the green zone beats shifting early', () => {
  const good = dragRun(DRAG.perfect[0] + 300), early = dragRun(5500);
  assert.ok(good.done && early.done);
  assert.ok(good.perfects >= 3);
  assert.ok(good.time < early.time - 0.5, `${good.time} vs ${early.time}`);
  assert.ok(good.time > 8 && good.time < 13);
});

test('drag duel: jumping the start costs time', () => {
  const c = new DragCar();
  assert.equal(c.launch(-0.1), 'foul');
  assert.ok(c.foul);
  c.update(0.5);
  assert.equal(c.d, 0);
  assert.equal(c.launch(0.2), null); // only one launch
});

test('drag duel: the solo rival finishes', () => {
  const b = new Bot(0.7);
  for (let i = 0; i < 120 * 30 && !b.car.done; i++) b.update(1 / 120);
  assert.ok(b.car.done);
});
