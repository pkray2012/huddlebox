// Teen Patti rules: the deck, hand ranking and the betting table.
// Pure logic with no DOM, so the TV page and the Node tests share it.
// Chips are virtual: there is no real money and nothing to buy.
//
// Rules used (the common Indian home-game rules):
// - Everyone pays the boot into the pot and gets 3 cards. The stake starts at the boot.
// - A blind player bets 1x the stake (chaal) or 2x (raise). A seen player bets 2x or 4x.
//   Raising doubles the stake. The stake can't pass half the chaal limit.
// - Blind players may look at their cards at any time. After the blind limit, they must look.
// - Side show: a seen player can pay a chaal and ask the previous player (also seen) to
//   compare. If they accept, the lower hand packs; on a tie the one who asked packs.
// - Show: when two players are left, either can pay a bet and show. On a tie the one who asked loses.
// - When the pot reaches the pot limit, every player still in shows and the best hand wins.
// - Rankings: trail > pure sequence > sequence > color > pair > high card.
//   A-K-Q is the top sequence and A-2-3 the second. Suits never break ties.

export const SUITS = ['s', 'h', 'd', 'c'];
export const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'];
const LABEL = { 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const NAME = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' };
const PLURAL = { 6: 'Sixes' };
export const rankLabel = (r) => LABEL[r] || String(r);
export const rankName = (r) => NAME[r];
const plural = (r) => PLURAL[r] || `${NAME[r]}s`;

export function newDeck() {
  const d = [];
  for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ r, s });
  return d;
}

export function shuffle(deck, rand = Math.random) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// ---- Hand ranking ------------------------------------------------------------------

export const CATEGORY = ['High card', 'Pair', 'Color', 'Sequence', 'Pure sequence', 'Trail'];

/** { cat: 0..5, key: [...] } where a bigger cat, then a bigger key, wins. */
export function evaluate(cards) {
  const r = cards.map((c) => c.r).sort((a, b) => b - a);
  const flush = cards[0].s === cards[1].s && cards[1].s === cards[2].s;
  let seq = 0;
  if (r[0] - r[1] === 1 && r[1] - r[2] === 1) seq = r[0] === 14 ? 15 : r[0]; // A-K-Q tops everything
  else if (r[0] === 14 && r[1] === 3 && r[2] === 2) seq = 14;               // A-2-3 is second
  if (r[0] === r[2]) return { cat: 5, key: [r[0]] };
  if (seq) return { cat: flush ? 4 : 3, key: [seq] };
  if (flush) return { cat: 2, key: r };
  if (r[0] === r[1]) return { cat: 1, key: [r[0], r[2]] };
  if (r[1] === r[2]) return { cat: 1, key: [r[1], r[0]] };
  return { cat: 0, key: r };
}

/** > 0 if hand a beats hand b, < 0 if b wins, 0 for a tie. Takes cards or evaluate() results. */
export function compare(a, b) {
  const x = a.cat === undefined ? evaluate(a) : a;
  const y = b.cat === undefined ? evaluate(b) : b;
  if (x.cat !== y.cat) return x.cat - y.cat;
  for (let i = 0; i < x.key.length; i++) if (x.key[i] !== y.key[i]) return x.key[i] - y.key[i];
  return 0;
}

/** Cards in display order: high to low, sequences in run order, the pair first. */
export function arrange(cards) {
  const h = evaluate(cards);
  const c = [...cards].sort((a, b) => b.r - a.r || a.s - b.s);
  if ((h.cat === 3 || h.cat === 4) && h.key[0] === 14) return [c[0], c[2], c[1]]; // A-2-3
  if (h.cat === 1 && c[1].r === c[2].r) return [c[1], c[2], c[0]];
  return c;
}

/** "Trail of Kings", "Pure sequence Q-J-10", "Pair of Sevens", "Color, Ace high". */
export function describe(cards) {
  const h = evaluate(cards);
  const r = [...cards].map((c) => c.r).sort((a, b) => b - a);
  const run = () => (h.key[0] === 14 ? 'A-2-3' : r.map(rankLabel).join('-'));
  switch (h.cat) {
    case 5: return `Trail of ${plural(h.key[0])}`;
    case 4: return `Pure sequence ${run()}`;
    case 3: return `Sequence ${run()}`;
    case 2: return `Color, ${NAME[r[0]]} high`;
    case 1: return `Pair of ${plural(h.key[0])}`;
    default: return `High card ${NAME[r[0]]}`;
  }
}

// ---- Table settings -------------------------------------------------------------------

