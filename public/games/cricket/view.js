// The two cameras. The stadium behind the players is a picture drawn from exactly here
// (tools/scenery/cricket/render.py reads this file), so change them only together with the pictures.
// Metres; the batter's stumps stand at 0, 0, 0 and the bowler runs in from -z.
export const VIEWS = {
  "pitch": { "from": [0, 2.7, 9], "to": [0, 0.7, -14], "fov": 32, "picture": "pitch.webp" },
  "field": { "from": [0, 46, 66], "to": [0, 0, -12], "fov": 36, "picture": "field.webp" }
};
/** Where the light comes from, in the pictures and for the live players. */
export const SUN = [-9, 14, 7];
