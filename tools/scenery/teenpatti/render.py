"""Draws the Teen Patti scenery. How to run it: ../blender.py"""
import os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from blender import *

M = {}


def simple(name, **k):
    m = M[name] = Mat(name, **k)
    m.link(m.color(), 'Base Color')
    return m


m = simple('leather', Roughness=0.34, Coat_Weight=0.35, Coat_Roughness=0.2)
m.bump(m.math('ADD', m.node('ShaderNodeTexVoronoi', {'Vector': m.coords(), 'Scale': 16}).outputs[0], m.math('MULTIPLY', m.noise(m.coords(), 2, 3), 1.5)), 0.22, 0.025)
m = simple('wood', Roughness=0.25, Coat_Weight=0.8, Coat_Roughness=0.05)
k, h = m.grain(1.6, 'X', 0.5, 10); m.link(m.shade(m.color(), k), 'Base Color'); m.bump(h, 0.06, 0.02)
simple('gold', Metallic=0.95, Roughness=0.2)
simple('thread', Roughness=0.7)
m = simple('velvet', Roughness=0.7, Sheen_Weight=1, Sheen_Roughness=0.3); m.b.inputs['Sheen Tint'].default_value = (1, 0.45, 0.55, 1)
m.link(m.shade(m.color(), m.span(m.noise(m.coords(), 1.8, 4), 0.3, 0.7, 0.75, 1.15)), 'Base Color')

m = M['felt'] = Mat('felt', Roughness=0.95, Sheen_Weight=0.35, Sheen_Roughness=0.5); m.b.inputs['Sheen Tint'].default_value = (0.5, 1, 0.75, 1)
c, _ = m.image('felt'); v = m.coords(); fuzz = m.noise(v, 45, 4, 0.8)
m.link(m.shade(c, m.math('MULTIPLY', m.span(fuzz, 0.3, 0.7, 0.86, 1.1), m.span(m.noise(v, 0.7, 4), 0.3, 0.7, 0.92, 1.06))), 'Base Color'); m.bump(fuzz, 0.25, 0.012)
m = M['carpet'] = Mat('carpet', Roughness=1, Sheen_Weight=0.4)
uv = m.node('ShaderNodeMapping', {'Vector': m.node('ShaderNodeUVMap', uv_map='uv').outputs[0], 'Scale': (6, 4.8, 1)}).outputs[0]
c, _ = m.image('carpet'); m.t.links.new(uv, c.node.inputs['Vector'])
fuzz = m.noise(m.coords(), 26, 4, 0.8); m.link(m.shade(c, m.span(fuzz, 0.3, 0.7, 0.6, 1.2)), 'Base Color'); m.bump(fuzz, 0.6, 0.05)

load(M)
sheet('carpet', -25, 25, -20, 20, -3, M['carpet'])
n = 256
ring = [(math.cos(i / n * math.tau), math.sin(i / n * math.tau)) for i in range(n)]
pos = np.array([[0, 0, 0]] + [[x * 6.56, y * 4.16, 0] for x, y in ring], np.float32)
uv = np.array([[.5, .5]] + [[.5 + x * 6.56 / 13, .5 + y * 4.16 / 8.2] for x, y in ring], np.float32)
place(mesh('felt', pos, np.array([k for i in range(n) for k in (0, i + 1, (i + 1) % n + 1)], np.int32), M['felt'].m, uv=uv))
sun(2.0, (1, 0.86, 0.66), 5)
sky((0.55, 0.3, 0.38), 0.22)
lamp((0, 11, -1), (0, 0, 0), 900, (1, 0.82, 0.6), 4.5, 120)
render()