/** Choices the host steps through on their phone. Limits are multiples of the boot. */
export const OPTIONS = {
  startChips: [1000, 2000, 5000, 10000, 25000, 50000, 100000, 500000, 1000000],
  boot: [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
  chaalX: [16, 32, 64, 128, 256, 512, 1024, 0],   // chaal limit = boot x this (0 = no limit)
  potX: [64, 128, 256, 512, 1024, 2048, 4096, 0], // pot limit = boot x this (0 = no limit)
  maxBlinds: [2, 3, 4, 5, 6, 0],                   // blind bets before you must look (0 = no limit)
  turnSecs: [15, 20, 30, 45, 60, 0],               // 0 = no timer
  rebuy: [false, true],
};
export const DEFAULTS = { startChips: 10000, boot: 100, chaalX: 128, potX: 1024, maxBlinds: 4, turnSecs: 30, rebuy: true };

/** Keep only known values, and a boot of at most 1/20 of the starting chips. */
export function sanitize(s = {}) {
  const out = {};
  for (const k of Object.keys(DEFAULTS)) out[k] = OPTIONS[k].includes(s[k]) ? s[k] : DEFAULTS[k];
  const bootMax = out.startChips / 20;
  if (out.boot > bootMax) out.boot = [...OPTIONS.boot].reverse().find((b) => b <= bootMax) || OPTIONS.boot[0];
  return out;
}

/** Limits in chips, from the settings. Infinity where there is no limit. */
export function limits(s) {
  const chaalLimit = s.chaalX ? s.boot * s.chaalX : Infinity;
  return {
    chaalLimit,
    maxStake: chaalLimit / 2,   // a seen player's bet is twice the stake
    potLimit: s.potX ? s.boot * s.potX : Infinity,
  };
}

// ---- The table --------------------------------------------------------------------------

/**
 * One table of players and their chips over many hands.
 * The TV calls deal(), act(slot, action) and timeout(), and reads `events`
 * (cleared by the caller) to animate what happened.
 */
export class Table {
  constructor(settings, rand = Math.random) {
    this.s = sanitize(settings);
    this.lim = limits(this.s);
    this.rand = rand;
    this.seats = [];       // players in seat order (by hub slot)
    this.phase = 'idle';   // idle | bet | sideshow | done
    this.pot = 0;
    this.stake = 0;
    this.dealer = -1;      // seat index
    this.turn = -1;        // seat index
    this.hand = 0;
    this.pending = null;   // side show { from, to } (seat indexes)
    this.result = null;
    this.events = [];
  }

  // -- Players --

  seat(slot) { return this.seats.find((p) => p.slot === slot) || null; }
  index(slot) { return this.seats.findIndex((p) => p.slot === slot); }
  get active() { return this.seats.filter((p) => p.inHand && !p.packed); }
  get current() { return this.seats[this.turn] || null; }
  busted(p) { return p.chips < this.s.boot; }

  /** Add a player, or bring one back with the chips they had. They play from the next hand. */
  join(slot, name, color) {
    let p = this.seat(slot);
    if (p) { Object.assign(p, { name, color, away: false }); return p; }
    p = {
      slot, name, color, chips: this.s.startChips, buyins: 1, away: false,
      inHand: false, packed: false, seen: false, cards: null, blinds: 0, put: 0, last: null,
      won: 0, handsWon: 0, best: null,
    };
    this.seats.push(p);
    this.seats.sort((a, b) => a.slot - b.slot);
    if (this.phase !== 'idle' && this.phase !== 'done') this.#reindex(p);
    return p;
  }

  /** A player left the room: pack them if they're in the hand. Their chips stay for a rejoin. */
  leave(slot) {
    const p = this.seat(slot);
    if (!p) return;
    p.away = true;
    if (this.#live() && p.inHand && !p.packed) this.#pack(this.index(slot), 'left');
  }

  rebuy(slot) {
    const p = this.seat(slot);
    if (!p || !this.s.rebuy || !this.busted(p) || (this.#live() && p.inHand && !p.packed)) return false;
    p.chips += this.s.startChips;
    p.buyins++;
    this.events.push({ type: 'rebuy', slot });
    return true;
  }

  /** Players who can play the next hand. */
  get ready() { return this.seats.filter((p) => !p.away && !this.busted(p)); }
  canDeal() { return this.phase !== 'bet' && this.phase !== 'sideshow' && this.ready.length >= 2; }

  // -- A hand --

  deal() {
    if (!this.canDeal()) return false;
    const deck = shuffle(newDeck(), this.rand);
    this.hand++;
    this.pot = 0;
    this.stake = this.s.boot;
    this.pending = null;
    this.result = null;
    for (const p of this.seats) {
      Object.assign(p, { inHand: false, packed: false, seen: false, cards: null, blinds: 0, put: 0, last: null });
    }
    for (const p of this.ready) {
      p.inHand = true;
      p.cards = [deck.pop(), deck.pop(), deck.pop()];
      this.#pay(p, this.s.boot);
    }
    this.dealer = this.#next(this.dealer, (p) => p.inHand);
    this.phase = 'bet';
    this.events.push({ type: 'deal', hand: this.hand, dealer: this.seats[this.dealer].slot, slots: this.active.map((p) => p.slot) });
    this.#startTurn(this.#next(this.dealer));
    return true;
  }

  /** What the player whose turn it is may do now, with costs. */
  options(slot) {
    const i = this.index(slot);
    const p = this.seats[i];
    if (!p || !p.inHand || p.packed || this.phase !== 'bet' || i !== this.turn) return null;
    const mult = p.seen ? 2 : 1;
    const chaal = this.stake * mult;
    const raise = this.stake * 2 <= this.lim.maxStake ? chaal * 2 : null;
    const two = this.active.length === 2;
    const prev = this.seats[this.#prev(i)];
    return {
      chaal: chaal <= p.chips ? chaal : null,
      raise: raise !== null && raise <= p.chips ? raise : null,
      show: two ? Math.min(chaal, p.chips) : null,
      sideshow: !two && p.seen && prev?.seen && chaal <= p.chips ? { cost: chaal, slot: prev.slot } : null,
      blind: !p.seen,
    };
  }

  /**
   * A phone's action. type: see | pack | chaal | raise | show | sideshow | accept | deny.
   * Returns an error string, or '' when it worked.
   */
  act(slot, type) {
    const i = this.index(slot);
    const p = this.seats[i];
    if (!p || !p.inHand || p.packed || !this.#live()) return 'Not in this hand';

    if (type === 'see') {
      if (p.seen) return '';
      p.seen = true;
      this.events.push({ type: 'see', slot });
      return '';
    }
    if (type === 'accept' || type === 'deny') {
      if (this.phase !== 'sideshow' || this.pending.to !== i) return 'No side show to answer';
      return this.#answerSideshow(type === 'accept');
    }

    const o = this.options(slot);
    if (!o) return 'Not your turn';
    switch (type) {
      case 'pack':
        this.#pack(i, 'pack');
        return '';
      case 'chaal':
      case 'raise': {
        const amt = o[type];
        if (amt === null) return type === 'raise' ? 'Chaal limit reached' : 'Not enough chips';
        if (type === 'raise') this.stake *= 2;
        if (!p.seen) p.blinds++;
        this.#pay(p, amt);
        p.last = { kind: type, amt, blind: !p.seen };
        this.events.push({ type: 'bet', slot, amt, kind: type, blind: !p.seen });
        if (this.pot >= this.lim.potLimit) { this.#showdown('potlimit'); return ''; }
        this.#startTurn(this.#next(i));
        return '';
      }
      case 'show': {
        if (o.show === null) return 'Show needs two players left';
        this.#pay(p, o.show);
        p.last = { kind: 'show', amt: o.show };
        this.events.push({ type: 'bet', slot, amt: o.show, kind: 'show', blind: !p.seen });
        const other = this.active.find((q) => q !== p);
        const c = compare(p.cards, other.cards);
        this.#finish(c > 0 ? [p] : [other], 'show', [p, other], p.slot);
        return '';
      }
      case 'sideshow': {
        if (!o.sideshow) return 'Side show not allowed now';
        this.#pay(p, o.sideshow.cost);
        p.last = { kind: 'sideshow', amt: o.sideshow.cost };
        this.events.push({ type: 'bet', slot, amt: o.sideshow.cost, kind: 'sideshow', blind: false });
        if (this.pot >= this.lim.potLimit) { this.#showdown('potlimit'); return ''; }
        this.pending = { from: i, to: this.#prev(i) };
        this.phase = 'sideshow';
        this.events.push({ type: 'sideshow-ask', from: slot, to: this.seats[this.pending.to].slot });
        return '';
      }
    }
    return 'Unknown action';
  }

  /** The turn (or a side-show question) ran out of time: pack, or decline the side show. */
  timeout() {
    if (this.phase === 'sideshow') return this.#answerSideshow(false, true);
    if (this.phase === 'bet' && this.current) {
      this.events.push({ type: 'timeout', slot: this.current.slot });
      this.#pack(this.turn, 'timeout');
    }
    return '';
  }

  // -- Internals --

  #live() { return this.phase === 'bet' || this.phase === 'sideshow'; }

  #pay(p, amt) {
    const a = Math.min(amt, p.chips);
    p.chips -= a;
    p.put += a;
    this.pot += a;
  }

  /** Next seat index after i (wrapping) that passes `ok`; default: still in the hand. */
  #next(i, ok = (p) => p.inHand && !p.packed) {
    const n = this.seats.length;
    for (let k = 1; k <= n; k++) {
      const j = (((i + k) % n) + n) % n;
      if (ok(this.seats[j])) return j;
    }
    return -1;
  }
  #prev(i) {
    const n = this.seats.length;
    for (let k = 1; k < n; k++) {
      const j = (((i - k) % n) + n) % n;
      const p = this.seats[j];
      if (p.inHand && !p.packed) return j;
    }
    return -1;
  }

  /** Seats were re-sorted after a join mid-hand: keep turn, dealer and side show on the same players. */
  #reindex(added) {
    const fix = (i) => (i >= 0 && this.index(added.slot) <= i ? i + 1 : i);
    this.turn = fix(this.turn);
    this.dealer = fix(this.dealer);
    if (this.pending) this.pending = { from: fix(this.pending.from), to: fix(this.pending.to) };
  }

  #startTurn(i) {
    this.turn = i;
    const p = this.seats[i];
    if (!p) return;
    if (!p.seen && this.s.maxBlinds && p.blinds >= this.s.maxBlinds) {
      p.seen = true;
      this.events.push({ type: 'see', slot: p.slot, forced: true });
    }
    this.events.push({ type: 'turn', slot: p.slot });
  }

  #pack(i, why) {
    const p = this.seats[i];
    p.packed = true;
    p.last = { kind: 'pack' };
    this.events.push({ type: 'pack', slot: p.slot, why });
    const left = this.active;
    if (left.length === 1) { this.#finish(left, 'fold', []); return; }
    if (this.phase === 'sideshow' && (this.pending.from === i || this.pending.to === i)) {
      // Someone in the side show left: drop it and carry on after the asker.
      const from = this.pending.from;
      this.pending = null;
      this.phase = 'bet';
      this.#startTurn(this.#next(from));
      return;
    }
    if (i === this.turn && this.phase === 'bet') this.#startTurn(this.#next(i));
  }

  #answerSideshow(accept, timedOut = false) {
    const { from, to } = this.pending;
    const a = this.seats[from], b = this.seats[to];
    this.pending = null;
    this.phase = 'bet';
    if (!accept) {
      this.events.push({ type: 'sideshow-deny', from: a.slot, to: b.slot, timedOut });
      this.#startTurn(this.#next(from));
      return '';
    }
    const c = compare(a.cards, b.cards);
    const loser = c > 0 ? b : a; // a tie goes against the one who asked
    const winner = loser === a ? b : a;
    this.events.push({ type: 'sideshow-result', from: a.slot, to: b.slot, winner: winner.slot, loser: loser.slot, cards: { [a.slot]: a.cards, [b.slot]: b.cards } });
    loser.packed = true;
    loser.last = { kind: 'pack' };
    this.events.push({ type: 'pack', slot: loser.slot, why: 'sideshow' });
    // Play goes on from the asker's seat.
    this.#startTurn(this.#next(from));
    return '';
  }

  #showdown(reason) {
    const left = this.active;
    let best = [left[0]];
    for (const p of left.slice(1)) {
      const c = compare(p.cards, best[0].cards);
      if (c > 0) best = [p];
      else if (c === 0) best.push(p);
    }
    this.#finish(best, reason, left);
  }

  /** End the hand: split the pot among winners (odd chips to the first), reveal `shown`. */
  #finish(winners, reason, shown, asker = null) {
    const share = Math.floor(this.pot / winners.length);
    let rest = this.pot - share * winners.length;
    const pays = {};
    for (const w of winners) {
      const amt = share + (rest > 0 ? rest : 0);
      rest = 0;
      w.chips += amt;
      w.handsWon++;
      pays[w.slot] = amt;
    }
    for (const p of this.seats) {
      if (!p.inHand) continue;
      const net = (pays[p.slot] || 0) - p.put;
      p.won += net;
      if (net > 0 && (p.best === null || net > p.best)) p.best = net;
    }
    const hands = {};
    for (const p of shown) hands[p.slot] = { cards: arrange(p.cards), name: describe(p.cards) };
    this.result = { winners: winners.map((w) => w.slot), pays, pot: this.pot, reason, hands, asker };
    this.events.push({ type: 'win', ...this.result });
    this.pot = 0;
    this.phase = 'done';
    this.turn = -1;
  }
}
