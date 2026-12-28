"""Draws the cricket stadium with Blender (pip install bpy pillow).

python tools/scenery/cricket/render.py <pitch|field> <out.png> [width] [samples]

Unlike the board games this scene is built right here. The cameras and the light come
from public/games/cricket/view.js. The game has y up and Blender has z up, so
(x, y, z) becomes (x, -z, y).
"""
import json, math, os, random, re, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

which, out = sys.argv[1], sys.argv[2]
width = int(sys.argv[3]) if len(sys.argv) > 3 else 2560
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 96
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..')
source = open(os.path.join(root, 'public/games/cricket/view.js')).read()
view = json.loads(re.search(r'VIEWS = (\{.*?\n\});', source, re.S)[1])[which]
sun_from = json.loads(re.search(r'SUN = (\[.*?\]);', source)[1])
near = which == 'pitch'

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(11)
CY, ROPE = 10, 38            # middle of the ground (Blender y) and distance to the rope
v3 = lambda a: Vector((a[0], -a[2], a[1]))


# ---- Materials ----------------------------------------------------------------

class Mat:
    """A small helper around Blender's shader nodes."""

    def __init__(self, name, color=None, **inputs):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.b = self.t.nodes['Principled BSDF']
        if color: self.b.inputs['Base Color'].default_value = rgb(color)
        for k, v in inputs.items():
            self.b.inputs[k.replace('_', ' ')].default_value = v

    def node(self, kind, _in=None, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items(): setattr(n, k, v)
        for k, v in (_in or {}).items():
            if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, n.inputs[k])
            else: n.inputs[k].default_value = v
        return n

    def link(self, a, to): self.t.links.new(a, self.b.inputs[to])
    def pos(self, scale=(1, 1, 1)): return self.node('ShaderNodeMapping', {'Vector': self.node('ShaderNodeNewGeometry').outputs['Position'], 'Scale': scale}).outputs[0]
    def noise(self, vec, scale, detail=6, rough=0.6): return self.node('ShaderNodeTexNoise', {'Vector': vec, 'Scale': scale, 'Detail': detail, 'Roughness': rough}).outputs[0]
    def span(self, v, a, b, lo, hi): return self.node('ShaderNodeMapRange', {'Value': v, 'From Min': a, 'From Max': b, 'To Min': lo, 'To Max': hi}).outputs[0]
    def math(self, op, a, b=0.0): return self.node('ShaderNodeMath', {0: a, 1: b}, operation=op).outputs[0]

    def mix(self, k, a, b):
        n = self.t.nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'
        for i, v in ((0, k), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v
        return n.outputs[2]

    def bump(self, height, strength, distance):
        self.link(self.node('ShaderNodeBump', {'Height': height, 'Strength': strength, 'Distance': distance}).outputs[0], 'Normal')

    def random_color(self, colors):
        ramp = self.node('ShaderNodeValToRGB', {0: self.node('ShaderNodeObjectInfo').outputs['Random']})
        e = ramp.color_ramp; e.interpolation = 'CONSTANT'
        while len(e.elements) < len(colors): e.elements.new(0.5)
        for i, c in enumerate(colors): e.elements[i].position = i / len(colors); e.elements[i].color = rgb(c)
        self.link(ramp.outputs[0], 'Base Color')


def rgb(h):
    lin = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (*(lin(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)), 1)


def glow(name, color, power): return Mat(name, '#000000', Emission_Color=rgb(color), Emission_Strength=power).m


# ---- Geometry -------------------------------------------------------------------

def mesh(name, pos, faces, mat, smooth=False, uv=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, p)) for p in pos], [], [tuple(f) for f in faces])
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if uv:
        layer = me.uv_layers.new(name='uv')
        for loop in me.loops: layer.data[loop.index].uv = uv[loop.vertex_index]
    me.materials.append(mat)
    me.update()
    return me


def place(me, matrix=None):
    o = bpy.data.objects.new(me.name, me)
    if matrix is not None: o.matrix_world = matrix
    scene.collection.objects.link(o)
    return o


