"""Draws the Chess scenery. How to run it: ../blender.py"""
import os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from blender import *

M = {}


def simple(name, **k):
    m = M[name] = Mat(name, **k)
    m.link(m.color(), 'Base Color')
    return m


for name, scale, rough, coat, dark, wild in (('table', 0.42, 0.42, 0.25, 0.7, 16), ('walnut', 2.0, 0.32, 0.6, 0.55, 9)):
    m = simple(name, Roughness=rough, Coat_Weight=coat, Coat_Roughness=0.1)
    k, h = m.grain(scale, 'X', dark, wild); m.link(m.shade(m.color(), k), 'Base Color'); m.bump(h, 0.10, 0.02)
for name, vein, veined in (('light', (0.42, 0.30, 0.17, 1), 0.55), ('dark', (0.62, 0.36, 0.2, 1), 0.5)):
    m = simple(name, Roughness=0.16, Coat_Weight=0.3, Coat_Roughness=0.04)
    v = m.coords((1, 1.6, 1)); warp = m.noise(v, 1.3, 9, 0.62)
    line = m.math('ABSOLUTE', m.math('SUBTRACT', warp, 0.5))
    fine = m.math('ABSOLUTE', m.math('SUBTRACT', m.noise(v, 3.7, 7, 0.6), 0.5))
    k = m.math('MAXIMUM', m.span(line, 0, 0.022, veined, 0), m.span(fine, 0, 0.012, veined * 0.5, 0))
    m.link(m.mix(k, m.shade(m.color(), m.span(m.noise(v, 2, 6), 0.3, 0.7, 0.82, 1.08)), vein), 'Base Color')
simple('brass', Metallic=0.95, Roughness=0.22)
m = simple('velvet', Roughness=0.95, Sheen_Weight=1, Sheen_Roughness=0.35); m.bump(m.noise(m.coords(), 60, 3), 0.25, 0.01)
simple('china', Roughness=0.08, Coat_Weight=1)
simple('tea', Roughness=0.02, Coat_Weight=1)
m = simple('leather', Roughness=0.5); m.bump(m.node('ShaderNodeTexVoronoi', {'Vector': m.coords(), 'Scale': 34}).outputs[0], 0.35, 0.02)
m = simple('pages', Roughness=0.9); m.link(m.shade(m.color(), m.span(m.noise(m.coords((0.2, 0.2, 60)), 1, 2), 0.3, 0.7, 0.6, 1.05)), 'Base Color')
m = M['marks'] = Mat('marks', Roughness=0.3); c, a = m.image('marks'); m.link(c, 'Base Color'); m.link(a, 'Alpha')

load(M)
sheet('marks', -4.55, 4.55, -4.55, 4.55, 0.0145, M['marks'])
sun(3.6, (1, 0.80, 0.58), 5)
sky((0.55, 0.46, 0.5), 0.32)
lamp((-7, 11, -3), (0, 0, 0), 420, (1, 0.72, 0.42), 2.4)
lamp((7, 6, -9), (1, 0, 0), 160, (0.62, 0.74, 1), 4)
render(exposure=0.35)
