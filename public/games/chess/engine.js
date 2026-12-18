// Chess rules: legal moves (castling, en passant, promotion), check, mate,
// stalemate and simple draws. No AI, no drawing. Works in the browser and Node.
//
// Squares are 0..63 from a8 (0) to h1 (63). Pieces are FEN letters:
// uppercase white (PNBRQK), lowercase black, '' empty.

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const FILES = 'abcdefgh';
export const sqName = (s) => FILES[s & 7] + (8 - (s >> 3));
export const sqIndex = (n) => FILES.indexOf(n[0]) + (8 - Number(n[1])) * 8;
export const colorOf = (p) => (!p ? null : p === p.toUpperCase() ? 'w' : 'b');
const enemy = (c) => (c === 'w' ? 'b' : 'w');

export function fromFen(fen = START) {
  const [rows, turn, castle, ep, half, full] = fen.split(' ');
  const board = [];
  for (const ch of rows.replaceAll('/', '')) {
    if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) board.push('');
    else board.push(ch);
  }
  return {
    board, turn,
    castle: castle === '-' ? '' : castle,
    ep: ep === '-' ? -1 : sqIndex(ep),
    half: Number(half) || 0, full: Number(full) || 1,
    history: [],   // position keys, for threefold repetition
  };
}

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const ROOK = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BISHOP = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

const at = (f, r) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? r * 8 + f : -1);

/** Is square s attacked by side `by`? */
export function attacked(board, s, by) {
  const f = s & 7, r = s >> 3;
  const own = (p, type) => p && colorOf(p) === by && p.toLowerCase() === type;
  // Pawns: white pawns attack upward (towards row 0).
  const dir = by === 'w' ? 1 : -1;
  for (const df of [-1, 1]) { const t = at(f + df, r + dir); if (t >= 0 && own(board[t], 'p')) return true; }
  for (const [df, dr] of KNIGHT) { const t = at(f + df, r + dr); if (t >= 0 && own(board[t], 'n')) return true; }
  for (const [df, dr] of KING) { const t = at(f + df, r + dr); if (t >= 0 && own(board[t], 'k')) return true; }
  for (const [dirs, types] of [[ROOK, 'rq'], [BISHOP, 'bq']]) {
    for (const [df, dr] of dirs) {
      for (let k = 1; ; k++) {
        const t = at(f + df * k, r + dr * k);
        if (t < 0) break;
        const p = board[t];
        if (!p) continue;
        if (colorOf(p) === by && types.includes(p.toLowerCase())) return true;
        break;
      }
    }
  }
  return false;
}

export function inCheck(state, side = state.turn) {
  const king = state.board.indexOf(side === 'w' ? 'K' : 'k');
  return king >= 0 && attacked(state.board, king, enemy(side));
}

/** Moves ignoring whether they leave your own king in check. */
function pseudoMoves(state) {
  const { board, turn } = state;
  const moves = [];
  const add = (from, to, extra = {}) => moves.push({ from, to, ...extra });
  for (let s = 0; s < 64; s++) {
    const p = board[s];
    if (!p || colorOf(p) !== turn) continue;
    const f = s & 7, r = s >> 3, type = p.toLowerCase();
    if (type === 'p') {
      const dir = turn === 'w' ? -1 : 1, startRow = turn === 'w' ? 6 : 1, lastRow = turn === 'w' ? 0 : 7;
      const pawnTo = (to, extra = {}) => {
        if ((to >> 3) === lastRow) for (const promo of 'qrbn') add(s, to, { ...extra, promo });
        else add(s, to, extra);
      };
      const one = at(f, r + dir);
      if (one >= 0 && !board[one]) {
        pawnTo(one);
        const two = at(f, r + dir * 2);
        if (r === startRow && !board[two]) add(s, two, { double: true });
      }
      for (const df of [-1, 1]) {
        const t = at(f + df, r + dir);
        if (t < 0) continue;
        if (board[t] && colorOf(board[t]) !== turn) pawnTo(t);
        else if (t === state.ep) add(s, t, { ep: true });
      }
    } else if (type === 'n' || type === 'k') {
      for (const [df, dr] of type === 'n' ? KNIGHT : KING) {
        const t = at(f + df, r + dr);
        if (t >= 0 && colorOf(board[t]) !== turn) add(s, t);
      }
      if (type === 'k') castles(state, s, add);
    } else {
      const dirs = type === 'r' ? ROOK : type === 'b' ? BISHOP : [...ROOK, ...BISHOP];
      for (const [df, dr] of dirs) {
        for (let k = 1; ; k++) {
          const t = at(f + df * k, r + dr * k);
          if (t < 0) break;
          if (!board[t]) { add(s, t); continue; }
          if (colorOf(board[t]) !== turn) add(s, t);
          break;
        }
      }
    }
  }
  return moves;
}

