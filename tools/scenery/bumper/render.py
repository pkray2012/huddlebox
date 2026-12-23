"""Draws the Bumper Brawl scenery: the carnival in the clouds, and <out>-floor.png, the arena floor from above.

How to run it: ../blender.py
"""
import os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from blender import *

M = {}


def simple(name, bumpy=0, scale=10, **inputs):
    m = M[name] = Mat(name, **inputs); m.link(m.color(), 'Base Color')
    if bumpy: m.bump(m.noise(m.coords(), scale, 6), bumpy, 0.1)
    return m


simple('white', Roughness=0.3, Coat_Weight=0.4)
simple('gloss', Roughness=0.25, Coat_Weight=0.6)
simple('gold', Roughness=0.25, Metallic=1.0)
simple('cloth', 0.12, 9, Roughness=0.75, Sheen_Weight=0.4)
simple('wood', 0.4, 8, Roughness=0.7)
simple('leaf', 0.9, 7, Roughness=0.7)
m = simple('rock', 0.9, 1.6, Roughness=0.9); m.link(m.shade(m.color(), m.span(m.noise(m.coords((1, 1, 2.5)), 1.1), 0.3, 0.7, 0.45, 1.3)), 'Base Color')
m = simple('lawn', 0.7, 9, Roughness=0.9); m.link(m.shade(m.color(), m.span(m.noise(m.coords(), 1.8), 0.3, 0.7, 0.6, 1.2)), 'Base Color')
m = M['bulb'] = Mat('bulb'); m.link(m.color(), 'Emission Color'); m.b.inputs['Emission Strength'].default_value = 5

load(M)
behind('clouds')
sky((0.5, 0.42, 0.85), 0.75)
sun(4.2, (1, 0.72, 0.5), 4)
lamp((-40, 8, -70), (0, -20, -30), 9000, (1, 0.4, 0.62), 40)
render(exposure=-0.1, bounces=6)

# The arena floor, straight from above, lit so its edges and studs stand out.
for o in list(scene.collection.objects): bpy.data.objects.remove(o)
m = Mat('floor', Coat_Weight=0.25, Coat_Roughness=0.3)
c, _ = m.image('floor'); h, _ = m.image('height')
wear = m.noise(m.coords(), 5, 9, 0.68); streak = m.noise(m.coords((1.2, 9, 1)), 3, 6, 0.7)
m.link(m.shade(c, m.math('MULTIPLY', m.span(wear, 0.3, 0.7, 0.8, 1.08), m.span(streak, 0.3, 0.7, 0.93, 1.05))), 'Base Color')
m.link(m.span(wear, 0.35, 0.65, 0.55, 0.32), 'Roughness')
m.bump(m.math('ADD', h, m.math('MULTIPLY', wear, 0.05)), 0.8, 0.012)
sheet('floor', -1, 1, -1, 1, 0, m)
sky((0.8, 0.8, 1), 0.55)
sun(3.0, (1, 0.9, 0.78), 5)
cam = bpy.data.cameras.new('above'); cam.type = 'ORTHO'; cam.ortho_scale = 2
scene.camera = link('above', cam, (0, 5, 0), (0, 0, 0)); scene.camera.rotation_euler = (0, 0, 0)
info['camera'].update(tall=1, most=2048)
render(path=out.replace('.png', '-floor.png'), bounces=3)
