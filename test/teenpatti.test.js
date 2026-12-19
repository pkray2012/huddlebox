// Teen Patti rules tests. Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, compare, describe, arrange, sanitize, limits, Table, newDeck } from '../public/games/teenpatti/rules.js';

const S = { s: 0, h: 1, d: 2, c: 3 };
const R = { A: 14, K: 13, Q: 12, J: 11, T: 10 };
/** 'As Kh 2c' -> cards */
const h = (str) => str.split(' ').map((t) => ({ r: R[t[0]] || Number(t[0]), s: S[t[1]] }));

test('hand categories', () => {
  assert.equal(evaluate(h('7s 7h 7d')).cat, 5);
  assert.equal(evaluate(h('Qh Jh Th')).cat, 4);
  assert.equal(evaluate(h('Qh Js Th')).cat, 3);
  assert.equal(evaluate(h('2h 9h Kh')).cat, 2);
  assert.equal(evaluate(h('9s 9h 4d')).cat, 1);
  assert.equal(evaluate(h('As 9h 4d')).cat, 0);
  assert.equal(evaluate(h('As 2h 3d')).cat, 3);
  assert.equal(evaluate(h('Ks As 2d')).cat, 0, 'K-A-2 is not a sequence');
});

test('ranking order and ties', () => {
  const order = ['As Ah Ad', '2s 2h 2d', 'As Ks Qs', 'As 2s 3s', 'Ks Qs Js', '4h 3h 2h', 'Ad Ks Qs', 'Ad 2s 3s', '4d 3s 2s',
    'Ah Jh 9h', 'Kh Qh 9h', '5c 3c 2c', 'As Ad Kc', 'As Ad 2c', 'Ks Kd Ac', '2s 2d Ac', 'Ad Ks Js', '5d 3s 2s'];
  for (let i = 0; i + 1 < order.length; i++) {
    assert.ok(compare(h(order[i]), h(order[i + 1])) > 0, `${order[i]} should beat ${order[i + 1]}`);
  }
  assert.equal(compare(h('As Kd 9c'), h('Ah Ks 9d')), 0, 'suits never break ties');
  assert.ok(compare(h('As Kd 9c'), h('Ah Ks 8d')) > 0, 'third card decides');
});

test('names and display order', () => {
  assert.equal(describe(h('Ks Kd Kc')), 'Trail of Kings');
  assert.equal(describe(h('6s 6d 6c')), 'Trail of Sixes');
  assert.equal(describe(h('Ts Qs Js')), 'Pure sequence Q-J-10');
  assert.equal(describe(h('3s Ad 2c')), 'Sequence A-2-3');
  assert.equal(describe(h('4s Qd 4c')), 'Pair of Fours');
  assert.equal(describe(h('2h 9h Kh')), 'Color, King high');
  assert.equal(describe(h('2h 9s Kh')), 'High card King');
  assert.deepEqual(arrange(h('4s Qd 4c')).map((c) => c.r), [4, 4, 12]);
  assert.deepEqual(arrange(h('3s Ad 2c')).map((c) => c.r), [14, 2, 3]);
});

test('settings are sanitized', () => {
  const s = sanitize({ startChips: 1000, boot: 5000, chaalX: 7, rebuy: false });
  assert.equal(s.boot, 50);
  assert.equal(s.chaalX, 128);
  assert.equal(s.rebuy, false);
  const l = limits({ ...s, chaalX: 0, potX: 64 });
  assert.equal(l.chaalLimit, Infinity);
  assert.equal(l.potLimit, 3200);
});

/** A table with fixed cards: deal, then overwrite hands. */
function table(n, settings = {}, hands = []) {
  const t = new Table({ startChips: 10000, boot: 100, chaalX: 16, potX: 0, maxBlinds: 0, ...settings }, () => 0.5);
  for (let i = 0; i < n; i++) t.join(i, `P${i}`, '#fff');
  t.deal();
  hands.forEach((c, i) => { if (c) t.seats[i].cards = h(c); });
  return t;
}

test('boot, blind and seen bets, raise doubles the stake', () => {
  const t = table(3);
  assert.equal(t.pot, 300);
  assert.equal(t.dealer, 0);
  assert.equal(t.current.slot, 1);
  assert.deepEqual(t.options(1), { chaal: 100, raise: 200, show: null, sideshow: null, blind: true });
  assert.equal(t.act(2, 'chaal'), 'Not your turn');
  assert.equal(t.act(1, 'raise'), '');
  assert.equal(t.stake, 200);
  t.act(2, 'see');
  assert.equal(t.options(2).chaal, 400, 'seen pays 2x stake');
  assert.equal(t.act(2, 'chaal'), '');
  assert.equal(t.stake, 200);
  assert.equal(t.pot, 300 + 200 + 400);
  assert.equal(t.seats[2].chips, 10000 - 100 - 400);
});

test('chaal limit stops raises', () => {
  const t = table(2, { chaalX: 16 }); // max stake 800
  t.act(1, 'raise'); t.act(0, 'raise'); t.act(1, 'raise'); // 200, 400, 800
  assert.equal(t.stake, 800);
  assert.equal(t.options(0).raise, null);
  assert.equal(t.options(0).chaal, 800);
});

test('fold to the last player wins the pot', () => {
  const t = table(3);
  t.act(1, 'chaal');
  t.act(2, 'pack');
  assert.equal(t.phase, 'bet');
  t.act(0, 'pack');
  assert.equal(t.phase, 'done');
  assert.deepEqual(t.result.winners, [1]);
  assert.equal(t.seats[1].chips, 10000 - 200 + 400);
});

