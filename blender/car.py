# Muscle car (Challenger-inspired form, no badges). Run:
#   blender -b --factory-startup --python blender/car.py -- <out_dir> [render]
# Writes <out_dir>/car.blend, car.glb, and preview renders if "render" is passed.
import bpy, bmesh, math, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.dirname(__file__)
RENDER = 'render' in argv
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

# ---------- materials ----------
def M(name, color, rough=0.5, metal=0.0, emit=None, coat=0.0):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes['Principled BSDF'].inputs
    b['Base Color'].default_value = (*color, 1)
    b['Roughness'].default_value = rough
    b['Metallic'].default_value = metal
    b['Coat Weight'].default_value = coat
    if emit:
        b['Emission Color'].default_value = (*emit, 1)
        b['Emission Strength'].default_value = 3
    return m

srgb = lambda h: tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4))
PAINT = M('Paint', srgb('a3141f'), 0.28, coat=0.6)
STRIPE = M('Stripe', srgb('141414'), 0.45)
TRIM = M('Trim', srgb('0b0b0d'), 0.6)
GLASS = M('Glass', srgb('121821'), 0.08, metal=0.3)
CHROME = M('Chrome', srgb('d8dade'), 0.15, metal=1)
RIM = M('Rim', srgb('1d1f23'), 0.3, metal=0.7)
TIRE = M('Tire', srgb('161616'), 0.85)
HEAD = M('Halo', srgb('e8f2ff'), 0.1, emit=srgb('dbeaff'))
LENS = M('Lens', srgb('101215'), 0.45, metal=0.1)
TAILDIM = M('TailDim', srgb('4a0007'), 0.2)
CALIPER = M('Caliper', srgb('d01020'), 0.35)
TAIL = M('Taillight', srgb('8a0010'), 0.2, emit=srgb('ff1a2a'))
PLATE = M('Plate', srgb('f2efe6'), 0.6)

def obj(name, mesh, mats, parent=None):
    o = bpy.data.objects.new(name, mesh)
    col.objects.link(o)
    for m in mats: o.data.materials.append(m)
    if parent: o.parent = parent
    return o

def smooth(o, bevel=0.0, seg=3):
    for p in o.data.polygons: p.use_smooth = True
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bevel; b.segments = seg
        b.limit_method = 'ANGLE'; b.angle_limit = math.radians(30); b.harden_normals = True
    o.modifiers.new('WN', 'WEIGHTED_NORMAL').keep_sharp = True
    return o

