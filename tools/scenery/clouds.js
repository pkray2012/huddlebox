// Clouds seen from a game's camera, drawn by walking through a cloud field in a shader.
// Returns a see-through canvas to draw over a sky.
import { THREE } from '/games/kit/gfx.js';

const SHADER = /* glsl */`
precision highp float; precision highp int;
uniform vec2 size; uniform vec3 eye, sun, shade, blush, light; uniform mat3 view; uniform float zoom, top, bottom, cover, grain, far;
float hash(vec3 p) { uvec3 q = uvec3(ivec3(p) + 4096) * uvec3(1597334673u, 3812015801u, 2798796415u); uint n = (q.x ^ q.y ^ q.z) * 1597334673u; n ^= n >> 15; n *= 2246822519u; n ^= n >> 13; return float(n) / 4294967295.0; }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Round puffs: 1 at the middle of a ball, falling to 0 between balls.
float puffs(vec3 p) {
  vec3 i = floor(p), f = fract(p); float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(x, y, z), r = o + vec3(hash(i + o), hash(i + o + 57.0), hash(i + o + 113.0)) * 0.9 - f; d = min(d, dot(r, r));
  }
  return 1.0 - sqrt(d);
}
float field(vec3 p, bool fine) {
  float h = clamp((p.y - bottom) / (top - bottom), 0.0, 1.0);
  p *= grain; p += (noise(p * 2.0) - 0.5) * 0.35;
  float d = noise(p * 0.5 + 7.0) * 1.1 + puffs(p) * 0.75 + puffs(p * 2.3 + 5.0) * 0.34;
  if (fine) d += puffs(p * 5.1) * 0.16 + noise(p * 13.0) * 0.06 + noise(p * 29.0) * 0.03;
  else d += 0.1;
  return d - cover - h * 1.1;
}
out vec4 color;
void main() {
  vec2 q = (gl_FragCoord.xy * 2.0 - size) / size.y * zoom;
  vec3 dir = normalize(view * vec3(q, -1.0)), c = vec3(0.0); float left = 1.0;
  float a = (top - eye.y) / dir.y, b = (bottom - eye.y) / dir.y, t = max(min(a, b), 0.0), end = min(max(a, b), far);
  float stepSize = (end - t) / 150.0;
  t += stepSize * hash(vec3(gl_FragCoord.xy, 1.0));
  for (int i = 0; i < 150 && left > 0.01; i++, t += stepSize) {
    vec3 p = eye + dir * t; float d = field(p, true) * smoothstep(far, far * 0.77, t);
    if (d <= 0.0) continue;
    // How much cloud is between here and the sun: a few steps toward it.
    float block = 0.0; for (int k = 1; k <= 5; k++) block += max(0.0, field(p + sun * float(k) * float(k) * 0.05 / grain, k < 3)) * float(k);
    float h = clamp((p.y - bottom) / (top - bottom), 0.0, 1.0), lit = exp(-block * 0.75) * smoothstep(-0.1, 0.55, h);
    vec3 tone = mix(shade, blush, smoothstep(0.0, 0.4, lit + h * 0.25)); 
    // Which way this bit of cloud faces, so billows stay round in full sun.
    float face = clamp(0.5 + (d - field(p + sun * 0.12 / grain, true)) * 1.9, 0.0, 1.0);
    tone = mix(tone, light, smoothstep(0.25, 1.0, lit) * (0.25 + 0.75 * face));
    float k = 1.0 - exp(-d * stepSize * 130.0 * grain);
    c += tone * k * left; left *= 1.0 - k;
  }
  color = vec4(pow(c / max(1.0 - left, 0.001), vec3(1.0 / 2.2)), 1.0) * (1.0 - left);
}`;

/** camera: the game's CAMERA. top, bottom: heights of the cloud layer. grain: larger is smaller clouds. cover: larger is fewer clouds. */
export function clouds({ camera, sun, top, bottom, cover = 0.8, grain = 0.13, shade, blush, light, far = 260, w = 2560, h = w * 9 / 16 }) {
  const gl = new THREE.WebGLRenderer({ preserveDrawingBuffer: true, antialias: false, alpha: true });
  gl.setPixelRatio(1); gl.setSize(w, h, false); gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.autoClear = false;
  const cam = new THREE.PerspectiveCamera(camera.fov, w / h); cam.position.set(...camera.from); cam.lookAt(...camera.to); cam.updateMatrixWorld();
  const c = (hex) => { const k = new THREE.Color(hex); return new THREE.Vector3(k.r, k.g, k.b); }, u = (value) => ({ value });
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: SHADER,
    uniforms: {
      size: u(new THREE.Vector2(w, h)), eye: u(cam.position), view: u(new THREE.Matrix3().setFromMatrix4(cam.matrixWorld)), zoom: u(Math.tan(camera.fov * Math.PI / 360)),
      sun: u(new THREE.Vector3(...sun).normalize()), top: u(top), bottom: u(bottom), cover: u(cover), grain: u(grain), far: u(far), shade: u(c(shade)), blush: u(c(blush)), light: u(c(light)),
    },
  });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat)); scene.children[0].frustumCulled = false;
  gl.setScissorTest(true);
  const n = 90; // in strips, so no single one takes too long
  for (let y = 0; y < h; y += n) { gl.setScissor(0, y, w, n); gl.render(scene, cam); gl.getContext().finish(); }
  return gl.domElement;
}