function castles(state, s, add) {
  const { board, turn, castle } = state;
  const home = turn === 'w' ? 60 : 4;
  if (s !== home || attacked(board, s, enemy(turn))) return;
  const [K, Q] = turn === 'w' ? ['K', 'Q'] : ['k', 'q'];
  const safe = (...sq) => sq.every((x) => !attacked(board, x, enemy(turn)));
  const empty = (...sq) => sq.every((x) => !board[x]);
  if (castle.includes(K) && empty(s + 1, s + 2) && safe(s + 1, s + 2)) add(s, s + 2, { castle: 'k' });
  if (castle.includes(Q) && empty(s - 1, s - 2, s - 3) && safe(s - 1, s - 2)) add(s, s - 2, { castle: 'q' });
}

/** All legal moves for the side to move. */
export function legalMoves(state) {
  return pseudoMoves(state).filter((m) => !inCheck(apply(state, m), state.turn));
}

/** New state after a move (does not check legality). */
export function apply(state, m) {
  const board = state.board.slice();
  const p = board[m.from];
  const captured = m.ep ? board[m.to + (state.turn === 'w' ? 8 : -8)] : board[m.to];
  board[m.to] = m.promo ? (state.turn === 'w' ? m.promo.toUpperCase() : m.promo) : p;
  board[m.from] = '';
  if (m.ep) board[m.to + (state.turn === 'w' ? 8 : -8)] = '';
  if (m.castle) {
    const [rf, rt] = m.castle === 'k' ? [m.from + 3, m.from + 1] : [m.from - 4, m.from - 1];
    board[rt] = board[rf]; board[rf] = '';
  }
  // Castling rights fade when the king or a rook moves or a rook is captured.
  let castle = state.castle;
  const drop = (sq, chars) => { if (m.from === sq || m.to === sq) castle = castle.replace(new RegExp(`[${chars}]`, 'g'), ''); };
  drop(60, 'KQ'); drop(4, 'kq'); drop(63, 'K'); drop(56, 'Q'); drop(7, 'k'); drop(0, 'q');
  const pawnOrCapture = p.toLowerCase() === 'p' || !!captured;
  return {
    board, castle,
    turn: enemy(state.turn),
    ep: m.double ? (m.from + m.to) / 2 : -1,
    half: pawnOrCapture ? 0 : state.half + 1,
    full: state.full + (state.turn === 'b' ? 1 : 0),
    history: pawnOrCapture ? [] : [...state.history, key(state)],
    captured: captured || null,
  };
}

const key = (s) => s.board.map((p) => p || '.').join('') + s.turn + s.castle + s.ep;

/** 'play' | 'checkmate' | 'stalemate' | 'fifty' | 'repetition' | 'material' */
export function status(state, moves = legalMoves(state)) {
  if (!moves.length) return inCheck(state) ? 'checkmate' : 'stalemate';
  if (state.half >= 100) return 'fifty';
  const k = key(state);
  if (state.history.filter((h) => h === k).length >= 2) return 'repetition';
  const left = state.board.filter((p) => p && p.toLowerCase() !== 'k').map((p) => p.toLowerCase());
  if (!left.length || (left.length === 1 && 'bn'.includes(left[0]))) return 'material';
  return 'play';
}

/** Standard algebraic notation for a legal move, e.g. Nbd7, exd6, O-O, e8=Q+. */
export function san(state, m, moves = legalMoves(state)) {
  const p = state.board[m.from], type = p.toUpperCase();
  let s;
  if (m.castle) s = m.castle === 'k' ? 'O-O' : 'O-O-O';
  else {
    const capture = !!state.board[m.to] || m.ep;
    if (type === 'P') s = (capture ? `${sqName(m.from)[0]}x` : '') + sqName(m.to) + (m.promo ? `=${m.promo.toUpperCase()}` : '');
    else {
      const rivals = moves.filter((o) => o.to === m.to && o.from !== m.from && state.board[o.from] === p);
      let dis = '';
      if (rivals.length) {
        const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7));
        const sameRank = rivals.some((o) => (o.from >> 3) === (m.from >> 3));
        dis = !sameFile ? sqName(m.from)[0] : !sameRank ? sqName(m.from)[1] : sqName(m.from);
      }
      s = type + dis + (capture ? 'x' : '') + sqName(m.to);
    }
  }
  const next = apply(state, m);
  if (inCheck(next)) s += legalMoves(next).length ? '+' : '#';
  return s;
}