def box(name, size, loc, mat, bevel=0.01, parent=None, rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bm.to_mesh(me); bm.free()
    o = obj(name, me, [mat], parent); o.location = loc; o.rotation_euler = rot
    return smooth(o, bevel, 2)

def cyl(name, r, depth, loc, mat, axis='X', seg=32, bevel=0.01, parent=None):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=depth)
    bm.to_mesh(me); bm.free()
    o = obj(name, me, [mat], parent); o.location = loc
    o.rotation_euler = {'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0), 'Z': (0, 0, 0)}[axis]
    return smooth(o, bevel, 2)

def loft(name, stations, ring_fn, mats, face_mat=None):
    """stations: list of (y, params); ring_fn(params) -> list of (x,z) closed ring."""
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    rings = [[bm.verts.new((x, y, z)) for x, z in ring_fn(p)] for y, p in stations]
    n = len(rings[0])
    for si in range(len(rings) - 1):
        a, b = rings[si], rings[si + 1]
        for i in range(n):
            f = bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
            if face_mat: f.material_index = face_mat(si, i, n)
    bm.faces.new(reversed(rings[0])); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    return obj(name, me, mats)

# ---------- body ----------
# reference: 2020 Challenger SRT Hellcat Redeye Widebody. 5.02 m long, 2.95 m wheelbase, scaled 0.94.
# (y, half-width, bottom z, shoulder z, deck z)  front = +Y, driver side = -X
BODY = [(2.26, (0.88, 0.32, 0.82, 0.88)), (2.20, (0.95, 0.26, 0.86, 0.93)),
        (1.90, (0.97, 0.23, 0.88, 0.96)), (0.55, (0.98, 0.23, 0.91, 1.00)),
        (-0.80, (0.99, 0.23, 0.95, 1.02)), (-1.60, (0.99, 0.24, 0.97, 1.04)),
        (-2.28, (0.96, 0.30, 0.97, 1.04)), (-2.36, (0.90, 0.36, 0.94, 1.00))]

def body_ring(p):
    hw, zb, zs, zt = p
    right = [(hw - 0.14, zb), (hw - 0.02, zb + 0.14), (hw, zs - 0.06), (hw + 0.025, zs), (hw - 0.13, zt), (0.0, zt)]
    left = [(-x, z) for x, z in reversed(right[:-1])]
    return [(0.0, zb)] + right + left

def prism(name, pts, x0, x1, mat):
    """Extrude a (y,z) polygon along X from x0 to x1."""
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for y, z in pts]; b = [bm.verts.new((x1, y, z)) for y, z in pts]
    for i in range(len(pts)):
        j = (i + 1) % len(pts); bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(a); bm.faces.new(list(reversed(b)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return obj(name, me, [mat])

def cutter(o, target, op='DIFFERENCE'):
    o.modifiers.clear(); o.hide_render = True; o.display_type = 'WIRE'
    m = target.modifiers.new(o.name, 'BOOLEAN'); m.object = o; m.solver = 'EXACT'; m.operation = op
    m.material_mode = 'TRANSFER'
    return o

body = loft('Body', BODY, body_ring, [PAINT])
WHEELS = {'FL': (0.86, 1.41), 'FR': (-0.86, 1.41), 'RL': (0.86, -1.36), 'RR': (-0.86, -1.36)}
WR, ZC = 0.42, 0.42
for k, (x, y) in WHEELS.items():  # widebody flares: arc-shaped lips unioned onto the sides
    phi0 = math.asin((0.27 - ZC) / 0.58)
    arc = [(y + 0.58 * math.cos(t), ZC + 0.58 * math.sin(t))
           for t in [phi0 + i * (math.pi - 2 * phi0) / 24 for i in range(25)]]
    s = 1 if x > 0 else -1
    cutter(prism('cutFlare' + k, arc, s * 0.80, s * 1.06, PAINT), body, 'UNION')
for k, (x, y) in WHEELS.items():
    cutter(cyl('cutWell' + k, 0.50, 0.6, (math.copysign(1.15, x), y, ZC), TRIM, seg=48, bevel=0), body)
# hood power bulge: one soft, low dome (rounded toy look instead of a hard box + angular scoops)
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1, location=(0, 1.30, 0.93))
bulge = bpy.context.active_object; bulge.name = 'cutBulge'; bulge.scale = (0.46, 0.92, 0.085)
bpy.ops.object.transform_apply(scale=True)
cutter(bulge, body, 'UNION')
DOOR_BOX = ((-1.25, -0.905), (-0.62, 0.50), (0.30, 1.07))  # driver door volume (x, y, z ranges)
smooth(body, 0.075, 5)  # generous rounded edges everywhere

# ---------- greenhouse: rounded roof, glass windshield/side/backlight, thick C-pillar ----------
# (y, bottom z, roof z, bottom half-width, top half-width)
CAB = [(0.58, (1.00, 1.01, 0.85, 0.83)), (0.10, (1.00, 1.27, 0.87, 0.72)), (-0.25, (1.00, 1.355, 0.88, 0.69)),
       (-0.70, (1.01, 1.36, 0.88, 0.69)), (-1.05, (1.02, 1.32, 0.88, 0.70)), (-1.40, (1.03, 1.18, 0.88, 0.76)),
       (-1.66, (1.04, 1.045, 0.87, 0.84))]
def cab_ring(p):
    zb, zr, wb, wt = p
    h = zr - zb
    r = [(wb, zb), (wt + 0.06, zb + 0.78 * h), (wt - 0.10, zr)]
    return r + [(-x, z) for x, z in reversed(r)]
def cab_mat(si, i, n):  # faces: 0 R side, 1 R shoulder, 2 roof, 3 L shoulder, 4 L side, 5 floor
    if i in (0, 4): return 0 if si <= 3 else 1           # side windows end at the C-pillar
    if i in (1, 2, 3): return 0 if si in (0, 1, 4, 5) else 1  # windshield & backlight glass, painted roof
    return 1
cab = smooth(loft('Cabin', CAB, cab_ring, [GLASS, PAINT], cab_mat), 0.07, 5)

def stripe(name, x, y0, y1, target):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=2, y_segments=max(2, int((y1 - y0) / 0.04)), size=0.5)
    bmesh.ops.scale(bm, vec=(0.16, y1 - y0, 1), verts=bm.verts); bm.to_mesh(me); bm.free()
    o = obj(name, me, [STRIPE]); o.location = (x, (y0 + y1) / 2, 2.0)
    w = o.modifiers.new('Wrap', 'SHRINKWRAP'); w.target = target; w.wrap_method = 'PROJECT'
    w.use_project_z = True; w.use_negative_direction = True; w.offset = 0.006
