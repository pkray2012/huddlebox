"""Draws the Snakes & Ladders scenery with Blender (pip install bpy).

python render.py <folder from export.cjs> <out.png> [width] [samples]

three.js has y up and Blender has z up, so (x, y, z) becomes (x, -z, y).
"""
import base64, json, math, os, random, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

src, out = sys.argv[1], sys.argv[2]
width = int(sys.argv[3]) if len(sys.argv) > 3 else 3840
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 160
info = json.load(open(os.path.join(src, 'scene.json')))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
TURN = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
rnd = random.Random(4)


# ---- Materials ----------------------------------------------------------------

class Mat:
    """A small helper around Blender's shader nodes."""

    def __init__(self, name, **inputs):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.b = self.t.nodes['Principled BSDF']
        for k, v in inputs.items():
            self.b.inputs[k.replace('_', ' ')].default_value = v

    def node(self, kind, _in=None, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (_in or {}).items():
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, n.inputs[k])
            else:
                n.inputs[k].default_value = v
        return n

    def link(self, a, to):
        self.t.links.new(a, self.b.inputs[to])

    def color(self):
        return self.node('ShaderNodeVertexColor', layer_name='col').outputs[0]

    def coords(self, scale=(1, 1, 1), kind='Object'):
        c = self.node('ShaderNodeTexCoord').outputs[kind]
        return self.node('ShaderNodeMapping', {'Vector': c, 'Scale': scale}).outputs[0]

    def noise(self, vec, scale, detail=6, rough=0.6):
        return self.node('ShaderNodeTexNoise', {'Vector': vec, 'Scale': scale, 'Detail': detail, 'Roughness': rough}).outputs[0]

    def span(self, v, a, b, lo, hi):
        return self.node('ShaderNodeMapRange', {'Value': v, 'From Min': a, 'From Max': b, 'To Min': lo, 'To Max': hi}).outputs[0]

    def shade(self, color, k):
        """color * k, where k is a grey value"""
        n = self.t.nodes.new('ShaderNodeVectorMath'); n.operation = 'SCALE'
        self.t.links.new(color, n.inputs[0]); self.t.links.new(k, n.inputs['Scale'])
        return n.outputs[0]

    def mix(self, k, a, b):
        n = self.t.nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'
        for i, v in ((0, k), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, n.inputs[i])
            else: n.inputs[i].default_value = v
        return n.outputs[2]

    def bump(self, height, strength, distance):
        self.link(self.node('ShaderNodeBump', {'Height': height, 'Strength': strength, 'Distance': distance}).outputs[0], 'Normal')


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
    img = m.node('ShaderNodeTexImage', {'Vector': m.node('ShaderNodeUVMap', uv_map='uv').outputs[0]}, interpolation='Cubic')
    img.image = bpy.data.images.load(os.path.abspath(os.path.join(src, 'decals.png')))
    m.link(img.outputs[0], 'Base Color'); m.link(img.outputs[1], 'Alpha')
    return {k: v.m for k, v in M.items()}


# ---- Geometry -------------------------------------------------------------------

def mesh(name, pos, idx, mat, nor=None, col=None, uv=None):
    me = bpy.data.meshes.new(name)
    n, f = len(pos), len(idx) // 3
    me.vertices.add(n); me.vertices.foreach_set('co', pos.ravel())
    me.loops.add(f * 3); me.loops.foreach_set('vertex_index', idx)
    me.polygons.add(f); me.polygons.foreach_set('loop_start', np.arange(0, f * 3, 3, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.ones(f, dtype=bool))
    me.update(calc_edges=True)
    if col is not None:
        a = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.hstack([col, np.ones((n, 1), np.float32)]).ravel())
    if uv is not None:
        me.uv_layers.new(name='uv').data.foreach_set('uv', uv[idx].ravel())
    if nor is not None:
        me.normals_split_custom_set_from_vertices(nor)
    me.materials.append(mat)
    return me


def place(me, matrix=None):
    o = bpy.data.objects.new(me.name, me)
    if matrix is not None: o.matrix_world = matrix
    scene.collection.objects.link(o)
    return o


def arr(text, kind, w):
    return np.frombuffer(base64.b64decode(text), kind).reshape(-1, w)


def turned(a):
    return np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)


M = materials()
for part in info['parts']:
    d = json.load(open(os.path.join(src, part['file'])))
    uv = arr(d['uv'], np.float32, 2) if d['uv'] else None
    pos = arr(d['pos'], np.float32, 3)
    me = mesh(part['name'], turned(pos), np.frombuffer(base64.b64decode(d['idx']), np.uint32).astype(np.int32), M[part['name']],
              turned(arr(d['nor'], np.float32, 3)), arr(d['col'], np.float32, 3), uv)
    for e in part['at'] or [None]:
        # three.js stores matrices by column
        place(me, None if e is None else TURN @ Matrix([e[i::4] for i in range(4)]) @ TURN.inverted())

quad = np.array([0, 1, 2, 0, 2, 3], np.int32)
flat = lambda x0, x1, y0, y1, z: np.array([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], np.float32)
place(mesh('decals', flat(-5, 5, -5, 5, 0.0015), quad, M['decals'], uv=np.array([[0, 0], [1, 0], [1, 1], [0, 1]], np.float32)))
place(mesh('soil', flat(-24, 24, -16, 22, -0.62), quad, M['soil']))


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
    return mesh('grass', np.array(pos, np.float32), np.array(idx, np.int32), M['grass'], col=np.array(col, np.float32))


tufts = [tuft(i) for i in range(6)]
for _ in range(15000):
    x, y = rnd.uniform(-15, 17), rnd.uniform(-9, 15)
    if abs(x) < 5.6 and abs(y) < 5.6 or math.hypot(x + 6.75, y + 1.9) < 1.25: continue
    if -6.8 < x < -5.6 and -5.2 < y < -3.8: continue
    place(rnd.choice(tufts), Matrix.Translation((x, y, -0.63)) @ Matrix.Rotation(rnd.random() * 6.283, 4, 'Z') @ Matrix.Scale(rnd.uniform(.7, 1.25), 4))

# ---- Light and camera --------------------------------------------------------------

v3 = lambda a: Vector((a[0], -a[2], a[1]))
sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = 4.6; sun.angle = math.radians(2.6); sun.color = (1, 0.93, 0.78)
o = bpy.data.objects.new('sun', sun); o.rotation_euler = v3(info['sun']).to_track_quat('Z', 'Y').to_euler(); scene.collection.objects.link(o)
world = scene.world = bpy.data.worlds.new('sky'); world.use_nodes = True
bg = world.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.62, 0.82, 1, 1); bg.inputs[1].default_value = 0.75

c = info['camera']
cam = bpy.data.cameras.new('cam'); cam.sensor_fit = 'VERTICAL'; cam.angle = math.radians(c['fov'])
o = bpy.data.objects.new('cam', cam); o.location = v3(c['from']); o.rotation_euler = (v3(c['from']) - v3(c['to'])).to_track_quat('Z', 'Y').to_euler()
scene.collection.objects.link(o); scene.camera = o

r = scene.render
r.engine = 'CYCLES'; r.resolution_x = width; r.resolution_y = width * 9 // 16; r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'; r.filepath = os.path.abspath(out)
cy = scene.cycles
cy.samples = samples; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.adaptive_threshold = 0.02
cy.max_bounces = 6; cy.transparent_max_bounces = 8; cy.sample_clamp_indirect = 6; cy.filter_width = 1.3
scene.view_settings.view_transform = 'Khronos PBR Neutral'
bpy.ops.render.render(write_still=True)
