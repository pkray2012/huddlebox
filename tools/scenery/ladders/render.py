"""Draws the Snakes & Ladders scenery. How to run it: ../blender.py"""
import math, os, random, sys
import numpy as np
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from blender import *

rnd = random.Random(4)


def materials():
    M = {}
    m = M['tile'] = Mat('tile', Roughness=0.32, Coat_Weight=0.35, Coat_Roughness=0.12)
    v = m.coords(); n = m.noise(v, 7, 8)
    m.link(m.shade(m.color(), m.span(n, 0.3, 0.7, 0.86, 1.08)), 'Base Color')
    m.link(m.span(n, 0.3, 0.7, 0.26, 0.42), 'Roughness'); m.bump(m.noise(v, 26, 4), 0.10, 0.02)
    m = M['gold'] = Mat('gold', Metallic=0.35, Roughness=0.25, Coat_Weight=0.5)
    m.link(m.color(), 'Base Color'); m.bump(m.noise(m.coords(), 18, 4), 0.12, 0.02)
    m = M['brass'] = Mat('brass', Metallic=0.6, Roughness=0.25); m.link(m.color(), 'Base Color')
    m = M['grout'] = Mat('grout', Roughness=0.9); m.link(m.color(), 'Base Color')

    for name, c, grain in (('trim', 0.35, (1, 1, 1)), ('wood', 0.25, (1, 1, 1))):
        m = M[name] = Mat(name, Roughness=0.42, Coat_Weight=c, Coat_Roughness=0.2)
        n = m.noise(m.coords((5, 5, 5)), 2.2, 10, 0.72)
        w = m.node('ShaderNodeTexWave', {'Vector': m.coords(), 'Scale': 3.2, 'Distortion': 9, 'Detail': 4, 'Detail Scale': 1.6}).outputs[1]
        k = m.node('ShaderNodeMath', {0: m.span(w, 0, 1, 0.62, 1.12), 1: m.span(n, 0.3, 0.7, 0.8, 1.15)}, operation='MULTIPLY').outputs[0]
        m.link(m.shade(m.color(), k), 'Base Color'); m.bump(w, 0.18, 0.02)

    m = M['rope'] = Mat('rope', Roughness=0.85); m.link(m.color(), 'Base Color'); m.bump(m.noise(m.coords(), 90, 2), 0.6, 0.01)

    for name, scale in (('stone', 1.6), ('rock', 1.1)):
        m = M[name] = Mat(name, Roughness=0.85)
        v = m.coords(); big = m.noise(v, scale, 9, 0.62); fine = m.noise(v, 22, 6, 0.7)
        moss = m.node('ShaderNodeSeparateXYZ', {0: m.node('ShaderNodeNewGeometry').outputs['Normal']}).outputs[2]
        base = m.shade(m.color(), m.span(big, 0.3, 0.7, 0.5, 1.15))
        k = m.node('ShaderNodeMath', {0: m.span(moss, 0.2, 0.9, 0, 1), 1: m.span(big, 0.50, 0.62, 0, 0.85)}, operation='MULTIPLY').outputs[0]
        m.link(m.mix(k, base, (0.09, 0.20, 0.03, 1)), 'Base Color')
        h = m.node('ShaderNodeMath', {0: big, 1: m.span(fine, 0, 1, 0, 0.35)}, operation='ADD').outputs[0]
        m.bump(h, 0.7, 0.09)

    # Snake skin: small overlapping scales in the length of the body.
    for name in ('snake', 'skin'):
        m = M[name] = Mat(name, Roughness=0.3, Coat_Weight=0.6, Coat_Roughness=0.08, Subsurface_Weight=0.08, Subsurface_Scale=0.05)
        if name == 'snake':
            uv = m.node('ShaderNodeUVMap', uv_map='uv').outputs[0]
            v = m.node('ShaderNodeMapping', {'Vector': uv, 'Scale': (17, 20, 1)}).outputs[0]
        else:
            v = m.coords((17, 17, 17))
        cell = m.node('ShaderNodeTexVoronoi', {'Vector': v, 'Scale': 1, 'Randomness': 0.25}, feature='F1').outputs[0]
        m.link(m.shade(m.color(), m.span(cell, 0.25, 0.7, 1.06, 0.62)), 'Base Color')
        m.bump(m.span(cell, 0.1, 0.7, 1, 0), 0.45, 0.02)
    m = M['eyes'] = Mat('eyes', Roughness=0.05, Coat_Weight=1); m.link(m.color(), 'Base Color')

    for name, through in (('leaf', 0.32), ('petal', 0.35), ('grass', 0.4)):
        m = M[name] = Mat(name, Roughness=0.38 if name == 'leaf' else 0.6)
        n = m.noise(m.coords(), 3.5, 5)
        rand = m.node('ShaderNodeObjectInfo').outputs['Random']
        k = m.node('ShaderNodeMath', {0: m.span(n, 0.3, 0.7, 0.75, 1.15), 1: m.span(rand, 0, 1, 0.75, 1.2)}, operation='MULTIPLY').outputs[0]
        c = m.shade(m.color(), k); m.link(c, 'Base Color')
        tr = m.node('ShaderNodeBsdfTranslucent', {'Color': c})
        mix = m.node('ShaderNodeMixShader', {0: through, 1: m.b.outputs[0], 2: tr.outputs[0]})
        m.t.links.new(mix.outputs[0], m.t.nodes['Material Output'].inputs[0])
    m = M['heart'] = Mat('heart', Roughness=0.7); m.link(m.color(), 'Base Color')

    m = M['soil'] = Mat('soil', Roughness=0.95)
    n = m.noise(m.coords(), 1.2, 10, 0.7)
    m.link(m.mix(m.span(n, 0.35, 0.65, 0, 1), (0.035, 0.05, 0.012, 1), (0.05, 0.12, 0.02, 1)), 'Base Color'); m.bump(n, 1, 0.2)

    m = M['decals'] = Mat('decals', Roughness=0.4)
    color, alpha = m.image('decals')
    m.link(color, 'Base Color'); m.link(alpha, 'Alpha')
    return M