for sx in (-1, 1):  # twin stripes over hood, roof, deck (between the scoops)
    x = sx * 0.09
    stripe('StripeHood', x, 0.62, 2.22, body)
    stripe('StripeRoof', x, -1.02, -0.24, cab)
    stripe('StripeDeck', x, -2.30, -1.72, body)

# ---------- front: Challenger "shark" face ----------
# full-width grille set deep behind a body-colour brow, cheeks and bumper; quad lamps inside the grille
FY = 2.42  # front-most plane of the fascia
box('Brow', (1.84, 0.20, 0.09), (0, FY - 0.09, 0.875), PAINT, 0.04, rot=(-0.12, 0, 0))
for sx in (-1, 1):
    box('Cheek', (0.12, 0.18, 0.34), (sx * 0.875, FY - 0.10, 0.70), PAINT, 0.045)
box('Bumper', (1.90, 0.20, 0.30), (0, FY - 0.10, 0.44), PAINT, 0.07)
grille = box('Grille', (1.66, 0.10, 0.26), (0, 2.29, 0.70), TRIM, 0)
grille.modifiers.clear()
GRILLE_FACE = 2.34          # sits 8 cm behind the brow/bumper
for x in (-0.68, -0.47, 0.47, 0.68):
    cutter(cyl('cutLamp', 0.092, 0.12, (x, GRILLE_FACE, 0.70), LENS, 'Y', seg=40, bevel=0), grille)  # 6 cm pocket
    cyl('Lens', 0.086, 0.012, (x, GRILLE_FACE - 0.054, 0.70), LENS, 'Y', seg=40, bevel=0.003)
    me = bpy.data.meshes.new('Halo'); bm = bmesh.new()
    bmesh.ops.create_circle(bm, segments=40, radius=0.06); bm.to_mesh(me); bm.free()
    h = obj('Halo', me, [HEAD]); h.location = (x, GRILLE_FACE - 0.045, 0.70); h.rotation_euler = (math.pi / 2, 0, 0)
    h.modifiers.new('S', 'SKIN')
    for v in h.data.skin_vertices[0].data: v.radius = (0.008, 0.008)
smooth(grille, 0.01)
MESH = M('Mesh', srgb('26272b'), 0.6, metal=0.3)
for i in range(13):  # grille mesh slats between the lamp pairs
    box('Slat', (0.012, 0.02, 0.2), (-0.33 + i * 0.055, GRILLE_FACE - 0.005, 0.70), MESH, 0.003)
for i in range(4):   # lower intake: trapezoid opening with horizontal bars
    box('Intake', (1.36 - i * 0.06, 0.05, 0.035), (0, FY - 0.005, 0.37 + i * 0.045), TRIM, 0.008)  # wide at the bottom
box('IntakeBack', (1.30, 0.03, 0.2), (0, FY - 0.04, 0.43), MESH, 0.01)
for sx in (-1, 1):
    box('SideVent', (0.18, 0.03, 0.09), (sx * 0.78, FY - 0.005, 0.40), TRIM, 0.015)
    box('FrontMarker', (0.10, 0.03, 0.03), (sx * 0.85, FY - 0.03, 0.555), M('Amber', srgb('ff9a1a'), 0.3, emit=srgb('ff8a00')), 0.008)
box('Splitter', (1.90, 0.26, 0.05), (0, FY - 0.08, 0.27), TRIM, 0.02)

# ---------- rear ----------
box('TailPanel', (1.66, 0.04, 0.15), (0, -2.36, 0.84), TRIM, 0.01)
for sx in (-1, 1):  # split racetrack lamps: LED outline + dim fill per side
    xc = sx * 0.48
    box('TailFill', (0.60, 0.03, 0.09), (xc, -2.372, 0.84), TAILDIM, 0.006)
    for (w, h, dx, dz) in ((0.64, 0.02, 0, 0.05), (0.64, 0.02, 0, -0.05), (0.02, 0.12, 0.31, 0), (0.02, 0.12, -0.31, 0)):
        box('TailLED', (w, 0.035, h), (xc + dx, -2.38, 0.84 + dz), TAIL, 0.005)
