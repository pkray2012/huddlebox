"""Draws the Holo Range scenery. How to run it: ../blender.py"""
import os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from blender import *

HAZE = (0.16, 0.05, 0.26, 1)
M = {}


finish = lambda m, emit=None, haze=0.85: m.finish(emit, (HAZE, 55, 240, 0.05, haze))

m = M['tower'] = Mat('tower', Roughness=0.35, Metallic=0.2)
finish(m, m.windows(0.86, 0.5, 2.2))
m = M['dark'] = Mat('dark', Roughness=0.5, Metallic=0.4); m.link(m.color(), 'Base Color'); finish(m)
m = M['glow'] = Mat('glow'); m.b.inputs['Base Color'].default_value = (0, 0, 0, 1); finish(m, (m.color(), 7.0), 0.4)
m = M['deck'] = Mat('deck', Metallic=0.1)
wet = m.noise(m.coords(), 0.9, 6); m.link(m.span(wet, 0.42, 0.56, 0.03, 0.45), 'Roughness'); m.link(m.shade(m.color(), m.span(wet, 0.42, 0.56, 0.5, 1.1)), 'Base Color'); m.bump(m.noise(m.coords(), 14, 5), 0.15, 0.02)
m = M['sky'] = Mat('sky'); c, _ = m.image('sky')
m.t.links.new(m.node('ShaderNodeEmission', {'Color': c, 'Strength': 1.0}).outputs[0], m.t.nodes['Material Output'].inputs[0])

load(M)
o = sheet('sky', -240, 240, -120, 120, 0, M['sky']); o.matrix_world = Matrix.Translation((0, 230, 22)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
for i, (x, y, z, ry, w) in enumerate([(-17, 3.2, -31, 0.35, 9), (18, 5, -31, -0.35, 9), (-20.6, 9.5, -36, 0.3, 11), (22.6, -1.5, -37, -0.4, 9)]):
    m = Mat(f'sign{i}'); c, _ = m.image(f'sign{i}')
    m.t.links.new(m.node('ShaderNodeEmission', {'Color': c, 'Strength': 2.6}).outputs[0], m.t.nodes['Material Output'].inputs[0])
    o = sheet('sign', -w / 2, w / 2, -w / 8, w / 8, 0, m)
    o.matrix_world = Matrix.Translation((x, -z, y)) @ Matrix.Rotation(ry, 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Translation((0, 0, 0.06))
sky((0.12, 0.06, 0.28), 0.8)
sun(0.7, (1, 0.45, 0.7), 8)
lamp((-14, 6, -20), (-10, 0, -46), 900, (1, 0.35, 0.75), 8)
lamp((14, 6, -20), (10, 0, -46), 900, (0.3, 0.7, 1), 8)
render(bounces=4)