M = materials()
load(M)
sheet('decals', -5, 5, -5, 5, 0.0015, M['decals'])
sheet('soil', -24, 24, -16, 22, -0.62, M['soil'])


def tuft(seed):
    """A handful of grass blades."""
    r = random.Random(seed); pos, idx, col = [], [], []
    for _ in range(16):
        a, h, w, lean = r.random() * 6.283, 0.16 + r.random() * 0.26, 0.010 + r.random() * 0.010, 0.05 + r.random() * 0.2
        x, y, dx, dy = (r.random() - .5) * .34, (r.random() - .5) * .34, math.cos(a), math.sin(a)
        tone = r.random(); base = np.array([0.03 + tone * .05, 0.11 + tone * .10, 0.012]); tip = np.array([0.18 + tone * .16, 0.40 + tone * .16, 0.05])
        for i in range(6):
            k = i / 5; ww = w * (1 - k) ** 0.7
            px, py, pz = x + dx * lean * k * k, y + dy * lean * k * k, h * k * (1 - .15 * k)
            pos += [[px - dy * ww, py + dx * ww, pz], [px + dy * ww, py - dx * ww, pz]]; col += [base + (tip - base) * k] * 2
            if i: q = len(pos) - 4; idx += [q, q + 1, q + 2, q + 2, q + 1, q + 3]
    return mesh('grass', np.array(pos, np.float32), np.array(idx, np.int32), M['grass'].m, col=np.array(col, np.float32))


tufts = [tuft(i) for i in range(6)]
for _ in range(15000):
    x, y = rnd.uniform(-15, 17), rnd.uniform(-9, 15)
    if abs(x) < 5.6 and abs(y) < 5.6 or math.hypot(x + 6.75, y + 1.9) < 1.25: continue
    if -6.8 < x < -5.6 and -5.2 < y < -3.8: continue
    place(rnd.choice(tufts), Matrix.Translation((x, y, -0.63)) @ Matrix.Rotation(rnd.random() * 6.283, 4, 'Z') @ Matrix.Scale(rnd.uniform(.7, 1.25), 4))

sun(4.6, (1, 0.93, 0.78))
sky((0.62, 0.82, 1), 0.75)
render()