box('Spoiler', (1.76, 0.14, 0.07), (0, -2.22, 1.085), TRIM, 0.015)
box('Diffuser', (1.70, 0.14, 0.12), (0, -2.33, 0.36), TRIM, 0.02)
for sx in (-1, 1):
    cyl('Exhaust', 0.065, 0.14, (sx * 0.56, -2.38, 0.33), CHROME, 'Y', bevel=0.006)
    cyl('ExhaustIn', 0.05, 0.142, (sx * 0.56, -2.38, 0.33), TRIM, 'Y', bevel=0)
cyl('FuelCap', 0.07, 0.03, (0.985, -1.80, 0.88), CHROME, 'X', bevel=0.005)

def plate(name, y, z, facing):
    box(name, (0.56, 0.015, 0.14), (0, y, z), PLATE, 0.01)
    t = bpy.data.curves.new(name + 'Text', 'FONT'); t.body = 'AMIRREZA'; t.size = 0.075
    t.align_x = 'CENTER'; t.align_y = 'CENTER'; t.extrude = 0.004
    to = obj(name + 'Text', t, [TRIM]); to.location = (0, y + facing * 0.012, z)
    to.rotation_euler = (math.pi / 2, 0, math.pi if facing > 0 else 0)
plate('PlateFront', 2.455, 0.43, 1)
plate('PlateRear', -2.38, 0.56, -1)

# ---------- side details ----------
side = {}
for sx in (-1, 1):
    side[sx] = [box('MirrorStalk', (0.10, 0.04, 0.03), (sx * 0.95, 0.42, 1.04), TRIM, 0.008),
                box('Mirror', (0.08, 0.17, 0.10), (sx * 1.02, 0.40, 1.07), PAINT, 0.025),
                box('Handle', (0.012, 0.15, 0.025), (sx * 0.995, -0.30, 0.86), CHROME, 0.004)]
    for k, (x, y) in WHEELS.items():  # red brake calipers (static, behind the spinning rims)
        if (x > 0) == (sx > 0):
            box('Caliper', (0.07, 0.13, 0.09), (sx * 0.825, y + 0.12, ZC + 0.15), CALIPER, 0.02)

# ---------- driver door: separate object, hinge at its front edge, pocket cut into body ----------
(dx0, dx1), (dy0, dy1), (dz0, dz1) = DOOR_BOX
dbox = box('cutDoor', (dx1 - dx0, dy1 - dy0, dz1 - dz0), ((dx0 + dx1) / 2, (dy0 + dy1) / 2, (dz0 + dz1) / 2), TRIM, 0)
src = body.copy(); src.data = body.data.copy(); col.objects.link(src)
m = src.modifiers.new('Door', 'BOOLEAN'); m.object = dbox; m.solver = 'EXACT'; m.operation = 'INTERSECT'
dg = bpy.context.evaluated_depsgraph_get()
dme = bpy.data.meshes.new_from_object(src.evaluated_get(dg)); bpy.data.objects.remove(src)
hinge = Vector((-0.97, dy1 - 0.02, 0.6))
dme.transform(__import__('mathutils').Matrix.Translation(-hinge))
door = obj('Door_L', dme, []); door.location = hinge
for p in door.data.polygons: p.use_smooth = True
door.modifiers.new('WN', 'WEIGHTED_NORMAL').keep_sharp = True
cutter(dbox, body)  # pocket reveals dark interior when the door swings
for o in side[-1][1:]:  # mirror stays on the body; handle rides with the door
    if o.name.startswith('Handle'):
        o.parent = door; o.location -= hinge

