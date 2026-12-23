"""Draws one Jetstorm arena, and <out>-<n>.png for each of its moving platforms. How to run it: ../blender.py"""
import os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from blender import *

arena = info['arena']
# mist: (color, near, far, least, most), from the camera, which is 50 away from the fight
MIST = {
    'neon-city': ((0.42, 0.12, 0.42), 62, 190, 0.0, 0.8),
    'lava-core': ((0.62, 0.14, 0.03), 60, 230, 0.0, 0.8),
    'frost-station': ((0.36, 0.6, 0.98), 70, 270, 0.0, 0.8),
    'toxic-jungle': ((0.5, 0.78, 0.42), 58, 130, 0.0, 0.97),
    'orbit-station': None,
}[arena]


class Named(dict):
    """mover3-deck is drawn like deck."""
    def __missing__(self, k): return self[k.split('-', 1)[1]]


M = Named()


def mat(name, bumpy=0, scale=10, mist=True, emit=None, **inputs):
    m = M[name] = Mat(name, **inputs)
    m.link(m.color(), 'Base Color')
    if bumpy: m.bump(m.noise(m.coords(), scale, 7, 0.65), bumpy, 0.08)
    m.finish(emit, MIST if mist else None)
    return m


m = mat('glow'); m.b.inputs['Base Color'].default_value = (0, 0, 0, 1); m.t.links.remove(m.b.inputs['Base Color'].links[0]); m.finish((m.color(), 1.6 if arena == 'toxic-jungle' else 5.0), MIST)
mat('paint', Roughness=0.4, Metallic=0.1)
m = mat('hull', Roughness=0.35, Metallic=0.1); m.link(m.shade(m.color(), m.span(m.noise(m.coords((1, 1, 3)), 1.5), 0.3, 0.7, 0.78, 1.05)), 'Base Color')
m = mat('crag', 0.8, 2.6, Roughness=0.85); m.link(m.shade(m.color(), m.span(m.noise(m.coords((1, 1, 2)), 1.0, 8), 0.3, 0.7, 0.45, 1.4)), 'Base Color')

if arena == 'neon-city':
    m = mat('deck', 0.1, 3, Roughness=0.3, Metallic=0.55)
    m.link(m.shade(m.color(), m.span(m.noise(m.coords((0.4, 4, 4)), 2.5), 0.3, 0.7, 0.7, 1.15)), 'Base Color'); m.link(m.span(m.noise(m.coords(), 1.8), 0.35, 0.65, 0.12, 0.45), 'Roughness')
    m = mat('tower', Roughness=0.3, Metallic=0.2); m.finish(m.windows(0.84, 0.45, 2.4), MIST)
    mat('trim', Roughness=0.5, Metallic=0.4)
    for i in range(5):
        m = M[f'board{i}'] = Mat(f'board{i}'); c, _ = m.image(f'board{i}'); m.b.inputs['Base Color'].default_value = (0, 0, 0, 1); m.finish((c, 1.0))