def box(w, d, h, mat, at=(0, 0, 0), turn=0.0):
    p = [(x * w / 2, y * d / 2, z * h) for z in (0, 1) for y in (-1, 1) for x in (-1, 1)]
    return place(mesh('box', p, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], mat), Matrix.Translation(at) @ Matrix.Rotation(turn, 4, 'Z'))


def flat(x0, x1, y0, y1, z, mat): return place(mesh('flat', [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [(0, 1, 2, 3)], mat))


def ring(profile, a0, a1, mat, steps=200, smooth=False):
    """Sweeps a line of (radius, height) points around the ground. Angle 0 is +x, 90 is behind the bowler."""
    pos, faces, w = [], [], len(profile)
    for i in range(steps + 1):
        a = math.radians(a0 + (a1 - a0) * i / steps)
        for r, h in profile: pos.append((math.cos(a) * r, CY + math.sin(a) * r, h))
        if i:
            for j in range(w - 1): q = i * w + j; faces.append((q - w, q, q + 1, q - w + 1))
    return place(mesh('ring', pos, faces, mat, smooth))


def ball(r, at, seg=10, rings=7, scale=(1, 1, 1)):
    pos, faces = [], []
    for i in range(rings + 1):
        for j in range(seg):
            a, b = math.pi * i / rings, 2 * math.pi * j / seg
            pos.append((at[0] + math.sin(a) * math.cos(b) * r * scale[0], at[1] + math.sin(a) * math.sin(b) * r * scale[1], at[2] + math.cos(a) * r * scale[2]))
            if i: q = (i - 1) * seg; faces.append((q + j, q + seg + j, q + seg + (j + 1) % seg, q + (j + 1) % seg))
    return pos, faces


def join(*parts):
    pos, faces = [], []
    for p, f in parts: faces += [tuple(i + len(pos) for i in q) for q in f]; pos += p
    return pos, faces


# ---- The ground -------------------------------------------------------------------

m = Mat('grass', Roughness=0.8, Sheen_Weight=0.25)
p = m.pos(); sep = m.node('ShaderNodeSeparateXYZ', {0: p})
# Mown stripes along the pitch, crossed by lighter ones.
sx = m.span(m.math('SINE', m.math('MULTIPLY', sep.outputs[0], math.pi / 4.2)), -0.12, 0.12, 0, 1)
sy = m.span(m.math('SINE', m.math('MULTIPLY', sep.outputs[1], math.pi / 4.2)), -0.12, 0.12, 0, 1)
stripe = m.math('ADD', m.math('MULTIPLY', sx, 0.68), m.math('MULTIPLY', sy, 0.32))
base = m.mix(stripe, rgb('#36781f' if near else '#3d8426'), rgb('#62a934' if near else '#6db53a'))
fine = m.noise(p, 9, 8, 0.75); wide = m.noise(p, 0.16, 5)
base = m.mix(m.span(fine, 0.35, 0.7, 0.0, 0.45), base, rgb('#2c6a1c'))
m.link(m.mix(m.span(wide, 0.4, 0.75, 0, 0.35), base, rgb('#93bb48')), 'Base Color')
m.bump(m.noise(p, 34, 4, 0.8), 0.9, 0.03)
place(mesh('ground', *(lambda n, q: ([(math.cos(i / n * math.tau) * q, CY + math.sin(i / n * math.tau) * q, 0) for i in range(n)], [tuple(range(n))]))(256, 43.7), m.m))
outside = Mat('outside', Roughness=0.95); p = outside.pos()
outside.link(outside.mix(outside.span(outside.noise(p, 0.09, 7), 0.42, 0.6, 0, 1), rgb('#4a4a6e'), rgb('#3f6b45')), 'Base Color')
flat(-420, 420, -90, 440, -0.05, outside.m)

clay = Mat('clay', Roughness=0.88)
p = clay.pos(); n = clay.noise(p, 1.1, 10, 0.68); streak = clay.noise(clay.pos((7, 0.35, 1)), 1.0, 6); crack = clay.node('ShaderNodeTexVoronoi', {'Vector': p, 'Scale': 5.5}, feature='DISTANCE_TO_EDGE').outputs[0]
c = clay.mix(clay.span(n, 0.3, 0.7, 0, 1), rgb('#b98d58'), rgb('#dcbb85'))
c = clay.mix(clay.span(streak, 0.45, 0.75, 0, 0.5), c, rgb('#a87a48'))
far = clay.node('ShaderNodeSeparateXYZ', {0: p}).outputs[1]
for end in (1.2, 18.9):  # scuffed earth where batters stand and bowlers land
    d = clay.math('ABSOLUTE', clay.math('SUBTRACT', far, end))
    c = clay.mix(clay.math('MULTIPLY', clay.span(d, 0.2, 1.5, 0.75, 0), clay.span(n, 0.35, 0.6, 0.3, 1)), c, rgb('#8a5f38'))
clay.link(clay.mix(clay.span(crack, 0, 0.018, 0.45, 0), c, rgb('#6f4b2a')), 'Base Color')
clay.bump(clay.math('ADD', n, clay.span(crack, 0, 0.03, -0.25, 0)), 0.5, 0.03)
grid = [(x, y) for y in np.linspace(-1.7, 21.8, 90) for x in np.linspace(-1.55, 1.55, 13)]
wob = lambda x, y: (x + (0.07 * math.sin(y * 5.1) + 0.05 * math.sin(y * 13.7)) * (abs(x) > 1.5), y, 0.012)
place(mesh('pitch', [wob(x, y) for x, y in grid], [(j * 13 + i, j * 13 + i + 1, j * 13 + i + 14, j * 13 + i + 13) for j in range(89) for i in range(12)], clay.m))
chalk = Mat('chalk', '#fbfaf3', Roughness=0.9)
k = chalk.noise(chalk.pos(), 24, 6, 0.8); chalk.link(chalk.span(k, 0.36, 0.44, 0.25, 0.96), 'Alpha'); chalk = chalk.m
for y0, s in ((0, 1), (20.12, -1)):
    flat(-1.32, 1.32, y0 - 0.025, y0 + 0.025, 0.017, chalk)                       # bowling crease
    e = y0 + s * 1.22; flat(-1.83, 1.83, e - 0.025, e + 0.025, 0.017, chalk)      # popping crease
    for x in (-1.32, 1.32): a, b = sorted((y0 - s * 1.0, e)); flat(x - 0.025, x + 0.025, a, b, 0.0172, chalk)

rope = Mat('rope', '#fff6e0', Roughness=0.7).m
ring([(ROPE + 0.2 + math.cos(a) * 0.17, 0.12 + math.sin(a) * 0.17) for a in np.linspace(0, 2 * math.pi, 13)], -95, 275, rope, 400, True)
# The small circle of white discs, 22 m out.
disc = mesh('disc', *ball(0.24, (0, 0, 0.02), 14, 6, (1, 1, 0.25)), Mat('disc', '#ffffff', Roughness=0.4).m, True)
for i in range(40):
    a = i / 40 * math.tau; place(disc, Matrix.Translation((math.cos(a) * 22, CY + math.sin(a) * 22, 0)))

# ---- Boards around the rope ------------------------------------------------------------
from PIL import Image, ImageDraw, ImageFont
fonts = os.path.join(root, 'public/fonts/baloo2.woff2')
ADS = [('SIXER SMASH', '#ff5a2a', '#ffffff'), ('HUDDLEBOX', '#142a86', '#ffd84a'), ('HOWZAT!', '#ffc928', '#5a1a0a'), ('2 OVERS', '#0a8f7a', '#ffffff'), ('HIT IT BIG', '#c81e63', '#ffffff'), ('HUDDLEBOX', '#f4f4ff', '#3a1f9a')]
sheet = Image.new('RGB', (6 * 1024, 128)); g = ImageDraw.Draw(sheet)
font = ImageFont.truetype(fonts, 112)
try: font.set_variation_by_axes([800])
except Exception: pass
for i, (t, bg, fg) in enumerate(ADS):
    g.rectangle((i * 1024, 0, i * 1024 + 1023, 128), fill=bg); g.text((i * 1024 + 512, 70), t, font=font, fill=fg, anchor='mm')
path = os.path.abspath(out) + '.ads.png'; sheet.save(path)
ads = Mat('ads', Roughness=0.35)
im = ads.node('ShaderNodeTexImage', {'Vector': ads.node('ShaderNodeUVMap', uv_map='uv').outputs[0]}); im.image = bpy.data.images.load(path)
ads.link(im.outputs[0], 'Base Color'); ads.link(im.outputs[0], 'Emission Color'); ads.b.inputs['Emission Strength'].default_value = 0.55
pos, faces, uv, N, R = [], [], [], 480, 41.2
for i in range(N + 1):
    a = math.radians(244 - (244 + 64) * i / N); u = i / N * 35 / 6   # reads left to right from the middle
    for h in (0.05, 1.15): pos.append((math.cos(a) * R, CY + math.sin(a) * R, h)); uv.append((u, 0 if h < 1 else 1))
    if i: q = i * 2; faces.append((q - 2, q, q + 1, q - 1))
place(mesh('ads', pos, faces, ads.m, uv=uv))
dark = Mat('dark', '#1b2140', Roughness=0.5).m
ring([(41.3, 0), (41.3, 1.2), (41.5, 1.2), (41.5, 0)], -64, 244, dark)

# ---- Stands ----------------------------------------------------------------------------
concrete = Mat('concrete', '#8a8ea6', Roughness=0.85).m
step = Mat('step', '#3c4470', Roughness=0.8).m
steel = Mat('steel', '#c3cbe2', Metallic=0.3, Roughness=0.4).m
skin = ['#f0c39c', '#c98d5e', '#a56a40', '#7c4a2a', '#d9a273', '#8f5a36']
shirts = ['#ff5a2a', '#ffd23f', '#2f7de0', '#ffffff', '#e0325a', '#26b36a', '#ff9d2e', '#7a3fe0', '#18bfd8', '#ffffff', '#2451c8', '#f2f2f2']
m = Mat('shirt', Roughness=0.8); m.random_color(shirts); shirt = m.m
m = Mat('skin', Roughness=0.6); m.random_color(skin); skin = m.m
seat = Mat('seat', '#27408f', Roughness=0.5).m


def person(up):
    """Someone in the crowd, looking along -y."""
    s = join(ball(0.21, (0, 0, 0.42), 10, 6, (1.05, 0.7, 1.55)), *([ball(0.075, (x * 0.3, -0.05, 0.98), 6, 5, (1, 1, 3.4)) for x in (-1, 1)] if up else [ball(0.08, (x * 0.24, -0.08, 0.4), 6, 5, (1, 1, 2.6)) for x in (-1, 1)]))
    h = join(ball(0.13, (0, -0.02, 0.88), 10, 7, (1, 1, 1.15)), *([ball(0.07, (x * 0.31, -0.06, 1.26), 6, 4) for x in (-1, 1)] if up else []))
    hair = ball(0.138, (0, 0.025, 0.92), 9, 6)
    me = mesh('person', s[0] + h[0] + hair[0], s[1] + [tuple(i + len(s[0]) for i in f) for f in h[1]] + [tuple(i + len(s[0]) + len(h[0]) for i in f) for f in hair[1]], shirt, True)
    me.materials.append(skin); me.materials.append(Mat('hair', '#15100f', Roughness=0.7).m)
    a, b = len(s[1]), len(s[1]) + len(h[1])
    me.polygons.foreach_set('material_index', [0 if i < a else 1 if i < b else 2 for i in range(len(me.polygons))])
    return me


folk = [person(False), person(False), person(True)]


def stand(r0, h0, rows, depth, rise, a0, a1, full=0.93):
    prof = []
    for i in range(rows): prof += [(r0 + i * depth, h0 + i * rise), (r0 + (i + 1) * depth, h0 + i * rise)]
    prof += [(r0 + rows * depth, h0 + rows * rise + 1.0)]
    ring([(r0, 0 if h0 < 3 else h0 - 1.4)] + prof, a0, a1, step, 160)
    ring([(r0 - 0.08, h0 - 1.2), (r0 - 0.08, h0 + 0.75), (r0 + 0.05, h0 + 0.75)], a0, a1, concrete, 160)
    aisles = [a0 + (a1 - a0) * i / max(1, round((a1 - a0) / 11)) for i in range(round((a1 - a0) / 11) + 1)]
    for i in range(rows):
        r = r0 + (i + 0.55) * depth; da = math.degrees(0.6 / r); a = a0 + 0.6
        while a < a1 - 0.6:
            a += da
            if rnd.random() > full or min(abs(a - q) for q in aisles) * math.radians(1) * r < 0.6: continue
            t = math.radians(a + rnd.uniform(-.1, .1))
            place(folk[2] if rnd.random() < 0.16 else folk[rnd.randrange(2)], Matrix.Translation((math.cos(t) * r, CY + math.sin(t) * r, h0 + i * rise)) @ Matrix.Rotation(t - math.pi / 2 + rnd.uniform(-.3, .3), 4, 'Z') @ Matrix.Scale(rnd.uniform(.92, 1.12), 4))


stand(43.6, 1.3, 11, 0.85, 0.46, -56, 80); stand(43.6, 1.3, 11, 0.85, 0.46, 100, 236)
for a0, a1 in ((-56, 66), (114, 236)):
    stand(54.2, 8.4, 9, 0.85, 0.55, a0, a1)
    ring([(53.2, 0), (53.2, 7)], a0, a1, dark, 120)
    # Glass boxes between the tiers, lit from inside.
    ring([(53.35, 6.1), (53.35, 7.0)], a0, a1, glow('boxes', '#ffd9a0', 1.6), 120)
    # A white roof that reaches out over the upper seats, with a lit rim.
    ring([(50.5, 17.2), (52, 17.9), (58, 18.6), (64.5, 17.4), (64.5, 0)], a0, a1, steel, 160, True)
    ring([(50.5, 17.0), (50.5, 17.35)], a0, a1, glow('rim', '#8fd4ff', 5), 160)
    ring([(50.6, 16.95), (52, 17.6), (58, 18.3), (64.3, 17.1)], a0, a1, concrete, 160)
    for i in range(14):
        a = math.radians(a0 + (a1 - a0) * (i + 0.5) / 14)
        box(0.3, 0.3, 17.5, steel, (math.cos(a) * 62.2, CY + math.sin(a) * 62.2, 0), a)
        for r in (51.5,): box(1.6, 0.3, 0.12, glow('lamp', '#fff1d0', 14), (math.cos(a) * r, CY + math.sin(a) * r, 17.15), a + math.pi / 2)
# Side walls of the stands where they stop.
for a in (80, 100): t = math.radians(a); box(10, 0.4, 5.4, concrete, (math.cos(t) * 48.4, CY + math.sin(t) * 48.4, 0), t)
for a in (66, 114): t = math.radians(a); box(12, 0.4, 16.5, concrete, (math.cos(t) * 58.8, CY + math.sin(t) * 58.8, 0), t)

# Behind the bowler: the dark sight screen, and the big screen above a row of palms.
box(13, 0.5, 5.4, Mat('sight', '#0c1430', Roughness=0.9).m, (0, CY + 45, 0.3))
for x in (-6.3, 6.3): box(0.35, 0.9, 6.0, steel, (x, CY + 45, 0))
flags = ['#ff5a2a', '#ffd23f', '#2f7de0', '#26b36a', '#e0325a', '#ffffff']
for i in range(26):
    a = math.radians(-36 + 252 * i / 25)
    if 84 < math.degrees(a) < 96: continue
    x, y = math.cos(a) * 64, CY + math.sin(a) * 64; h = 21.5 if not 66 < math.degrees(a) < 114 else 9
    box(0.12, 0.12, h, steel, (x, y, 0))
    pts = [(j * 0.32, math.sin(j * 1.1 + i) * 0.16, h - 0.05 - s * 1.3 - j * 0.02) for j in range(9) for s in (0, 1)]
    place(mesh('flag', [(x + px, y + py, z) for px, py, z in pts], [(j * 2, j * 2 + 1, j * 2 + 3, j * 2 + 2) for j in range(8)], Mat('flag', flags[i % 6], Roughness=0.7).m, True))

# ---- Floodlights ------------------------------------------------------------------------
bulb = glow('bulb', '#fff6e2', 60)
for a in (74, 106, 28, 152, -20, 200):
    t = math.radians(a); r = 71; x, y = math.cos(t) * r, CY + math.sin(t) * r; H = 14.5 if a in (74, 106) else 34
    q = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(t + math.pi / 2, 4, 'Z')
    for s in (-1, 1): o = box(0.45, 0.45, H, steel); o.matrix_world = q @ Matrix.Translation((s * 0.9, 0, 0))
    for k in range(int(H / 2.2)): o = box(1.8, 0.2, 0.2, steel); o.matrix_world = q @ Matrix.Translation((0, 0, k * 2.2))
    head = q @ Matrix.Translation((0, 0, H + 1.6)) @ Matrix.Rotation(math.radians(-20), 4, 'X')
    o = box(6.6, 0.4, 4.2, dark); o.matrix_world = head @ Matrix.Translation((0, 0, -2.1))
    lamp = mesh('lamp', *ball(0.42, (0, 0, 0), 14, 8, (1, 0.45, 1)), bulb, True)
    for i in range(6):
        for j in range(4):
            place(lamp, head @ Matrix.Translation(((i - 2.5) * 1.05, 0.28, (j - 1.5) * 1.0)))
            place(lamp, head @ Matrix.Translation(((i - 2.5) * 1.05, -0.28, (j - 1.5) * 1.0)))

# ---- Beyond the stadium: palms, city and hills ----------------------------------------------
trunk = Mat('trunk', '#6a4a32', Roughness=0.9).m; frond = Mat('frond', '#2f6a35', Roughness=0.5).m


def palm(x, y, h):
    pos, faces = [], []
    for i in range(13):
        k = i / 12
        for j in range(8): a = j / 8 * math.tau; r = 0.26 - k * 0.1; pos.append((x + math.sin(k * 1.2) * h * 0.09 + math.cos(a) * r, y + math.sin(a) * r, k * h))
        if i: faces += [((i - 1) * 8 + j, (i - 1) * 8 + (j + 1) % 8, i * 8 + (j + 1) % 8, i * 8 + j) for j in range(8)]
    place(mesh('trunk', pos, faces, trunk, True)); top = Vector((x + math.sin(1.2) * h * 0.09, y, h))
    pos, faces = [], []
    for f in range(15):
        a = f / 15 * math.tau + rnd.random() * 0.4; L = rnd.uniform(2.6, 3.6); up = rnd.uniform(0.2, 1.1); d = Vector((math.cos(a), math.sin(a), 0)); s = Vector((-d.y, d.x, 0))
        for i in range(1, 26):  # leaflets along a drooping rib
            k = i / 26; c = top + d * L * k + Vector((0, 0, up * k * 2.2 - 3.3 * k * k)); w = 0.75 * math.sin(k * math.pi) ** 0.6 + 0.05
            for q in (-1, 1): b = len(pos); pos += [c, c + d * 0.13, c + s * q * w + d * 0.35 - Vector((0, 0, w * 0.45))]; faces.append((b, b + 1, b + 2))
    place(mesh('frond', pos, faces, frond))


for i in range(15): palm(-26 + i * 3.7 + rnd.uniform(-1, 1), CY + 60 + rnd.uniform(0, 7), rnd.uniform(6.5, 10.5))
tower = []
for i, (c, w) in enumerate((('#5d5f8f', '#ffd08a'), ('#77628f', '#ffe0ac'), ('#4c5a88', '#ffc36a'))):
    m = Mat(f'tower{i}', c, Roughness=0.6)
    b = m.node('ShaderNodeTexBrick', {'Vector': m.node('ShaderNodeMapping', {'Vector': m.node('ShaderNodeTexCoord').outputs['Object'], 'Rotation': (math.pi / 2, 0, 0)}).outputs[0], 'Scale': 0.62, 'Mortar Size': 0.05, 'Color1': (1, 1, 1, 1), 'Color2': (0.12, 0.12, 0.12, 1), 'Mortar': (0, 0, 0, 1)}, offset=0)
    m.link(m.math('MULTIPLY', b.outputs[0], 0.7), 'Emission Strength'); m.b.inputs['Emission Color'].default_value = rgb(w); tower.append(m.m)
for i in range(70):
    x = -150 + i * 4.4 + rnd.uniform(-2, 2); h = rnd.uniform(9, 24) + 9 * math.exp(-((abs(x) - 26) / 18) ** 2)
    box(rnd.uniform(5, 10), 7, h, rnd.choice(tower), (x, 175 + rnd.uniform(-20, 45), 0))
hill = Mat('hill', '#6a5a92', Roughness=1).m
for d, k, c in ((330, 1.0, '#7d6aa6'), (430, 1.6, '#a883b4')):
    X = np.linspace(-420, 420, 120); hs = [k * (17 + 9 * math.sin(x * 0.021 + d) + 6 * math.sin(x * 0.047) + 2 * math.sin(x * 0.13)) for x in X]
    place(mesh('hills', [(x, d, z) for x, h in zip(X, hs) for z in (0, h)], [(i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1) for i in range(119)], glow(f'hill{d}', c, 0.8)))

# ---- Grass blades close to the camera ----------------------------------------------------------
if near:
    blade = Mat('blade', Roughness=0.55)
    r = blade.node('ShaderNodeObjectInfo').outputs['Random']; x = blade.node('ShaderNodeSeparateXYZ', {0: blade.pos()}).outputs[0]
    y = blade.node('ShaderNodeSeparateXYZ', {0: blade.pos()}).outputs[1]
    sx = blade.span(blade.math('SINE', blade.math('MULTIPLY', x, math.pi / 4.2)), -0.12, 0.12, 0, 0.68); sy = blade.span(blade.math('SINE', blade.math('MULTIPLY', y, math.pi / 4.2)), -0.12, 0.12, 0, 0.32)
    c = blade.mix(blade.math('ADD', sx, sy), rgb('#4f9c30'), rgb('#8acb4c')); c = blade.mix(blade.span(r, 0, 1, 0, 0.5), c, rgb('#3d8426'))
    blade.link(c, 'Base Color')
    tr = blade.node('ShaderNodeBsdfTranslucent', {'Color': c}); mx = blade.node('ShaderNodeMixShader', {0: 0.35, 1: blade.b.outputs[0], 2: tr.outputs[0]})
    blade.t.links.new(mx.outputs[0], blade.t.nodes['Material Output'].inputs[0])

    def tuft(seed):
        q = random.Random(seed); pos, faces = [], []
        for _ in range(26):
            a, h, w, lean = q.random() * 6.283, 0.022 + q.random() * 0.03, 0.0035, q.random() * 0.03
            x, y, dx, dy = (q.random() - .5) * .2, (q.random() - .5) * .2, math.cos(a), math.sin(a)
            for i in range(4):
                k = i / 3; ww = w * (1 - k * 0.85); px, py = x + dx * lean * k * k, y + dy * lean * k * k
                pos += [(px - dy * ww, py + dx * ww, h * k), (px + dy * ww, py - dx * ww, h * k)]
                if i: n = len(pos) - 4; faces.append((n, n + 1, n + 3, n + 2))
        return mesh('tuft', pos, faces, blade.m)
    tufts = [tuft(i) for i in range(6)]
    for _ in range(75000):
        y = -5.2 + 27 * rnd.random() ** 1.6; half = (y + 9) * 0.56 + 0.4; x = rnd.uniform(-half, half)
        if abs(x) < 1.53 and y > -1.72: continue
        place(rnd.choice(tufts), Matrix.Translation((x, y, 0)) @ Matrix.Rotation(rnd.random() * 6.283, 4, 'Z') @ Matrix.Scale(rnd.uniform(.8, 1.3) * min(1, max(0.25, (22 - y) / 14)), 4))

# ---- Light and sky -----------------------------------------------------------------------------
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 3.4; sun.angle = math.radians(1.6); sun.color = (1, 0.9, 0.74)
o = bpy.data.objects.new('sun', sun); o.rotation_euler = v3(sun_from).to_track_quat('Z', 'Y').to_euler(); scene.collection.objects.link(o)

world = scene.world = bpy.data.worlds.new('sky'); world.use_nodes = True
t = world.node_tree; bg = t.nodes['Background']


def wnode(kind, _in=None, **props):
    n = t.nodes.new(kind)
    for k, v in props.items(): setattr(n, k, v)
    for k, v in (_in or {}).items():
        if isinstance(v, bpy.types.NodeSocket): t.links.new(v, n.inputs[k])
        else: n.inputs[k].default_value = v
    return n


d = wnode('ShaderNodeTexCoord').outputs['Generated']; z = wnode('ShaderNodeSeparateXYZ', {0: d}).outputs[2]
ramp = wnode('ShaderNodeValToRGB', {0: z}); e = ramp.color_ramp.elements
stops = [(0.0, '#ffb870'), (0.05, '#ff9a72'), (0.12, '#e77f9c'), (0.24, '#8f74c8'), (0.5, '#4468c8'), (1.0, '#2a4aa8')]
while len(e) < len(stops): e.new(0.5)
for i, (k, c) in enumerate(stops): e[i].position = k; e[i].color = rgb(c)
cl = wnode('ShaderNodeTexNoise', {'Vector': wnode('ShaderNodeMapping', {'Vector': d, 'Scale': (2.4, 2.4, 15)}).outputs[0], 'Scale': 1.6, 'Detail': 9, 'Roughness': 0.6, 'Distortion': 0.4}).outputs[0]
k = wnode('ShaderNodeMapRange', {'Value': cl, 'From Min': 0.5, 'From Max': 0.72, 'To Min': 0, 'To Max': 0.85}).outputs[0]
mix = wnode('ShaderNodeMix', data_type='RGBA'); t.links.new(k, mix.inputs[0]); t.links.new(ramp.outputs[0], mix.inputs[6]); mix.inputs[7].default_value = rgb('#ffd6b0')
t.links.new(mix.outputs[2], bg.inputs[0]); bg.inputs[1].default_value = 0.95

cam = bpy.data.cameras.new('cam'); cam.sensor_fit = 'VERTICAL'; cam.angle = math.radians(view['fov']); cam.clip_end = 1000
o = bpy.data.objects.new('cam', cam); o.location = v3(view['from']); o.rotation_euler = (v3(view['from']) - v3(view['to'])).to_track_quat('Z', 'Y').to_euler()
scene.collection.objects.link(o); scene.camera = o

r = scene.render
r.engine = 'CYCLES'; r.resolution_x = width; r.resolution_y = width * 9 // 16; r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'; r.filepath = os.path.abspath(out)
cy = scene.cycles
cy.samples = samples; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.adaptive_threshold = 0.03
cy.max_bounces = 4; cy.transparent_max_bounces = 6; cy.sample_clamp_indirect = 4; cy.sample_clamp_direct = 30; cy.filter_width = 1.2
scene.view_settings.view_transform = 'Khronos PBR Neutral'
bpy.ops.render.render(write_still=True)
os.remove(path)

# A soft halo around the lamps, as a camera would see it.
from PIL import ImageChops, ImageFilter
im = Image.open(r.filepath).convert('RGB'); small = im.resize((im.width // 4, im.height // 4))
lum = small.convert('L').point(lambda v: 0 if v < 246 else 255); lit = Image.composite(small, Image.new('RGB', small.size), lum)
glowing = ImageChops.add(lit.filter(ImageFilter.GaussianBlur(im.width / 1000)).point(lambda v: int(v * 0.5)), lit.filter(ImageFilter.GaussianBlur(im.width / 220)).point(lambda v: min(255, int(v * 0.7))))
ImageChops.screen(im, glowing.resize(im.size, Image.BICUBIC)).save(r.filepath)
