// Doodle Board: shared drawing helpers for the TV and the phone (no DOM, no hub).
// The board is 1600 x 900 units (16:9, like the TV). A stroke is
// { id, s (slot), c (colour), w (width in units), p: [x, y, x, y, ...] }.

export const BW = 1600, BH = 900;
export const BG = '#0c1020';
export const ERASER = 'eraser';
export const COLORS = ['#ffffff', '#39f0ff', '#3d7bff', '#a77bff', '#ff4fd8', '#ff4f6a', '#ff8a3d', '#ffd23f', '#7dff6a', '#9b6b43'];
export const SIZES = [5, 12, 26, 52];
export const MAX_POINTS = 120000; // total x,y numbers kept; oldest strokes drop past this

/** Clean up a stroke message from a phone. Returns null if it's junk. */
export function cleanStroke(m) {
  if (!m || !Array.isArray(m.p) || typeof m.id !== 'string') return null;
  const p = m.p.slice(0, 800).map((v, i) => clampInt(v, i % 2 ? BH : BW));
  if (p.length % 2) p.pop();
  return {
    id: m.id.slice(0, 24),
    c: m.c === ERASER || COLORS.includes(m.c) ? m.c : COLORS[0],
    w: Math.max(2, Math.min(80, Number(m.w) || 8)),
    p,
  };
}

const clampInt = (v, hi) => Math.max(0, Math.min(hi, Math.round(Number(v) || 0)));

/** Paint a stroke on a 2D context scaled by k, starting at point index `from` (in numbers, not pairs). */
export function paint(g, s, from = 0, k = 1) {
  const p = s.p;
  if (!p.length) return;
  const col = s.c === ERASER ? BG : s.c;
  g.strokeStyle = col; g.fillStyle = col;
  g.lineWidth = s.w * k; g.lineCap = 'round'; g.lineJoin = 'round';
  if (p.length === 2) {
    g.beginPath(); g.arc(p[0] * k, p[1] * k, (s.w * k) / 2, 0, Math.PI * 2); g.fill();
    return;
  }
  const a = Math.max(0, from - 2);
  g.beginPath(); g.moveTo(p[a] * k, p[a + 1] * k);
  for (let i = a + 2; i < p.length; i += 2) g.lineTo(p[i] * k, p[i + 1] * k);
  g.stroke();
}

/** Clear to the board colour and paint every stroke. */
export function repaint(g, strokes, k = 1) {
  g.fillStyle = BG;
  g.fillRect(0, 0, BW * k, BH * k);
  for (const s of strokes) paint(g, s, 0, k);
}

/** Total numbers stored across strokes. */
export const pointCount = (strokes) => strokes.reduce((n, s) => n + s.p.length, 0);

/**
 * Split the board into messages that each stay under `limit` characters of JSON,
 * so a late joiner can be sent the whole drawing (the TV server caps a message at 64 KB).
 * A stroke longer than one part is split into pieces with the same id; the phone joins them.
 */
export function snapshotParts(strokes, limit = 30000) {
  const parts = [];
  let cur = [], size = 0;
  const push = (piece) => {
    const n = JSON.stringify(piece).length + 1;
    if (cur.length && size + n > limit) { parts.push(cur); cur = []; size = 0; }
    cur.push(piece); size += n;
  };
  const perPiece = Math.max(2, Math.floor(limit / 12 / 2) * 2); // ~12 chars per number at worst
  for (const s of strokes) {
    for (let i = 0; i < s.p.length || i === 0; i += perPiece) {
      // Overlap one point so split pieces still join up when painted separately.
      const from = Math.max(0, i - 2);
      push({ id: s.id, s: s.s, c: s.c, w: s.w, p: s.p.slice(from, i + perPiece) });
      if (!s.p.length) break;
    }
  }
  if (cur.length || !parts.length) parts.push(cur);
  return parts;
}

/** Add a stroke piece to a list, joining it to an existing stroke with the same id. */
export function addPiece(strokes, piece, { overlap = false } = {}) {
  const s = strokes.find((x) => x.id === piece.id);
  if (!s) { const n = { ...piece, p: [...piece.p] }; strokes.push(n); return { stroke: n, from: 0 }; }
  const from = s.p.length;
  s.p.push(...(overlap && from ? piece.p.slice(2) : piece.p));
  return { stroke: s, from };
}
