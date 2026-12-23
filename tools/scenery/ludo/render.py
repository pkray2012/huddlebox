"""Draws the Ludo scenery, and a mask for each seat's color. How to run it: ../blender.py

Writes <out>.png and <out>-seat0.png ... <out>-seat3.png.
"""
import os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from blender import *

M = {}


def simple(name, **k):
    m = M[name] = Mat(name, **k)
    m.link(m.color(), 'Base Color')
    return m


m = M['lacquer'] = Mat('lacquer', Roughness=0.3, Coat_Weight=0.7, Coat_Roughness=0.06)
k, h = m.grain(2.4, 'X', 0.5); m.link(m.shade(m.color(), k), 'Base Color'); m.bump(h, 0.05, 0.02)
m = M['ivory'] = Mat('ivory', Roughness=0.3, Coat_Weight=0.4, Coat_Roughness=0.1, Subsurface_Weight=0.1, Subsurface_Scale=0.08)
n = m.noise(m.coords(), 5, 8); m.link(m.shade(m.color(), m.span(n, 0.3, 0.7, 0.93, 1.03)), 'Base Color')
for i in range(4):
    m = M[f'seat{i}'] = Mat(f'seat{i}', Roughness=0.32, Coat_Weight=0.5, Coat_Roughness=0.08)
    n = m.noise(m.coords(), 6, 8); m.link(m.shade(m.color(), m.span(n, 0.3, 0.7, 0.92, 1.04)), 'Base Color')
simple('grout', Roughness=0.8)
simple('gold', Metallic=0.9, Roughness=0.24)
m = simple('brass', Metallic=0.95, Roughness=0.26); m.bump(m.noise(m.coords(), 9, 6), 0.08, 0.03)
simple('oil', Roughness=0.03, Coat_Weight=1)
m = M['flame'] = Mat('flame'); m.b.inputs['Emission Color'].default_value = (1, 0.36, 0.04, 1); m.b.inputs['Emission Strength'].default_value = 5
m = simple('petal', Roughness=0.7, Subsurface_Weight=0.25, Subsurface_Scale=0.06)
rand = m.node('ShaderNodeObjectInfo').outputs['Random']; m.link(m.shade(m.color(), m.span(rand, 0, 1, 0.75, 1.1)), 'Base Color')

m = M['cloth'] = Mat('cloth', Roughness=0.75, Sheen_Weight=0.5, Sheen_Roughness=0.4)
color, _ = m.image('cloth'); thread, _ = m.image('thread')
v = m.coords()
weave = m.math('MULTIPLY', m.node('ShaderNodeTexWave', {'Vector': v, 'Scale': 9}, bands_direction='X').outputs[1], m.node('ShaderNodeTexWave', {'Vector': v, 'Scale': 9}, bands_direction='Y').outputs[1])
folds = m.noise(v, 0.35, 3)
m.link(m.shade(color, m.span(folds, 0.3, 0.7, 0.75, 1.1)), 'Base Color'); m.link(m.math('MULTIPLY', thread, 0.75), 'Metallic'); m.link(m.span(thread, 0, 1, 0.8, 0.35), 'Roughness')
m.bump(m.math('ADD', m.math('MULTIPLY', weave, 0.25), m.math('ADD', m.math('MULTIPLY', thread, 1.2), m.math('MULTIPLY', folds, 6))), 0.5, 0.04)

load(M)
sheet('cloth', -23, 23, -23, 23, -0.82, M['cloth'])
sun(4.1, (1, 0.91, 0.78), 4)
sky((0.95, 0.86, 0.86), 0.46)
for x, z in ((-9.8, -5.8), (11.5, -5.8), (-10.5, 0.8), (10.4, 7.5)):
    l = bpy.data.lights.new('flame', 'POINT'); l.energy = 26; l.color = (1, 0.5, 0.16); l.shadow_soft_size = 0.15; link('flame', l, (x, 0.6, z))

if 'masks' not in sys.argv: render()

# Masks: the seat white, everything else black.
def flat(name, v):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    e = t.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (v, v, v, 1)
    t.links.new(e.outputs[0], t.nodes.new('ShaderNodeOutputMaterial').inputs[0]); return m


black, white = flat('black', 0), flat('white', 1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0
import blender
blender.samples = 24
names = {o.data: o.data.materials[0].name for o in scene.objects if o.type == 'MESH'}
for i in range(4):
    for me, name in names.items(): me.materials[0] = white if name == f'seat{i}' else black
    render(path=out.replace('.png', f'-seat{i}.png'), bounces=0, view='Raw')
