"""Shared Blender side of the pre-drawn scenery (pip install bpy).

Each game has tools/scenery/<game>/render.py, which describes its materials and light:

    python tools/scenery/<game>/render.py <folder from export.cjs> <out.png> [width] [samples]

three.js has y up and Blender has z up, so (x, y, z) becomes (x, -z, y).
"""
import base64, json, math, os, random, sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

src, out = sys.argv[1], sys.argv[2]
width = int(sys.argv[3]) if len(sys.argv) > 3 else 2560
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 96
info = json.load(open(os.path.join(src, 'scene.json')))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
TURN = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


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

    def image(self, name, uv='uv', **props):
        """A picture from scene.js, by its uv. Returns (color, alpha)."""
        n = self.node('ShaderNodeTexImage', {'Vector': self.node('ShaderNodeUVMap', uv_map=uv).outputs[0]}, interpolation='Cubic', **props)
        n.image = bpy.data.images.load(os.path.abspath(os.path.join(src, name + '.png')), check_existing=True)
        return n.outputs[0], n.outputs[1]

    def math(self, op, a, b=0.0):
        return self.node('ShaderNodeMath', {0: a, 1: b}, operation=op).outputs[0]

    def grain(self, scale=3.2, along='X', dark=0.62, wild=7):
        """Wood: rings and fibres. Returns (grey for shade(), height for bump())."""
        s = {'X': (0.12, 1, 1), 'Y': (1, 0.12, 1)}[along]
        v = self.coords(s)
        rings = self.node('ShaderNodeTexWave', {'Vector': v, 'Scale': scale, 'Distortion': wild, 'Detail': 5, 'Detail Scale': 1.4, 'Detail Roughness': 0.65}, bands_direction='Y' if along == 'X' else 'X').outputs[1]
        fibre = self.noise(self.coords(tuple(60 if c == 1 else 2.5 for c in s)), 1, 6, 0.7)
        return self.math('MULTIPLY', self.span(rings, 0, 1, dark, 1.12), self.span(fibre, 0.3, 0.7, 0.72, 1.18)), self.math('ADD', rings, self.math('MULTIPLY', fibre, 0.7))

    def bump(self, height, strength, distance):
        self.link(self.node('ShaderNodeBump', {'Height': height, 'Strength': strength, 'Distance': distance}).outputs[0], 'Normal')

    def finish(self, emit=None, haze=None):
        """Last step of a material: adds its own light, emit = (color, strength), and mist that thickens
        with distance, haze = (color, near, far, least, most)."""
        end = self.t.nodes['Material Output']
        shader = self.b.outputs[0]
        if emit:
            e = self.node('ShaderNodeEmission', {'Color': emit[0], 'Strength': emit[1]})
            shader = self.node('ShaderNodeAddShader', {0: shader, 1: e.outputs[0]}).outputs[0]
        if haze:
            color, near, far, least, most = haze
            away = self.node('ShaderNodeCameraData').outputs['View Z Depth']
            mist = self.node('ShaderNodeEmission', {'Color': color if isinstance(color, bpy.types.NodeSocket) else (*color[:3], 1)}).outputs[0]
            shader = self.node('ShaderNodeMixShader', {0: self.span(away, near, far, least, most), 1: shader, 2: mist}).outputs[0]
        self.t.links.new(shader, end.inputs[0])

    def windows(self, dark=0.86, low=0.5, high=2.2, warm=(1, 0.52, 0.2, 1), cool=(0.35, 0.65, 1, 1)):
        """Lit windows for tower() in parts.js, whose uv counts windows. Returns emit for finish()."""
        sep = self.node('ShaderNodeSeparateXYZ', {0: self.node('ShaderNodeUVMap', uv_map='uv').outputs[0]})
        u, v = sep.outputs[0], sep.outputs[1]
        fu, fv = self.math('FRACT', u), self.math('FRACT', v)
        between = lambda x, a, b: self.math('MULTIPLY', self.math('GREATER_THAN', x, a), self.math('LESS_THAN', x, b))
        inside = self.math('MULTIPLY', self.math('MULTIPLY', between(fu, 0.16, 0.84), between(fv, 0.24, 0.8)), self.math('GREATER_THAN', v, 0))
        cell = self.node('ShaderNodeCombineXYZ', {0: self.math('FLOOR', u), 1: self.math('FLOOR', v)}).outputs[0]
        rnd = self.node('ShaderNodeTexWhiteNoise', {'Vector': cell}, noise_dimensions='2D')
        floor = self.node('ShaderNodeTexWhiteNoise', {'W': self.math('FLOOR', v)}, noise_dimensions='1D').outputs[0]
        lit = self.math('GREATER_THAN', self.math('ADD', rnd.outputs[0], self.math('MULTIPLY', floor, 0.25)), dark)
        tone = self.node('ShaderNodeSeparateColor', {0: rnd.outputs[1]}).outputs[1]
        self.link(self.mix(inside, self.color(), (0.01, 0.01, 0.03, 1)), 'Base Color')
        self.link(self.span(inside, 0, 1, 0.6, 0.08), 'Roughness')
        return self.mix(self.math('GREATER_THAN', tone, 0.72), warm, cool), self.math('MULTIPLY', self.math('MULTIPLY', inside, lit), self.span(tone, 0, 1, low, high))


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


