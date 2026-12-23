"""Draws the racing games' art, one picture per shot in scene.js: <out>-<shot>.png. How to run it: ../blender.py

ONLY=palm0,crowd draws just those.
"""
import os, sys
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from blender import *

from PIL import Image


def haze(path, color=(240, 138, 120), top=0.44, bottom=0.645, most=0.62):
    """Fades the foot of the picture into Highway Rush's fog (HAZE in its world.js), and hides all below the horizon."""
    im = Image.open(path).convert('RGB'); w, h = im.size
    k = [min(1, max(0, (y / h - top) / (bottom - top))) for y in range(h)]
    mask = Image.new('L', (1, h)); mask.putdata([255 if v >= 1 else round(255 * (most * v ** 1.6 + (1 - most) * v ** 10)) for v in k])
    im.paste(Image.new('RGB', im.size, color), (0, 0), mask.resize(im.size)); im.save(path)


class Named(dict):
    """front2-wall is drawn like wall."""
    def __missing__(self, k): return self[k.split('-', 1)[1]]


M = Named()


def mat(name, bumpy=0, scale=10, **inputs):
    m = M[name] = Mat(name, **inputs); m.link(m.color(), 'Base Color')
    if bumpy: m.bump(m.noise(m.coords(), scale, 7, 0.65), bumpy, 0.05)
    return m


m = mat('wall', 0.35, 5, Roughness=0.85); m.link(m.shade(m.color(), m.span(m.noise(m.coords((1.5, 1, 0.35)), 0.9, 8), 0.3, 0.7, 0.72, 1.08)), 'Base Color')
mat('trim', Roughness=0.45, Metallic=0.2); mat('cloth', Roughness=0.9); mat('dark', Roughness=0.4)
m = mat('leaf', 0.6, 12, Roughness=0.7)
m = mat('room'); m.link(m.shade(m.color(), m.span(m.noise(m.coords(), 0.8, 3), 0.3, 0.7, 0.45, 1.25)), 'Emission Color'); m.b.inputs['Emission Strength'].default_value = 1.05
m = mat('neon'); m.link(m.color(), 'Emission Color'); m.b.inputs['Emission Strength'].default_value = 3
for name, k in (('glass', 0.16), ('mirror', 0.42)):  # part mirror, part window
    m = M[name] = Mat(name)
    shine = m.node('ShaderNodeBsdfGlossy', {'Color': (0.9, 0.86, 1, 1), 'Roughness': 0.04}).outputs[0]
    m.t.links.new(m.node('ShaderNodeMixShader', {0: k, 1: m.node('ShaderNodeBsdfTransparent', {'Color': (0.86, 0.9, 1, 1)}).outputs[0], 2: shine}).outputs[0], m.t.nodes['Material Output'].inputs[0])
m = mat('brick', Roughness=0.9)
flat = m.node('ShaderNodeMapping', {'Vector': m.node('ShaderNodeTexCoord').outputs['Object'], 'Rotation': (math.pi / 2, 0, 0)}).outputs[0]
wall = m.node('ShaderNodeTexBrick', {'Vector': flat, 'Scale': 1.0, 'Color1': (0.42, 0.13, 0.07, 1), 'Color2': (0.27, 0.075, 0.045, 1), 'Mortar': (0.36, 0.29, 0.25, 1), 'Mortar Size': 0.012, 'Brick Width': 0.25, 'Row Height': 0.0875})
m.link(m.shade(wall.outputs[0], m.span(m.noise(m.coords(), 0.8, 7), 0.3, 0.7, 0.7, 1.2)), 'Base Color'); m.bump(m.math('SUBTRACT', 1, wall.outputs[1]), 0.7, 0.03)
mat('trunk', 0.9, 14, Roughness=0.95)
m = mat('frond', Roughness=0.4, Coat_Weight=0.2)
mat('step', 0.2, 6, Roughness=0.8); mat('seat', Roughness=0.4); mat('skin', Roughness=0.55, Subsurface_Weight=0.15, Subsurface_Scale=0.05); mat('hair', 0.5, 40, Roughness=0.6); mat('shirt', 0.25, 25, Roughness=0.85)
HAZE = ((0.95, 0.42, 0.3), 330, 1300, 0.22, 0.9)
m = mat('hill', 0.8, 0.02, Roughness=1.0); m.link(m.shade(m.color(), m.span(m.noise(m.coords(), 0.02, 9), 0.3, 0.7, 0.6, 1.2)), 'Base Color'); m.finish(None, HAZE)
m = mat('tower', Roughness=0.35, Metallic=0.2); m.finish(m.windows(0.8, 0.5, 1.6, (1, 0.62, 0.26, 1), (0.6, 0.75, 1, 1)), HAZE)
m = mat('sea', 1.0, 0.25, Roughness=0.18); m.b.inputs['Base Color'].default_value = (0.1, 0.09, 0.25, 1); m.t.links.remove(m.b.inputs['Base Color'].links[0]); m.finish(None, ((1, 0.5, 0.33), 330, 1500, 0.0, 0.9))