elif arena == 'lava-core':
    m = mat('molten', 0.7, 3, Roughness=0.8); m.link(m.shade(m.color(), m.span(m.noise(m.coords(), 1.3, 8), 0.3, 0.7, 0.55, 1.35)), 'Base Color')
    v = m.coords((1, 1, 1.4)); wob = m.node('ShaderNodeVectorMath', {0: v, 1: m.node('ShaderNodeTexNoise', {'Vector': v, 'Scale': 1.2, 'Detail': 4}).outputs[1]}, operation='ADD').outputs[0]
    crack = m.span(m.node('ShaderNodeTexVoronoi', {'Vector': wob, 'Scale': 0.8}, feature='DISTANCE_TO_EDGE').outputs[0], 0.0, 0.055, 1, 0)
    side = m.span(m.node('ShaderNodeSeparateXYZ', {0: m.node('ShaderNodeNewGeometry').outputs['Normal']}).outputs[2], 0.3, 0.6, 1, 0)
    m.finish(((1, 0.2, 0.01, 1), m.math('MULTIPLY', m.math('MULTIPLY', crack, side), m.span(m.noise(m.coords(), 0.5), 0.42, 0.6, 0.3, 2.2))), MIST)
    m = M['lake'] = Mat('lake', Roughness=0.7); m.b.inputs['Base Color'].default_value = (0.02, 0.01, 0.01, 1)
    v = m.coords((1, 0.55, 1)); wob = m.node('ShaderNodeVectorMath', {0: v, 1: m.node('ShaderNodeTexNoise', {'Vector': v, 'Scale': 0.5, 'Detail': 4}).outputs[1]}, operation='ADD').outputs[0]
    crack = m.node('ShaderNodeTexVoronoi', {'Vector': wob, 'Scale': 0.32}, feature='DISTANCE_TO_EDGE').outputs[0]
    heat = m.math('MAXIMUM', m.span(crack, 0.0, 0.13, 1, 0), m.span(m.noise(v, 0.16, 5), 0.5, 0.68, 0, 1))
    m.finish((m.mix(m.span(heat, 0.2, 1, 0, 1), (0.7, 0.03, 0.002, 1), (1, 0.3, 0.02, 1)), m.span(heat, 0.05, 1, 0.05, 1.5)), MIST)
    m = M['fall'] = Mat('fall', Roughness=0.6); m.b.inputs['Base Color'].default_value = (0.03, 0.01, 0.01, 1)
    f = m.noise(m.coords((1.6, 1.6, 0.13)), 1.5, 7, 0.65); m.finish((m.mix(m.span(f, 0.35, 0.65, 0, 1), (0.75, 0.03, 0.002, 1), (1, 0.33, 0.02, 1)), m.span(f, 0.34, 0.72, 0.6, 1.5)), MIST)
    m = mat('volcano', 1.0, 0.35, Roughness=0.95)
    sep = m.node('ShaderNodeSeparateXYZ', {0: m.coords()}); up = m.span(sep.outputs[2], -5, 46, 0, 1)
    stream = m.noise(m.coords((0.16, 0.16, 0.012)), 1.0, 5, 0.6); hot = m.math('MULTIPLY', m.span(m.math('ADD', stream, m.math('MULTIPLY', up, 0.1)), 0.62, 0.68, 0, 1), m.span(up, 0.0, 0.5, 0.2, 1))
    m.finish(((1, 0.22, 0.03, 1), m.math('MULTIPLY', hot, 3.5)), ((0.62, 0.14, 0.03), 60, 300, 0.0, 0.62))
elif arena == 'frost-station':
    m = mat('deck', 0.25, 6, Roughness=0.6, Subsurface_Weight=0.25, Subsurface_Scale=0.15)
    m = mat('ice', 0.5, 2.5, Roughness=0.12, Coat_Weight=0.7, Subsurface_Weight=0.35, Subsurface_Scale=0.3, Subsurface_Radius=(0.3, 0.7, 1.0))
    vein = m.node('ShaderNodeTexVoronoi', {'Vector': m.coords((1, 1, 0.6)), 'Scale': 1.1}, feature='DISTANCE_TO_EDGE').outputs[0]
    m.link(m.mix(m.span(vein, 0, 0.05, 0.75, 0), m.shade(m.color(), m.span(m.noise(m.coords(), 1.2), 0.3, 0.7, 0.6, 1.15)), (0.85, 0.96, 1, 1)), 'Base Color')
    m = M['peaks'] = Mat('peaks', Roughness=0.7)
    n = m.node('ShaderNodeSeparateXYZ', {0: m.node('ShaderNodeNewGeometry').outputs['Normal']}).outputs[2]; g = m.noise(m.coords(), 0.35, 9, 0.7)
    snow = m.span(m.math('ADD', n, m.math('MULTIPLY', m.math('SUBTRACT', g, 0.5), 0.5)), 0.62, 0.72, 0, 1)
    m.link(m.mix(snow, m.mix(g, (0.05, 0.09, 0.2, 1), (0.22, 0.32, 0.55, 1)), (0.5, 0.66, 0.9, 1)), 'Base Color'); m.bump(m.noise(m.coords(), 0.9, 9, 0.7), 0.5, 0.4); m.finish(None, MIST)