# ---------- interior: hollow tub behind the doors, seats, dash, wheel (seen when the driver door opens) ----------
CABIN_IN = M('Interior', srgb('8a7276'), 0.85)
LEATHER = M('Leather', srgb('4a3d41'), 0.6)
STITCH = M('Stitch', srgb('c41a26'), 0.5)
cutter(box('cutTub', (1.94, 1.80, 0.56), (0, -0.33, 0.69), CABIN_IN, 0), body)   # floor 0.41, lid at 0.97 under the glass
for sx, nm in ((-1, 'SeatL'), (1, 'SeatR')):
    x = sx * 0.42
    box(nm + 'Base', (0.50, 0.52, 0.14), (x, -0.42, 0.50), LEATHER, 0.04)
    box(nm + 'Back', (0.50, 0.12, 0.50), (x, -0.73, 0.78), LEATHER, 0.04, rot=(-0.22, 0, 0))
    box(nm + 'Insert', (0.22, 0.02, 0.40), (x, -0.665, 0.78), STITCH, 0.008, rot=(-0.22, 0, 0))
    box(nm + 'Bolster', (0.40, 0.11, 0.08), (x, -0.80, 1.06), LEATHER, 0.03, rot=(-0.22, 0, 0))
box('Dash', (1.66, 0.34, 0.20), (0, 0.38, 0.86), CABIN_IN, 0.05)
box('DashTop', (1.62, 0.22, 0.04), (0, 0.33, 0.97), LEATHER, 0.015)
box('Console', (0.22, 0.95, 0.18), (0, -0.15, 0.52), CABIN_IN, 0.03)
box('Shifter', (0.04, 0.04, 0.10), (0, 0.02, 0.66), CHROME, 0.01)
me = bpy.data.meshes.new('SteeringWheel'); bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=False, segments=28, radius1=0.17, radius2=0.17, depth=0.03)
bm.to_mesh(me); bm.free()
sw = obj('SteeringWheel', me, [LEATHER]); sw.location = (-0.42, 0.14, 0.86); sw.rotation_euler = (math.pi / 2 - 0.45, 0, 0)
sol = sw.modifiers.new('Th', 'SOLIDIFY'); sol.thickness = 0.03
smooth(sw)
cyl('SteeringColumn', 0.03, 0.26, (-0.42, 0.26, 0.82), CABIN_IN, 'Y', 12).rotation_euler = (math.pi / 2 - 0.45, 0, 0)
box('Gauges', (0.34, 0.03, 0.10), (-0.42, 0.24, 0.93), TRIM, 0.01, rot=(-0.3, 0, 0))

# ---------- wheels: one detailed mesh per wheel (fewer draw calls), under an empty for physics ----------
from mathutils import Matrix
TIREDET = M('TireLetter', srgb('55565a'), 0.7)
ROTOR = M('Rotor', srgb('8c8f94'), 0.35, metal=0.9)
WMATS = [TIRE, TIREDET, RIM, TRIM, CHROME, ROTOR]
T_TIRE, T_DET, T_RIM, T_DARK, T_CHROME, T_ROTOR = range(6)

def lathe_into(bm, prof, mi, steps=64, smooth=True):
    """Revolve a closed (x, r) profile around the X axis."""
    rings = [[bm.verts.new((x, -r * math.sin(a), r * math.cos(a))) for x, r in prof]
             for a in (2 * math.pi * j / steps for j in range(steps))]
    n = len(prof)
    for j in range(steps):
        A, B = rings[j], rings[(j + 1) % steps]
        for i in range(n):
            f = bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
            f.material_index = mi; f.smooth = smooth

def cube_into(bm, mat, mi):
    vs = bmesh.ops.create_cube(bm, size=1, matrix=mat)['verts']
    for f in {f for v in vs for f in v.link_faces}: f.material_index = mi

Rx = lambda a: Matrix.Rotation(a, 4, 'X')
Ry = lambda a: Matrix.Rotation(a, 4, 'Y')
Rz = lambda a: Matrix.Rotation(a, 4, 'Z')
T = lambda x, y, z: Matrix.Translation((x, y, z))
S = lambda x, y, z: Matrix.Diagonal((x, y, z, 1))