def load(M):
    """Places everything scene.js built, with the material of the same name."""
    for part in info['parts']:
        d = json.load(open(os.path.join(src, part['file'])))
        uv = arr(d['uv'], np.float32, 2) if d['uv'] else None
        me = mesh(part['name'], turned(arr(d['pos'], np.float32, 3)), np.frombuffer(base64.b64decode(d['idx']), np.uint32).astype(np.int32), M[part['name']].m,
                  turned(arr(d['nor'], np.float32, 3)), arr(d['col'], np.float32, 3), uv)
        for e in part['at'] or [None]:
            # three.js stores matrices by column
            place(me, None if e is None else TURN @ Matrix([e[i::4] for i in range(4)]) @ TURN.inverted())


def sheet(name, x0, x1, y0, y1, z, mat):
    """A flat rectangle whose uv runs from its lower left corner, in Blender's axes."""
    pos = np.array([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], np.float32)
    return place(mesh(name, pos, np.array([0, 1, 2, 0, 2, 3], np.int32), mat.m, uv=np.array([[0, 0], [1, 0], [1, 1], [0, 1]], np.float32)))


# ---- Light, camera, render ---------------------------------------------------------

v3 = lambda a: Vector((a[0], -a[2], a[1]))


def link(name, data, at=None, look=None):
    o = bpy.data.objects.new(name, data)
    if at is not None: o.location = v3(at)
    if look is not None: o.rotation_euler = (v3(at) - v3(look)).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(o)
    return o


def sun(energy, color, angle=2.6):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = energy; l.angle = math.radians(angle); l.color = color
    link('sun', l, info['sun'], (0, 0, 0))


def lamp(at, look, power, color, size, spread=180):
    """A soft box at `at`, facing `look` (both in three.js axes)."""
    l = bpy.data.lights.new('lamp', 'AREA'); l.energy = power; l.color = color; l.shape = 'DISK'; l.size = size; l.spread = math.radians(spread)
    link('lamp', l, at, look).visible_glossy = False  # no bright disc mirrored in polished things


def sky(color, strength):
    w = scene.world = bpy.data.worlds.new('sky'); w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (*color, 1); bg.inputs[1].default_value = strength


def render(exposure=0.0, bounces=6, path=None, view='Khronos PBR Neutral'):
    c = info['camera']
    if not scene.camera:
        cam = bpy.data.cameras.new('cam'); cam.sensor_fit = 'VERTICAL'; cam.angle = 2 * math.atan(math.tan(math.radians(c['fov']) / 2) * c.get('roomy', 1)); cam.shift_y = c.get('shift', 0) / c.get('roomy', 1); cam.clip_end = 9000
        scene.camera = link('cam', cam, c['from'], c['to'])
    r = scene.render
    r.engine = 'CYCLES'; r.resolution_x = min(width, c.get('most', width)); r.resolution_y = round(r.resolution_x * c.get('tall', 9 / 16)); r.resolution_percentage = 100
    r.image_settings.file_format = 'PNG'; r.filepath = os.path.abspath(path or out)
    cy = scene.cycles
    cy.samples = samples; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.adaptive_threshold = 0.02
    cy.max_bounces = bounces; cy.transparent_max_bounces = 8; cy.sample_clamp_indirect = 6; cy.filter_width = 1.3
    scene.view_settings.view_transform = view; scene.view_settings.exposure = exposure
    bpy.ops.render.render(write_still=True)


# ---- Extras ----------------------------------------------------------------------------

def rough(name, amount, size, fine=1, kind='VORONOI'):
    """Gives every part with this material real bumps, `amount` high and `size` wide. `fine` splits its surface up first."""
    import bmesh
    tex = bpy.data.textures.new(name, kind); tex.noise_scale = size
    if kind == 'VORONOI': tex.distance_metric = 'DISTANCE'; tex.weight_1 = -1; tex.weight_2 = 1
    for o in scene.collection.objects:
        if o.name.split('.')[0] != name: continue
        b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=0.001)
        b.normal_update(); b.to_mesh(o.data); b.free()
        if 'custom_normal' in o.data.attributes: o.data.attributes.remove(o.data.attributes['custom_normal'])
        if fine:
            s = o.modifiers.new('fine', 'SUBSURF'); s.subdivision_type = 'SIMPLE'; s.levels = s.render_levels = fine
        d = o.modifiers.new('rough', 'DISPLACE'); d.texture = tex; d.strength = amount; d.mid_level = 0.35; d.texture_coords = 'GLOBAL'


def behind(name):
    """The picture <name>.png, drawn from this same camera, filling the view behind everything."""
    m = Mat(name)
    pic = m.node('ShaderNodeTexImage', {'Vector': m.node('ShaderNodeTexCoord').outputs['Window']})
    pic.image = bpy.data.images.load(os.path.abspath(os.path.join(src, name + '.png')))
    m.finish(); m.t.links.new(m.node('ShaderNodeEmission', {'Color': pic.outputs[0]}).outputs[0], m.t.nodes['Material Output'].inputs[0])
    eye, look = v3(info['camera']['from']), v3(info['camera']['to'])
    way = (look - eye).normalized()
    o = sheet(name, -9000, 9000, -6000, 6000, 0, m); o.matrix_world = Matrix.Translation(eye + way * 4000) @ (-way).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    o.visible_shadow = o.visible_diffuse = o.visible_glossy = False
    return o