elif arena == 'toxic-jungle':
    mat('deck', 0.4, 9, Roughness=0.7)
    m = mat('leaf', Roughness=0.45, Transmission_Weight=0.0, Subsurface_Weight=0.0)
    m.link(m.shade(m.color(), m.span(m.node('ShaderNodeObjectInfo').outputs['Random'], 0, 1, 0.55, 1.45)), 'Base Color')
    m = mat('bark', 1.0, 3, Roughness=0.9)
    rib = m.noise(m.coords((3.2, 3.2, 0.35)), 1.6, 8, 0.7); moss = m.span(m.noise(m.coords(), 0.5, 6, 0.7), 0.5, 0.62, 0, 1)
    m.link(m.mix(moss, m.shade(m.color(), m.span(rib, 0.3, 0.7, 0.35, 1.4)), (0.13, 0.3, 0.06, 1)), 'Base Color'); m.bump(rib, 1.0, 0.25)
    m = mat('soil', 0.8, 2, Roughness=1.0)
    m = mat('stone', 1.0, 1.2, Roughness=0.9); m.link(m.mix(m.span(m.noise(m.coords(), 0.4, 7), 0.48, 0.6, 0, 1), m.shade(m.color(), m.span(m.noise(m.coords((1, 1, 3)), 0.9, 8), 0.3, 0.7, 0.4, 1.3)), (0.15, 0.36, 0.08, 1)), 'Base Color')
    m = mat('water', Roughness=0.3); f = m.noise(m.coords((1.8, 1.8, 0.09)), 1.6, 7, 0.65)
    m.link(m.mix(m.span(f, 0.36, 0.6, 0, 1), (0.25, 0.62, 0.68, 1), (1, 1, 1, 1)), 'Base Color'); m.finish(((0.8, 1, 1, 1), m.span(f, 0.35, 0.65, 0.05, 0.55)), MIST)
    m = M['shaft'] = Mat('shaft'); uv = m.node('ShaderNodeSeparateXYZ', {0: m.node('ShaderNodeUVMap', uv_map='uv').outputs[0]}); u = uv.outputs[0]
    bell = m.math('MULTIPLY', m.math('MULTIPLY', m.math('MULTIPLY', u, m.math('SUBTRACT', 1, u)), 4), m.span(m.noise(m.coords((0.9, 0.9, 0.02)), 1.5), 0.3, 0.7, 0.3, 1))
    k = m.math('MULTIPLY', m.math('MULTIPLY', bell, m.span(uv.outputs[1], 0.05, 0.6, 0, 1)), 0.24)
    ray = m.node('ShaderNodeMixShader', {0: k, 1: m.node('ShaderNodeBsdfTransparent').outputs[0], 2: m.node('ShaderNodeEmission', {'Color': (1, 0.95, 0.6, 1), 'Strength': 1.3}).outputs[0]}).outputs[0]
    m.t.links.new(ray, m.t.nodes['Material Output'].inputs[0])
else:
    m = mat('deck', Roughness=0.32, Metallic=0.2, mist=False)
    m.link(m.shade(m.color(), m.span(m.noise(m.coords((1, 1, 2)), 2, 6), 0.3, 0.7, 0.8, 1.05)), 'Base Color')
    m = M['planet'] = Mat('planet', Roughness=1.0); c, _ = m.image('planet'); m.link(c, 'Base Color')
    m = M['ring'] = Mat('ring', Roughness=1.0); c, a = m.image('ring'); m.link(c, 'Base Color'); m.link(a, 'Alpha'); m.finish((c, 0.35))
    m = mat('moon', 0.6, 0.6, Roughness=1.0); m.link(m.shade(m.color(), m.span(m.noise(m.coords(), 0.35, 8), 0.3, 0.7, 0.55, 1.15)), 'Base Color')
    m = M['solar'] = Mat('solar', Roughness=0.15, Metallic=0.6); sep = m.node('ShaderNodeSeparateXYZ', {0: m.node('ShaderNodeUVMap', uv_map='uv').outputs[0]})
    line = m.math('MAXIMUM', m.math('LESS_THAN', m.math('FRACT', m.math('MULTIPLY', sep.outputs[0], 6)), 0.07), m.math('LESS_THAN', m.math('FRACT', m.math('MULTIPLY', sep.outputs[1], 12)), 0.07)); m.link(m.mix(line, (0.02, 0.05, 0.26, 1), (0.6, 0.65, 0.8, 1)), 'Base Color')