test('show with two left, tie loses for the asker', () => {
  let t = table(2, {}, ['As Ad Ac', 'Ks Kd Kc']);
  assert.equal(t.options(1).show, 100);
  t.act(1, 'show');
  assert.deepEqual(t.result.winners, [0]);
  assert.equal(t.result.hands[1].name, 'Trail of Kings');

  t = table(2, {}, ['As Kd 9c', 'Ah Ks 9d']);
  t.act(1, 'show');
  assert.deepEqual(t.result.winners, [0], 'tie goes against whoever asked');
});

test('side show: accept packs the lower hand, deny passes', () => {
  let t = table(3, {}, ['2s 7d 9c', 'As Ad 4c', 'Ks Qd 9c']);
  t.act(1, 'see'); t.act(1, 'chaal');           // P1 seen
  t.act(2, 'see');
  assert.deepEqual(t.options(2).sideshow, { cost: 200, slot: 1 });
  t.act(2, 'sideshow');
  assert.equal(t.phase, 'sideshow');
  assert.equal(t.act(0, 'accept'), 'No side show to answer');
  t.act(1, 'accept');
  assert.equal(t.seats[2].packed, true);
  assert.equal(t.phase, 'bet');
  assert.equal(t.current.slot, 0);

  t = table(3);
  t.act(1, 'see'); t.act(1, 'chaal'); t.act(2, 'see'); t.act(2, 'sideshow');
  t.act(1, 'deny');
  assert.equal(t.active.length, 3);
  assert.equal(t.current.slot, 0);

  t = table(3);
  t.act(1, 'chaal'); t.act(2, 'see');
  assert.equal(t.options(2).sideshow, null, 'previous player must be seen');
});

test('side show needs three players; timeout declines', () => {
  const t = table(3);
  t.act(1, 'see'); t.act(1, 'chaal'); t.act(2, 'see'); t.act(2, 'sideshow');
  t.timeout();
  assert.equal(t.phase, 'bet');
  assert.equal(t.active.length, 3);
  t.act(0, 'pack');
  assert.equal(t.options(1).sideshow, null);
  assert.notEqual(t.options(1).show, null);
});

test('pot limit forces a showdown and splits ties', () => {
  let t = table(3, { potX: 64 }, ['2s 3d 5c', 'As Ad 4c', 'Ks Kd 4h']); // limit 6400
  while (t.phase === 'bet') t.act(t.current.slot, t.options(t.current.slot).raise ? 'raise' : 'chaal');
  assert.equal(t.result.reason, 'potlimit');
  assert.deepEqual(t.result.winners, [1]);
  assert.equal(Object.keys(t.result.hands).length, 3);

  t = table(2, { potX: 64 }, ['As Kd 9c', 'Ah Ks 9d']);
  while (t.phase === 'bet') t.act(t.current.slot, 'chaal');
  assert.deepEqual(t.result.winners.sort(), [0, 1]);
  assert.equal(t.seats[0].chips + t.seats[1].chips, 20000);
});

test('blind limit makes you look', () => {
  const t = table(2, { maxBlinds: 2 });
  t.act(1, 'chaal'); t.act(0, 'chaal'); t.act(1, 'chaal'); t.act(0, 'chaal');
  assert.equal(t.seats[1].seen, true);
  assert.equal(t.options(1).chaal, 200);
});

test('timeout packs, leaving packs, dealer rotates, chips are conserved', () => {
  const t = table(4);
  t.timeout();
  assert.equal(t.seats[1].packed, true);
  t.leave(2); // it was P2's turn
  assert.equal(t.seats[2].packed, true);
  assert.equal(t.current.slot, 3);
  t.act(3, 'pack');
  assert.equal(t.phase, 'done');
  t.join(2, 'P2', '#fff');
  t.deal();
  assert.equal(t.dealer, 1);
  const total = () => t.seats.reduce((n, p) => n + p.chips, 0) + t.pot;
  assert.equal(total(), 40000);
});

test('busted players sit out and can rebuy', () => {
  const t = new Table({ startChips: 1000, boot: 50, chaalX: 16, potX: 0 }, Math.random);
  t.join(0, 'A', '#fff'); t.join(1, 'B', '#fff');
  t.seats[0].chips = 30;
  assert.equal(t.canDeal(), false);
  assert.equal(t.rebuy(0), true);
  assert.equal(t.seats[0].chips, 1030);
  assert.equal(t.seats[0].buyins, 2);
  assert.equal(t.deal(), true);
});

test('short stack can only show or pack', () => {
  const t = table(2);
  t.seats[1].chips = 50;
  const o = t.options(1);
  assert.equal(o.chaal, null);
  assert.equal(o.show, 50);
});

test('random hands keep chips conserved', () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const t = new Table({ startChips: 5000, boot: 50, chaalX: 64, potX: 512, maxBlinds: 3, rebuy: false }, rand);
  for (let i = 0; i < 5; i++) t.join(i, `P${i}`, '#fff');
  const acts = ['see', 'pack', 'chaal', 'chaal', 'chaal', 'raise', 'show', 'sideshow', 'accept', 'deny'];
  for (let n = 0; n < 300 && t.canDeal(); n++) {
    t.deal();
    for (let k = 0; k < 200 && t.phase !== 'done'; k++) {
      const p = t.phase === 'sideshow' ? t.seats[t.pending.to] : t.current;
      const a = acts[Math.floor(rand() * acts.length)];
      if (t.act(p.slot, a) && rand() < 0.3) t.timeout();
    }
    assert.equal(t.phase, 'done');
    assert.equal(t.seats.reduce((s, p) => s + p.chips, 0), 25000);
  }
  assert.equal(newDeck().length, 52);
});
