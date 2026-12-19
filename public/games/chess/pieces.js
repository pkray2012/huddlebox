// Neon chess pieces as SVG path data in a 100x100 box. Used by the TV
// (Canvas Path2D) and the phone (inline SVG), so both show the same set.
// Holes (eyes, slits) are cut with the even-odd fill rule.

const BASE = 'M22 80 H78 V90 H22 Z';
export const PIECES = {
  p: `M50 20 A13 13 0 1 1 49.9 20 Z M41 49 H59 L67 78 H33 Z ${BASE}`,
  r: `M27 16 H37 V25 H45 V16 H55 V25 H63 V16 H73 V38 H27 Z M33 41 H67 L70 78 H30 Z ${BASE}`,
  n: `M30 78 C30 62 38 55 45 49 C38 51 30 55 23 51 C18 46 24 38 33 32 C40 22 48 15 56 13 L58 6 L65 14 C78 23 75 50 71 78 Z M51 26 A3.5 3.5 0 1 1 50.9 26 Z ${BASE}`,
  b: `M50 3 A5.5 5.5 0 1 1 49.9 3 Z M50 13 C65 25 67 43 57 56 H43 C33 43 35 25 50 13 Z M47 23 L58 34 L55 37 L44 26 Z M42 58 H58 L66 78 H34 Z ${BASE}`,
  q: `M22 22 A5 5 0 1 1 21.9 22 Z M40 18 A5 5 0 1 1 39.9 18 Z M60 18 A5 5 0 1 1 59.9 18 Z M78 22 A5 5 0 1 1 77.9 22 Z M23 31 L34 58 L41 28 L50 54 L59 28 L66 58 L77 31 L70 66 H30 Z M32 68 H68 L67 78 H33 Z ${BASE}`,
  k: `M46 4 H54 V12 H62 V20 H54 V28 H46 V20 H38 V12 H46 Z M28 36 C28 25 72 25 72 36 L64 63 H36 Z M34 66 H66 L68 78 H32 Z ${BASE}`,
};

export const SIDE_COLOR = { w: '#e9f7ff', b: '#ff4fd8' };
export const SIDE_GLOW = { w: '#39f0ff', b: '#ff4fd8' };
export const SIDE_NAME = { w: 'White', b: 'Black' };