load(M)
only = [s for s in os.environ.get('ONLY', '').split(',') if s]
parts = list(scene.collection.objects)
for name, shot in info['shots'].items():
    if only and name not in only: continue
    for o in list(scene.collection.objects):
        if o not in parts: bpy.data.objects.remove(o)
    for o in parts: o.hide_render = not o.name.startswith(name + '-')
    scene.camera = None
    r = scene.render; r.film_transparent = shot.get('clear', False); r.image_settings.color_mode = 'RGBA' if r.film_transparent else 'RGB'
    w, h = shot['size']; info['camera'].update(tall=h / w, most=w, roomy=1, shift=0)
    if name == 'coast':
        info['camera'].update({'from': [0, 6, 0], 'to': [0, 6, -10], 'fov': shot['fov'], 'shift': shot['shift']})
        behind('coast-sky'); sky((0.75, 0.42, 0.5), 0.8); info['sun'] = [-60, 60, -300]; sun(3.2, (1, 0.62, 0.36), 3)
        lamp((0, 260, 200), (0, 0, -500), 900000, (0.9, 0.5, 0.8), 400)
    else:
        x0, y0, x1, y1 = shot['box']; mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        cam = bpy.data.cameras.new(name); cam.type = 'ORTHO'; cam.sensor_fit = 'HORIZONTAL'; cam.ortho_scale = x1 - x0; cam.clip_end = 500
        t = shot.get('tilt', 0) # looking down on the rows
        eye = (mx, my + 60 * math.sin(t), 60 * math.cos(t)) if t else (mx, my, 60)
        look = (mx, my, 0)
        if t: eye, look = (mx, 5.4 + 60 * math.sin(t), -4 + 60 * math.cos(t)), (mx, 5.4, -4)
        scene.camera = link(name, cam, eye, look)
        if name.startswith('front'):
            sky((0.7, 0.45, 0.62), 0.42); info['sun'] = [-9, 10, 14]; sun(2.6, (1, 0.72, 0.52), 3); lamp((mx - 40, 30, 60), (mx, my, 0), 9000, (1, 0.5, 0.5), 50)
        elif name.startswith('palm'):
            sky((0.8, 0.55, 0.65), 0.9); info['sun'] = [-7, 9, 6]; sun(3.6, (1, 0.72, 0.45), 2); lamp((6, 6, -14), (0, 6, 0), 1500, (1, 0.45, 0.35), 10)
        else:
            sky((0.4, 0.36, 0.8), 0.7); info['sun'] = [6, 14, 12]; sun(3.2, (0.92, 0.94, 1), 4); lamp((-6, 14, 14), (8, 5, 0), 1400, (1, 0.45, 0.8), 8)
    path = out.replace('.png', f'-{name}.png'); render(path=path, bounces=6)
    if name == 'coast': haze(path)