load(M)
if arena in ('lava-core', 'toxic-jungle'):
    for n in {o.name.split('.')[0] for o in scene.collection.objects if o.name.split('.')[0].endswith(('crag', 'molten'))}: rough(n, 0.5 if arena == 'lava-core' else 0.3, 0.9, 0)
if arena == 'orbit-station':
    rough('crag', 0.35, 0.5, 0); rough('moon', 0.45, 1.3, 1)
if arena == 'toxic-jungle': rough('stone', 1.6, 2.2, 1)
back = behind('sky')

if arena == 'neon-city':
    sky((0.34, 0.2, 0.55), 0.55); sun(1.6, (1, 0.72, 0.8), 6)
    for x, c in ((-20, (1, 0.3, 0.7)), (20, (0.3, 0.75, 1))): lamp((x, 24, 16), (x * 0.3, 8, 0), 2200, c, 8)
    lamp((0, 0, -40), (0, 30, -60), 9000, (1, 0.35, 0.6), 60)
elif arena == 'lava-core':
    sky((0.6, 0.34, 0.36), 0.8); sun(3.4, (1, 0.8, 0.66), 4)
    lamp((0, -3, -8), (0, 20, -10), 5000, (1, 0.35, 0.08), 50); lamp((0, -2, -70), (0, 40, -80), 16000, (1, 0.32, 0.08), 90)
elif arena == 'frost-station':
    sky((0.36, 0.56, 1), 0.62); sun(3.0, (1, 0.9, 0.76), 2)
elif arena == 'toxic-jungle':
    sky((0.5, 0.85, 0.6), 0.75); sun(4.6, (1, 0.93, 0.66), 2)
    lamp((0, 26, -50), (0, 6, -20), 14000, (0.9, 1, 0.6), 40)
else:
    sky((0.16, 0.13, 0.4), 0.7); sun(3.6, (1, 0.96, 0.92), 1)
    lamp((26, 4, 20), (0, 10, 0), 2600, (1, 0.5, 0.95), 14)

movers = {}
for o in scene.collection.objects:
    if o.name.startswith('mover'): movers.setdefault(int(o.name[5:o.name.index('-')]), []).append(o); o.hide_render = True
only = [int(a) for a in os.environ.get('ONLY', '').split(',') if a]  # draw just these movers
if not only: render(exposure=0.0, bounces=5)

# Each moving platform on its own, cut out, on the card that arenas.js shows it on.
back.hide_render = True
scene.render.film_transparent = True; scene.render.use_border = scene.render.use_crop_to_border = True
c = info['camera']; tall = 2 * math.tan(math.radians(c['fov'] / 2)) * c['from'][2] * c['roomy']; wide = tall * 16 / 9
for i, parts in movers.items():
    if only and i not in only: continue
    x, y, w = info['movers'][str(i)]; k = info['card']
    for o in scene.collection.objects: o.visible_camera = o in parts
    for o in parts: o.hide_render = False
    r = scene.render; mid = c['from'][1] + c['shift'] * tall / c['roomy']
    r.border_min_x = 0.5 + (x - w / 2 - k['over']) / wide; r.border_max_x = 0.5 + (x + w / 2 + k['over']) / wide
    r.border_min_y = 0.5 + (y - k['down'] - mid) / tall; r.border_max_y = 0.5 + (y + k['up'] - mid) / tall
    r.image_settings.color_mode = 'RGBA'
    render(path=out.replace('.png', f'-{i}.png'), bounces=4)
    for o in parts: o.hide_render = True