def wheel_mesh(name, s):
    bm = bmesh.new()
    # tire: rounded sidewalls, two centre ribs split by a groove, recessed shoulders for the blocks
    lathe_into(bm, [(-0.150, 0.290), (-0.163, 0.320), (-0.170, 0.350), (-0.167, 0.380), (-0.155, 0.400), (-0.135, 0.405),
                    (-0.062, 0.405), (-0.060, 0.420), (-0.012, 0.420), (-0.010, 0.408), (0.010, 0.408), (0.012, 0.420),
                    (0.060, 0.420), (0.062, 0.405), (0.135, 0.405), (0.155, 0.400), (0.167, 0.380), (0.170, 0.350),
                    (0.163, 0.320), (0.150, 0.290), (0.150, 0.280), (-0.150, 0.280)], T_TIRE, 72)
    for i in range(44):  # directional shoulder tread blocks
        a = 2 * math.pi * i / 44
        for side in (-1, 1):
            cube_into(bm, Rx(a) @ T(side * 0.099, 0, 0.412) @ Rz(side * 0.2) @ S(0.066, 0.046, 0.022), T_TIRE)
    for i in range(36):  # raised sidewall lettering (dashed band) on the outer face
        if i % 4 == 3: continue
        cube_into(bm, Rx(2 * math.pi * i / 36) @ T(s * 0.170, 0, 0.352) @ S(0.008, 0.022, 0.014), T_DET)
    # rim: dark barrel, machined lip, five split spokes dished toward the hub
    lathe_into(bm, [(-0.13, 0.25), (0.12, 0.25), (0.12, 0.27), (-0.13, 0.27)], T_DARK, 48)
    lathe_into(bm, [(s * 0.120, 0.268), (s * 0.150, 0.270), (s * 0.158, 0.284), (s * 0.150, 0.292), (s * 0.125, 0.288)], T_RIM, 64)
    for i in range(5):
        a = 2 * math.pi * i / 5
        for off in (-0.024, 0.024):
            cube_into(bm, Rx(a) @ T(s * 0.128, off, 0.175) @ Ry(s * 0.26) @ Rx(-off * 2) @ S(0.03, 0.03, 0.2), T_RIM)
    lathe_into(bm, [(s * 0.09, 0.0005), (s * 0.135, 0.0005), (s * 0.135, 0.07), (s * 0.12, 0.085), (s * 0.09, 0.085)], T_RIM, 32)
    lathe_into(bm, [(s * 0.135, 0.0005), (s * 0.146, 0.0005), (s * 0.146, 0.03), (s * 0.135, 0.036)], T_CHROME, 24)
    for i in range(5):  # lug nuts
        cube_into(bm, Rx(2 * math.pi * i / 5 + 0.6) @ T(s * 0.14, 0, 0.055) @ S(0.02, 0.018, 0.018), T_CHROME)
    # brake rotor sits inboard; the static caliper on the body grips it
    lathe_into(bm, [(s * -0.05, 0.08), (s * -0.02, 0.08), (s * -0.02, 0.205), (s * -0.05, 0.205)], T_ROTOR, 48)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    return obj(name, me, WMATS)

for k, (x, y) in WHEELS.items():
    w = bpy.data.objects.new('Wheel_' + k, None); col.objects.link(w); w.location = (x, y, WR)
    wheel_mesh('WheelMesh_' + k, 1 if x > 0 else -1).parent = w

# ---------- save / export ----------
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'car.blend'))
for o in list(col.objects):
    if o.name.startswith('cut'): o.hide_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'car.glb'), export_apply=True, use_visible=True)
if RENDER:
    try: scene.render.engine = 'BLENDER_EEVEE'
    except TypeError: scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x, scene.render.resolution_y = 960, 600
    scene.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('W'); scene.world = w
    w.node_tree.nodes['Background'].inputs[0].default_value = (*srgb('f2a27a'), 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    g = bpy.data.meshes.new('G'); bm = bmesh.new(); bmesh.ops.create_grid(bm, size=30); bm.to_mesh(g); bm.free()
    obj('Ground', g, [M('Sand', srgb('e3a56e'), 0.9)])
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); col.objects.link(sun)
    sun.data.energy = 4; sun.data.color = srgb('ffd2a0'); sun.data.angle = 0.2
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); col.objects.link(cam); scene.camera = cam
    cam.data.lens = 50
    views = {'34front': (5.2, 5.6, 2.2), 'side': (7.5, 0, 1.2), '34rear': (-5.0, -5.8, 2.4), 'front': (0, 7.5, 1.1), 'hero': (3.6, 4.4, 0.7), 'door': (-5.5, 2.5, 2.0), 'wheel': (2.6, 1.9, 0.5)}
    for n, p in views.items():
        if n == 'door': door.rotation_euler = (0, 0, math.radians(-60))
        cam.location = p
        tgt = Vector((0.86, 1.41, 0.42)) if n == 'wheel' else Vector((0, 0, 0.75))
        cam.rotation_euler = (tgt - Vector(p)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(OUT, f'render_{n}.png')
        bpy.ops.render.render(write_still=True)
