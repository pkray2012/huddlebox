// What kind of graphics hardware the TV has. On its own, so the games menu can ask
// without loading the 3D kit.

let answer = null;

/** True when the processor draws everything itself, which is far too slow for full quality. */
export function noGraphicsChip() {
  if (answer !== null) return answer;
  const gl = document.createElement('canvas').getContext('webgl');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return answer = /swiftshader|llvmpipe|software/i.test(name);
}
