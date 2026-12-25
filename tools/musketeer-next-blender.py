"""Build the next musketeer for the combat range in Blender 5.2.
blender -b --factory-startup --python tools/musketeer-next-blender.py -- \
    art/musketeer-next.json output/musketeer-next --bake --png --detail=.75

The soldier is an articulated character: every part is rigidly bound to one joint of
the Quaternius Universal Animation Library skeleton (CC0), so its motion clips replay
in the engine without retargeting. Parts are exported in the axes of their joint:
Y up, +Z forward, +X is the soldier's left. Without --bake only geometry is exported.
--detail=.75 is the shipped mesh (about 14k triangles); 1.0 is the 20k close-up
reference. --debug adds atlas statistics and bake probes, --head-only and --skull-only
build a fragment for a quick look.
"""
import sys, json, base64
from array import array
from pathlib import Path
from math import sin, cos, pi, tau, exp, sqrt, copysign
import bpy
import bmesh
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = Path(argv[0]) if len(argv) > 0 and argv[0] else None
PREVIEW = Path(argv[1]) if len(argv) > 1 and argv[1] else None
FLAGS = set(argv[2:])
BAKE = '--bake' in FLAGS
FEATHER = '--no-feather' not in FLAGS
DETAIL = next((float(a.split('=')[1]) for a in argv if a.startswith('--detail=')), 1.0)


def cuts(n):
    """Segment count scaled by --detail, so one script gives near and far soldiers."""
    return max(3, round(n * DETAIL))

# Joint positions of the Universal Animation Library rest pose (a T-pose) in
# Blender axes. Every parent is listed before its children.
JOINTS = [
    ('root', None, (0, 0, 0)),
    ('pelvis', 'root', (0, .050, .917)),
    ('spine_01', 'pelvis', (0, .016, 1.051)),
    ('spine_02', 'spine_01', (0, 0, 1.174)),
    ('spine_03', 'spine_02', (0, .005, 1.315)),
    ('neck_01', 'spine_03', (0, .011, 1.488)),
    ('Head', 'neck_01', (0, -.005, 1.569)),
    ('clavicle_l', 'spine_03', (.019, -.071, 1.458)),
    ('upperarm_l', 'clavicle_l', (.192, .065, 1.441)),
    ('lowerarm_l', 'upperarm_l', (.466, .070, 1.441)),
    ('hand_l', 'lowerarm_l', (.739, .065, 1.441)),
    ('clavicle_r', 'spine_03', (-.019, -.071, 1.458)),
    ('upperarm_r', 'clavicle_r', (-.192, .065, 1.441)),
    ('lowerarm_r', 'upperarm_r', (-.466, .070, 1.441)),
    ('hand_r', 'lowerarm_r', (-.739, .065, 1.441)),
    ('thigh_l', 'pelvis', (.089, -.001, .932)),
    ('calf_l', 'thigh_l', (.089, .001, .532)),
    ('foot_l', 'calf_l', (.089, .036, .104)),
    ('ball_l', 'foot_l', (.089, -.113, .015)),
    ('thigh_r', 'pelvis', (-.089, -.001, .932)),
    ('calf_r', 'thigh_r', (-.089, .001, .532)),
    ('foot_r', 'calf_r', (-.089, .036, .104)),
    ('ball_r', 'foot_r', (-.089, -.113, .015)),
]
J = {name: Vector(p) for name, _, p in JOINTS}
JOINT_INDEX = {name: i for i, (name, _, _) in enumerate(JOINTS)}

# Preview colours in sRGB hex. The tint column marks the two materials that are
# grey in the game atlas and take the regiment colour from per-team vertex
# colours in the engine: 1 coat, 2 facing.
PALETTE = dict(
    skin=(0xc98f6f, 0), skin_dark=(0xa86a52, 0), hair=(0x4a3222, 0), felt=(0x2b2825, 0),
    hat_trim=(0xe2d6b0, 0), ribbon=(0x1d1b1f, 0), coat=(0x2f5f9c, 1), facing=(0xb0432f, 2),
    linen=(0xe8dfc8, 0), buff=(0xb39b72, 0), leather=(0x2f241d, 0), gaiter=(0x45413a, 0),
    brass=(0xc9a04a, 0), steel=(0x9ea6aa, 0), barrel=(0x3c4247, 0), wood=(0x6b4a30, 0),
    feather=(0xeee6d2, 0), sole=(0x1c1714, 0))
MATERIALS = list(PALETTE)
METAL = {'brass', 'steel', 'barrel'}
M = {name: i for i, name in enumerate(MATERIALS)}

# ---------------------------------------------------------------- geometry helpers

def loft(rings, n=24, arc=None, cap=(False, False), warp=None):
    """Superellipse rings joined into a shell. A ring is
    (z, half-width, front, back, power-front, power-back, cx, cy); the last four are
    optional. Rings run bottom to top, "front" is -Y and angle 0 is the front.
    An arc leaves the shell open between two angles."""
    n = cuts(n)
    closed = arc is None
    rows = []
    for ring in rings:
        z, hx, front, back = ring[:4]
        pf, pb = (tuple(ring[4:6]) + (2.0, 2.0))[:2]
        cx, cy = (tuple(ring[6:8]) + (0.0, 0.0))[:2]
        # An arc may depend on height, which lets an opening taper.
        a0, a1 = arc(z) if callable(arc) else ((0.0, tau) if closed else arc)
        row = []
        for i in range(n if closed else n + 1):
            a = a0 + (a1 - a0) * (i / n)
            s, c = sin(a), cos(a)
            depth, power = (front, pf) if c >= 0 else (back, pb)
            p = Vector((cx + hx * copysign(abs(s) ** (2 / power), s),
                        cy - depth * copysign(abs(c) ** (2 / power), c), z))
            row.append(warp(p, a) if warp else p)
        if closed:
            row.append(row[0].copy())    # the seam column again, so the closing quad does not fold back over the island
        rows.append(row)
    count = n + 1
    verts = [p for row in rows for p in row]
    # Texels by arc length: a column follows the mean distance around the shell, a row is a height.
    along = [0.0] * count
    for row in rows:
        run = 0.0
        for i in range(count):
            if i:
                run += (row[i] - row[i - 1]).length
            along[i] += run / len(rows)
    z0 = rows[0][0].z
    uvs = [(along[i], p.z - z0) for row in rows for i, p in enumerate(row)]
    faces = []
    for j in range(len(rows) - 1):
        for i in range(n):
            k = i + 1
            faces.append((j * count + i, j * count + k, (j + 1) * count + k, (j + 1) * count + i))
    for which, enabled in enumerate(cap):
        if not enabled:
            continue
        row = rows[which]
        centre = Vector((sum(p.x for p in row[:n]) / n, sum(p.y for p in row[:n]) / n, row[0].z))
        ci = len(verts)
        verts.append(centre)
        # The cap is a fan whose apex sits beyond the end row: every triangle then owns
        # texels. A fan lying on the row itself has none, which derails the bake.
        uvs.append((along[-1] / 2, row[0].z - z0 + along[-1] / (4 * pi) * (-1 if which == 0 else 1)))
        base = which * count
        for i in range(n):
            k = i + 1
            faces.append((ci, base + k, base + i) if which == 0 else (ci, base + i, base + k))
    return verts, faces, uvs


def tube(points, n=8, close=(True, True)):
    """Sweep an ellipse along a path. Points are (centre, radius, radius)."""
    n = cuts(n)
    pts = [Vector(p[0]) for p in points]
    radii = [(p[1], p[2]) for p in points]
    runs = [0.0]
    for a, b in zip(pts, pts[1:]):
        runs.append(runs[-1] + (b - a).length)
    girth = sum(tau * sqrt(r[0] * r[1]) for r in radii) / len(radii)
    verts, faces, uvs, prev = [], [], [], None
    for i, c in enumerate(pts):
        tangent = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        ref = Vector((0, 1, 0)) if abs(tangent.y) < .89 else Vector((1, 0, 0))
        u = tangent.cross(ref).normalized() if prev is None else (prev - tangent * prev.dot(tangent)).normalized()
        prev = u
        w = tangent.cross(u)
        ring = n + 1                  # the last point closes the ring in texels only, like the seam column of a loft
        for j in range(ring):
            a = j * tau / n
            verts.append(c + u * (cos(a) * radii[i][0]) + w * (sin(a) * radii[i][1]))
            uvs.append((j / n * girth, runs[i]))
    for j in range(len(pts) - 1):
        for i in range(n):
            k = i + 1
            faces.append((j * ring + i, j * ring + k, (j + 1) * ring + k, (j + 1) * ring + i))
    if close[0]:
        ci = len(verts)
        verts.append(pts[0])
        uvs.append((girth / 2, -girth / 4))
        faces += [(ci, i + 1, i) for i in range(n)]
    if close[1]:
        base, ci = (len(pts) - 1) * ring, len(verts)
        verts.append(pts[-1])
        uvs.append((girth / 2, runs[-1] + girth / 4))
        faces += [(ci, base + i, base + i + 1) for i in range(n)]
    return verts, faces, uvs


def sphere(centre, radii, seg=10, rings=6, axis=None):
    """A smooth blob: a squashed sphere is a button, a plain one fills a joint."""
    c = Vector(centre)
    rot = Matrix.Identity(3)
    if axis is not None:
        rot = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized()).to_matrix()
    seg, rings = cuts(seg), max(3, round(rings * DETAIL))
    mean = sum(radii) / 3
    ring = seg + 1                  # the seam column again, so the closing quad does not fold back over the island
    verts, faces, uvs = [], [], []
    for r in range(1, rings):
        t = pi * r / rings
        for s in range(ring):
            a = tau * s / seg
            verts.append(c + rot @ Vector((sin(t) * cos(a) * radii[0], sin(t) * sin(a) * radii[1], cos(t) * radii[2])))
            uvs.append((a * sin(t) * mean, t * mean))
    top, bottom = len(verts), len(verts) + 1
    verts += [c + rot @ Vector((0, 0, radii[2])), c + rot @ Vector((0, 0, -radii[2]))]
    # Poles sit beyond the first and last rings, so each fan triangle owns texels.
    step = pi * mean / rings
    uvs += [(pi * sin(pi / rings) * mean, -step), (pi * sin(pi * (rings - 1) / rings) * mean, pi * mean + step)]
    for r in range(rings - 2):
        for s in range(seg):
            k = s + 1
            faces.append((r * ring + s, r * ring + k, (r + 1) * ring + k, (r + 1) * ring + s))
    for s in range(seg):
        faces.append((top, s + 1, s))
        faces.append((bottom, (rings - 2) * ring + s, (rings - 2) * ring + s + 1))
    return verts, faces, uvs


def grid(rows, flip=False):
    """Quad sheet from a matrix of points; rows may be open or closed by the caller."""
    verts = [Vector(p) for row in rows for p in row]
    w = len(rows[0])
    along, down = [0.0] * w, [0.0]
    for row in rows:
        run = 0.0
        for i in range(w):
            if i:
                run += (row[i] - row[i - 1]).length
            along[i] += run / len(rows)
    for a, b in zip(rows, rows[1:]):
        down.append(down[-1] + sum((q - p).length for p, q in zip(a, b)) / w)
    uvs = [(along[i], down[j]) for j in range(len(rows)) for i in range(w)]
    faces = []
    for j in range(len(rows) - 1):
        for i in range(w - 1):
            q = (j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i)
            faces.append(tuple(reversed(q)) if flip else q)
    return verts, faces, uvs


def lerp_table(table, z):
    """Interpolate the value columns of (z, values...) profile rows."""
    if z <= table[0][0]:
        return table[0][1:]
    for a, b in zip(table, table[1:]):
        if z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            return tuple(x + (y - x) * t for x, y in zip(a[1:], b[1:]))
    return table[-1][1:]


def frame(origin, axis_x, axis_y, axis_z):
    """Local-to-world matrix from three axis columns."""
    m = Matrix((axis_x, axis_y, axis_z)).transposed().to_4x4()
    m.translation = Vector(origin)
    return m


def limb_frame(origin, along):
    """Limb frame: local +Z runs along the limb away from the body and +X is up.
    Local Y follows from the right-hand rule, so it points forward on one side
    of the body and backward on the other; only the thumb cares."""
    x, z = Vector((0, 0, 1)), Vector(along).normalized()
    return frame(origin, x, z.cross(x), z)

# ---------------------------------------------------------------- parts

parts = []


class Part:
    """A rigid piece of the soldier bound to one joint. Pieces are authored in
    world space unless a limb frame is given; the pivot is the export origin."""
    def __init__(self, name, joint, pivot=None, transform=None):
        self.name, self.joint = name, joint
        self.pivot = Vector(pivot) if pivot is not None else J[joint]
        self.frame = transform if transform is not None else Matrix.Identity(4)
        self.pieces = []
        parts.append(self)

    def add(self, geometry, material, thickness=0.0, lining=None):
        verts, faces, uvs = geometry
        self.pieces.append(dict(verts=verts, faces=faces, uvs=uvs, material=M[material],
                                lining=M[lining] if lining else None, thickness=thickness))
        return self


def coat_ring(z, grow=1.0, extra=0.0, table=None):
    hx, front, back, pf, pb = lerp_table(table or COAT, z)
    return (z, hx * grow + extra, front * grow + extra, back * grow + extra, pf, pb)


def coat_point(z, a, out=0.0, table=None):
    """A point on the coat surface: height, angle (0 front, towards +X), offset."""
    hx, front, back, pf, pb = lerp_table(table or COAT, z)
    s, c = sin(a), cos(a)
    depth, power = (front, pf) if c >= 0 else (back, pb)
    return Vector(((hx + out) * copysign(abs(s) ** (2 / power), s),
                   -(depth + out) * copysign(abs(c) ** (2 / power), c), z))


def wrinkle(p, a):
    """Small irregularity so cloth is not a body of revolution."""
    k = 1 + .012 * sin(6 * a + 21 * p.z) + .008 * sin(11 * a - 33 * p.z + 1.3)
    return Vector((p.x * k, p.y * k, p.z))


def build_torso():
    """Justaucorps in three shells with hidden plugs, a waistcoat and belts."""
    segments = [('coat_waist', 'spine_01', 1.072, 1.174, None, (1.196, .94)),
                ('coat_chest', 'spine_02', 1.174, 1.315, (1.152, .94), (1.337, .94)),
                ('coat_yoke', 'spine_03', 1.315, 1.505, (1.293, .94), None)]
    for name, joint, lo, hi, plug_lo, plug_hi in segments:
        p = Part(name, joint)
        levels = sorted({lo, hi, *(lo + .03 * k for k in range(1, int((hi - lo) / .03) + 1)), 1.405})
        levels = [z for z in levels if lo <= z <= hi]
        rows = [coat_ring(z) for z in levels]
        if plug_lo:
            rows.insert(0, coat_ring(*plug_lo))
        if plug_hi:
            rows.append(coat_ring(*plug_hi))
        # Rows are split where the opening closes; both shells share that row.
        closed = [r for r in rows if r[0] >= 1.405]
        opened = [r for r in rows if r[0] <= 1.405]
        if len(closed) > 1:
            p.add(loft(closed, 28, cap=(False, True), warp=wrinkle), 'coat', .006, 'facing')
        if len(opened) > 1:
            p.add(loft(opened, 14, arc=lambda z: (gap(z), pi), warp=wrinkle), 'coat', .006, 'facing')
            p.add(loft(opened, 14, arc=lambda z: (pi, tau - gap(z)), warp=wrinkle), 'coat', .006, 'facing')
    # --- waistcoat seen through the opening and below the waist
    for name, joint, lo, hi in [('vest_hips', 'pelvis', .800, 1.051), ('vest_belly', 'spine_01', 1.030, 1.174),
                                ('vest_chest', 'spine_02', 1.174, 1.315), ('vest_yoke', 'spine_03', 1.315, 1.415)]:
        p = Part(name, joint)
        levels = sorted({lo, hi, *(lo + .04 * k for k in range(1, int((hi - lo) / .04) + 1))})
        rows = [coat_ring(z, .955, -.004) for z in levels if lo <= z <= hi]
        if lo < .95:      # the waistcoat's own skirt flares under the coat's, seen through the opening
            rows = [skirt_ring(z, .94, -.004) for z in levels if lo <= z <= hi]
        p.add(loft(rows, 20, cap=(lo < .95, False), warp=wrinkle), 'facing')
        for z in (1.395, 1.345, 1.295, 1.245, 1.195, 1.145, 1.095):
            if lo <= z <= hi:
                front = coat_ring(z, .955, -.004)[2]
                p.add(sphere((0, -front - .004, z), (.0068, .0068, .0046), 10, 5, axis=(0, -1, 0)), 'brass')
    # --- facings and brass buttons along the coat opening, the yoke carries the collar
    for owner_name, z0, z1 in (('coat_waist', 1.076, 1.174), ('coat_chest', 1.174, 1.315), ('coat_yoke', 1.315, 1.405)):
        owner = next(q for q in parts if q.name == owner_name)
        for sign in (1, -1):
            rows = []
            for k in range(7):
                z = z0 + (z1 - z0) * k / 6
                reach = max(.13, coat_ring(z)[1])
                a0, a1 = gap(z) + .004 / reach, gap(z) + .034 / reach
                rows.append([coat_point(z, sign * a0, .003), coat_point(z, sign * a1, .003)])
            owner.add(grid(rows, flip=sign < 0), 'facing')
            for k in range(3):
                z = z0 + (z1 - z0) * (k + .5) / 3
                a = sign * (gap(z) + .019 / max(.13, coat_ring(z)[1]))
                owner.add(sphere(coat_point(z, a, .0065), (.0072, .0072, .0046), 10, 5,
                                 axis=(coat_point(z, a).x, coat_point(z, a).y, 0)), 'brass')
    yoke = next(q for q in parts if q.name == 'coat_yoke')
    yoke.add(loft([(1.487, .091, .087, .092), (1.515, .094, .090, .095), (1.537, .095, .091, .096)],
                  22, arc=(math_radians(38), math_radians(322))), 'facing', .005)
    # --- neck with its linen stock
    p = Part('neck', 'neck_01')
    p.add(loft([(1.462, .057, .054, .057), (1.510, .055, .052, .055), (1.556, .054, .053, .054)], 16), 'skin')
    p.add(loft([(1.494, .076, .072, .077), (1.506, .079, .076, .080), (1.518, .080, .078, .081), (1.533, .076, .075, .077), (1.548, .072, .072, .072)],
               24, warp=wrinkle), 'linen')
    p.add(sphere((0, -.066, 1.512), (.020, .015, .018), 10, 5), 'linen')
    p.add(sphere((0, -.062, 1.478), (.017, .010, .030), 8, 5), 'linen')
    # --- waist belt over the coat, with a brass buckle
    p = Part('belt', 'spine_01')
    p.add(loft([(1.036, .172, .129, .117, 2.3, 2.2), (1.098, .174, .131, .119, 2.3, 2.2)], 30), 'leather', .004)
    p.add(tube([((x, -.135, z), .0035, .0035) for x, z in ((-.026, 1.042), (.026, 1.042), (.026, 1.090), (-.026, 1.090), (-.026, 1.042))], 6), 'brass')
    # --- crossbelt from the left shoulder to the right hip, one strip per coat segment
    for behind, flip in ((False, False), (True, True)):
        path = [coat_point(1.470 + (1.076 - 1.470) * k / 24, pi - a if behind else a, .007)
                for k, a in enumerate(.62 - (.62 + .70) * k / 24 for k in range(25))]
        def owner_of(point):
            return next(q for q in parts if q.name.startswith('coat') and min(v.z for piece in q.pieces for v in piece['verts']) <= point.z
                        and max(v.z for piece in q.pieces for v in piece['verts']) >= point.z)
        runs = []
        for a, b in zip(path, path[1:]):
            owner = owner_of((a + b) / 2)
            if not runs or runs[-1][0] is not owner:
                runs.append((owner, [a, b]))
            else:
                runs[-1][1].append(b)
        for owner, points in runs:
            rows = []
            for i, a in enumerate(points):
                d = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
                side_vec = d.cross(Vector((a.x, a.y, 0)).normalized()).normalized()
                rows.append([a - side_vec * .027, a + side_vec * .027])
            owner.add(grid(rows, flip), 'buff')
    chest = next(q for q in parts if q.name == 'coat_chest')
    c = coat_point(1.27, 0, .012)
    chest.add(tube([((x, c.y, z), .0035, .0035) for x, z in ((c.x - .022, c.z - .017), (c.x - .022, c.z + .017), (c.x + .022, c.z + .017),
                                                              (c.x + .022, c.z - .017), (c.x - .022, c.z - .017))], 6), 'brass')


def math_radians(degrees):
    return degrees * pi / 180


# Justaucorps worn open over a long waistcoat: half-width, front and back depth and
# the power of the section (flatter panels than a tube), by height.
COAT = [(1.030, .160, .118, .108, 2.3, 2.2), (1.060, .164, .121, .110, 2.3, 2.2),
        (1.110, .171, .124, .113, 2.3, 2.2), (1.174, .179, .127, .116, 2.4, 2.2),
        (1.240, .188, .131, .120, 2.5, 2.2), (1.315, .199, .134, .124, 2.6, 2.2),
        (1.370, .206, .132, .126, 2.6, 2.2), (1.415, .209, .120, .122, 2.4, 2.2),
        (1.450, .198, .104, .110, 2.3, 2.2), (1.480, .150, .090, .096, 2.2, 2.2),
        (1.505, .096, .080, .086, 2.2, 2.2)]


def gap(z):
    """Half-angle of the open coat front: buttoned chest, open below."""
    if z >= 1.405:
        return 0.0
    if z >= 1.060:
        return math_radians(17) * (1.405 - z) / (1.405 - 1.060)
    return math_radians(17) + math_radians(13) * (1.060 - z) / (1.060 - .520)

def placed(geometry, centre, rotation):
    """Move finished geometry as one rigid thing, for a tilted hat."""
    c = Vector(centre)
    return [c + rotation @ (Vector(v) - c) for v in geometry[0]], geometry[1], geometry[2]


def face_warp(p, a):
    """Brow ridge, eye sockets, cheekbones, mouth and chin in the profile."""
    def bump(x, z, rx, rz):
        return exp(-((abs(p.x) - x) / rx) ** 2 - ((p.z - z) / rz) ** 2)
    depth = (.007 * bump(.038, .098, .034, .011) - .006 * bump(.032, .073, .019, .010) + .005 * bump(.054, .054, .022, .016)
             + .005 * bump(0, .020, .030, .020) + .006 * bump(0, -.020, .022, .014))
    p.y -= depth * max(0.0, cos(a)) ** 1.5
    return p


def hair_warp(p, a):
    """The front edge of the hair rises into a hairline above the brow; the nape stays low."""
    lift = (.03 + .145 * max(0.0, cos(a)) ** .8) * max(0.0, 1 - (p.z + .012) / .11)
    return Vector((p.x, p.y, p.z + lift))


def build_head():
    """Head with its own hair and queue, and a cocked hat with a bound edge.
    Authored around the head joint: chin below it, crown 0.21 above."""
    p = Part('head', 'Head', transform=Matrix.Translation(J['Head']))
    skull = [(-.034, .020, .028, .018, 2.0, 2.0, 0, -.030), (-.022, .030, .042, .030, 2.0, 2.0, 0, -.026),
             (.000, .046, .066, .058, 2.1, 2.0, 0, -.014), (.028, .062, .082, .076, 2.2, 2.0, 0, -.006),
             (.052, .071, .089, .086, 2.4, 2.0, 0, -.002), (.074, .075, .086, .092, 2.6, 2.0, 0, 0),
             (.094, .075, .084, .096, 2.6, 2.0, 0, .002), (.125, .072, .079, .098, 2.3, 2.0, 0, .006),
             (.160, .062, .068, .092, 2.0, 2.0, 0, .012), (.190, .044, .050, .072, 2.0, 2.0, 0, .016),
             (.208, .016, .018, .026, 2.0, 2.0, 0, .018)]
    p.add(loft(skull, 32, cap=(True, True), warp=face_warp), 'skin')
    p.add(tube([((0, -.088, .094), .008, .008), ((0, -.100, .074), .009, .010), ((0, -.110, .052), .012, .012),
                ((0, -.104, .040), .014, .008)], 8), 'skin')
    for s in (1, -1):
        p.add(sphere((s * .077, .012, .052), (.006, .017, .026), 8, 5), 'skin_dark')
        p.add(tube([((s * .006, -.106, .042), .006, .005), ((s * .028, -.101, .037), .005, .004),
                    ((s * .047, -.087, .031), .0015, .002)], 7), 'hair')
        p.add(tube([((s * .075, -.022, .092), .007, .012), ((s * .077, -.016, .052), .006, .011),
                    ((s * .073, -.008, .022), .004, .006)], 6), 'hair')
    hair = [(-.012, .080, .077, .102, 2.4, 2.0, 0, .006), (.050, .083, .085, .106, 2.5, 2.0, 0, .008),
            (.110, .085, .085, .108, 2.4, 2.0, 0, .008), (.160, .074, .074, .098, 2.2, 2.0, 0, .012),
            (.200, .050, .050, .070, 2.1, 2.0, 0, .016), (.216, .012, .013, .018, 2.0, 2.0, 0, .018)]
    p.add(loft(hair, 30, cap=(False, True), warp=hair_warp), 'hair')
    p.add(tube([((0, .096, .030), .024, .020), ((0, .104, -.020), .020, .017), ((0, .106, -.090), .017, .015),
                ((0, .100, -.160), .014, .012), ((0, .088, -.215), .006, .005)], 9), 'hair')
    for s in (1, -1):
        p.add(sphere((s * .020, .100, .026), (.017, .006, .009), 8, 4), 'ribbon')
    # Cocked hat. Its bound edge is a rounded triangle at brow level with the corners
    # flopping down; three flat faces climb from the sides to a point below the crown
    # top, so the crown swallows their upper parts and only its cap shows above them.
    zb = .124
    centre = Vector((0, .014, zb))
    turn = Matrix.Rotation(math_radians(-7), 3, 'X') @ Matrix.Rotation(math_radians(10), 3, 'Z')
    reach, fillet, top = .300, .060, .110
    def edge(a):
        """Point of the bound edge at angle a from the front: straight sides, filleted corners."""
        side = (a + pi / 3) % (2 * pi / 3) - pi / 3
        r = reach * .5 / cos(side)
        if abs(side) > pi / 3 - math_radians(15):
            phi = copysign(pi / 3 - abs(side), side)
            d = reach - 2 * fillet
            r = d * cos(phi) + sqrt(fillet ** 2 - (d * sin(phi)) ** 2)
        return Vector((r * sin(a), .014 - r * cos(a), zb - .014 * max(0.0, cos(3 * a)) ** 12))
    peak = Vector((0, .014, zb + top))
    def face(a, v):
        """Point of a brim face: 0 at the bound edge, 1 at the peak."""
        return edge(a) * (1 - v) + peak * v
    def face_normal(a, v):
        n = (face(a + .01, v) - face(a - .01, v)).cross(face(a, v + .01) - face(a, v - .01)).normalized()
        return n if n.dot(face(a, v)) > 0 else -n
    steps = max(12, round(60 * DETAIL))
    angles = [tau * i / steps for i in range(steps + 1)]
    p.add(placed(grid([[face(a, v) for a in angles] for v in (0, .2, .42, .66, .9)]), centre, turn), 'felt', .004)
    p.add(placed(tube([(face(a, 0), .006, .0055) for a in angles], 5, close=(False, False)), centre, turn), 'hat_trim')
    crown = [(zb - .010, .098, .102, .114, 2.2, 2.2, 0, .014), (zb + .028, .100, .104, .116, 2.2, 2.2, 0, .016),
             (zb + .058, .090, .093, .104, 2.2, 2.2, 0, .018), (zb + .082, .074, .076, .085, 2.1, 2.1, 0, .018),
             (zb + .098, .046, .048, .052, 2.0, 2.0, 0, .018), (zb + .104, .012, .012, .013, 2.0, 2.0, 0, .018)]
    p.add(placed(loft(crown, 24, cap=(True, True)), centre, turn), 'felt')
    # Cockade on the left front face, a plume tucked where the left face meets the crown.
    cock, out = face(.73, .2), face_normal(.73, .2)
    p.add(placed(sphere(cock + out * .003, (.022, .022, .006), 10, 5, axis=out), centre, turn), 'linen')
    p.add(placed(sphere(cock + out * .008, (.0085, .0085, .005), 8, 4, axis=out), centre, turn), 'brass')
    if FEATHER:
        base = face(1.0, .3)
        quill = [(base, .0025, .006), (base + Vector((.010, .028, .066)), .004, .015), (base + Vector((.018, .088, .136)), .0045, .021),
                 (base + Vector((.018, .168, .190)), .0035, .017), (base + Vector((.010, .252, .216)), .0015, .005)]
        p.add(placed(tube(quill, 6), centre, turn), 'feather')


def build_arms():
    """Sleeves with wide cuffs over linen shirt cuffs, and hands that already grip."""
    for side in ('l', 'r'):
        shoulder, elbow, wrist = J['upperarm_' + side], J['lowerarm_' + side], J['hand_' + side]
        along = (elbow - shoulder).normalized()
        p = Part('upperarm_' + side, 'upperarm_' + side, transform=limb_frame(shoulder, along))
        p.add(loft([(-.042, .070, .070, .074), (-.012, .081, .077, .081), (.028, .079, .076, .080), (.075, .070, .069, .072),
                    (.130, .064, .064, .067), (.190, .060, .061, .063), (.240, .058, .059, .061), (.288, .057, .058, .060)],
                   18, cap=(True, True), warp=wrinkle), 'coat')
        p = Part('lowerarm_' + side, 'lowerarm_' + side, transform=limb_frame(elbow, along))
        p.add(sphere((0, 0, 0), (.057, .058, .052), 12, 6), 'coat')
        p.add(loft([(-.020, .056, .057, .059), (.010, .058, .059, .061), (.060, .056, .057, .059), (.110, .054, .055, .057),
                    (.132, .054, .055, .057)], 18, cap=(True, False), warp=wrinkle), 'coat')
        p.add(loft([(.126, .056, .057, .059), (.140, .062, .063, .066), (.180, .068, .069, .072), (.206, .071, .072, .075),
                    (.212, .066, .067, .070), (.204, .052, .053, .056)], 18), 'facing')
        for x, z in ((.066, .152), (.069, .174), (.071, .196)):
            p.add(sphere((x, 0, z), (.0045, .0045, .0045), 8, 4), 'brass')
        p.add(loft([(.198, .049, .050, .052), (.230, .047, .048, .050), (.262, .046, .047, .049)], 16), 'linen')
        build_hand('hand_' + side, limb_frame(wrist, along), 1 if side == 'l' else -1)


def build_hand(name, transform, forward):
    """A hand that already grips: palm, four curled fingers and an opposed thumb.
    The back of the hand is local +X, so it faces up in the T-pose; fingers curl down."""
    p = Part(name, name, transform=transform)
    p.add(loft([(-.006, .030, .016, .016), (.012, .037, .015, .016), (.045, .041, .014, .015), (.074, .039, .013, .014),
                (.086, .035, .012, .013)], 12, cap=(True, True)), 'skin')
    for i, x in enumerate((-.028, -.010, .008, .026)):
        length = (.93, 1.0, .97, .87)[i]
        path = [(x, 0, .084), (x, 0, .112), (x * .98, 0, .128), (x * .96 - .013, 0, .136 * length + .004),
                (x * .94 - .030, 0, .138 * length), (x * .92 - .041, 0, .126 * length)]
        p.add(tube([(q, r, r) for q, r in zip(path, (.0086, .0082, .0078, .0074, .0066, .0035))], 6, close=(False, True)), 'skin')
    thumb = [( -.006, forward * .030, .028), (-.018, forward * .047, .052), (-.023, forward * .043, .078), (-.017, forward * .032, .094)]
    p.add(tube([(q, r, r) for q, r in zip(thumb, (.0105, .0095, .0085, .005))], 7, close=(False, True)), 'skin')


def build_legs():
    """Baggy buff breeches gathered at the knee, buttoned gaiters, buckled shoes."""
    for side, x in (('l', .089), ('r', -.089)):
        p = Part('thigh_' + side, 'thigh_' + side)
        thigh = ((.975, .088, .092, .096), (.940, .102, .106, .110), (.880, .107, .109, .112), (.800, .103, .105, .108), (.720, .096, .098, .101),
                 (.640, .090, .091, .094), (.580, .085, .085, .088), (.550, .081, .081, .084), (.526, .079, .079, .082))
        p.add(loft([(z, hx, f, b, 2.2, 2.2, x, 0) for z, hx, f, b in thigh], 18, cap=(True, False), warp=wrinkle), 'buff')
        p = Part('calf_' + side, 'calf_' + side)
        rows = ((.556, .083, .083, .086, 0), (.522, .081, .081, .084, 0), (.500, .075, .078, .088, .002), (.440, .072, .077, .092, .006),
                (.380, .067, .073, .086, .012), (.320, .061, .065, .072, .018), (.250, .055, .057, .060, .024), (.180, .049, .050, .052, .030),
                (.120, .044, .045, .047, .034), (.090, .043, .045, .047, .036))
        gaiter = [(z, hx, f, b, 2.2, 2.2, x, cy) for z, hx, f, b, cy in rows]
        p.add(loft(gaiter[:2], 18), 'leather')
        p.add(loft(gaiter[1:], 18, warp=wrinkle), 'gaiter')
        for z, r in ((.500, .075), (.445, .0715), (.390, .0665), (.335, .0605), (.280, .0565)):
            p.add(sphere((x + copysign(r + .001, x), .008, z), (.004, .0045, .0045), 8, 4), 'brass')
        build_shoe(side, x)


def build_shoe(side, x):
    """Shoe in two rigid pieces so the toe can bend at the ball of the foot."""
    # +Z forward, -Y up. The frame stands on the floor: the sole is modelled at
    # local y = 0, so its origin is under the ankle joint, not in it.
    ankle = J['foot_' + side]
    transform = frame(Vector((ankle.x, ankle.y, 0)), (-1, 0, 0), (0, 0, -1), (0, -1, 0))
    def rings(rows):
        return [(z, hx, (top - bottom) / 2, (top - bottom) / 2, 2.6, 2.0, 0, -(top + bottom) / 2)
                for z, hx, bottom, top in rows]
    heel = Part('foot_' + side, 'foot_' + side, transform=transform)
    heel.add(loft(rings(((-.064, .034, .000, .052), (-.040, .037, .000, .075), (.000, .040, .000, .094), (.040, .045, .000, .086), (.062, .047, .000, .076))),
                  14, cap=(True, True)), 'leather')
    heel.add(loft(rings(((-.064, .036, .000, .013), (.062, .049, .000, .013))), 14, cap=(True, True)), 'sole')
    heel.add(loft(rings(((-.064, .034, .000, .032), (-.012, .036, .000, .032))), 12, cap=(True, True)), 'sole')
    corners = ((-.017, -.095, .020), (.017, -.095, .020), (.017, -.085, .048), (-.017, -.085, .048), (-.017, -.095, .020))
    heel.add(tube([(q, .0028, .0028) for q in corners], 6, close=(False, False)), 'brass')
    toe = Part('ball_' + side, 'ball_' + side, transform=transform)
    toe.add(loft(rings(((.050, .047, .000, .080), (.085, .050, .000, .064), (.140, .052, .000, .046), (.190, .043, .000, .036), (.221, .022, .004, .026))),
                 14, cap=(True, True)), 'leather')
    toe.add(loft(rings(((.050, .049, .000, .013), (.085, .052, .000, .013), (.140, .054, .000, .013), (.190, .045, .000, .013), (.221, .024, .004, .013))),
                 14, cap=(True, True)), 'sole')

# ---------------------------------------------------------------- skirts, hips, musket

# Coat skirt profile by height, rows ascending like every table here: half-width,
# front and back depth, powers of the section.
SKIRT = [(.520, .236, .198, .182, 2.3, 2.2), (.600, .229, .192, .176, 2.3, 2.2), (.700, .219, .183, .168, 2.3, 2.2),
         (.800, .208, .172, .158, 2.3, 2.2), (.880, .196, .158, .145, 2.3, 2.2), (.960, .180, .140, .128, 2.3, 2.2),
         (1.030, .161, .116, .107, 2.3, 2.2), (1.085, .158, .112, .104, 2.3, 2.2)]


def skirt_ring(z, grow=1.0, extra=0.0):
    hx, front, back, pf, pb = lerp_table(SKIRT, z)
    return (z, hx * grow + extra, front * grow + extra, back * grow + extra, pf, pb)


def vent(z):
    """Half-angle of the skirt's back vent, closed at the waist."""
    return math_radians(7) * (1.085 - z) / (1.085 - .520)


def skirt_fold(p, a):
    """Vertical folds that deepen towards the hem."""
    depth = .045 * max(0.0, min(1.0, (1.06 - p.z) / .5))
    k = 1 + depth * (sin(7 * a + .6) + .5 * sin(11 * a - 1.1)) / 1.5
    return Vector((p.x * k, p.y * k, p.z))


def moved(geometry, m):
    """Place finished geometry with a matrix, for things held in a custom frame."""
    return [m @ Vector(v) for v in geometry[0]], geometry[1], geometry[2]


def build_skirts():
    """Four coat skirts hung from the waist, lined so the red shows when they swing."""
    levels = [.520, .560, .600, .650, .700, .750, .800, .850, .900, .950, 1.000, 1.040, 1.090]
    spans = {'skirt_fl': (lambda z: (gap(z), pi / 2), 1), 'skirt_fr': (lambda z: (3 * pi / 2, tau - gap(z)), -1),
             'skirt_bl': (lambda z: (pi / 2, pi - vent(z)), 0), 'skirt_br': (lambda z: (pi + vent(z), 3 * pi / 2), 0)}
    for name, (arc, sign) in spans.items():
        p = Part(name, 'pelvis', pivot=(0, 0, 1.075))
        p.add(loft([skirt_ring(z) for z in levels], 7, arc=arc, warp=skirt_fold), 'coat', .005, 'facing')
        if sign:
            flap = math_radians(55) if sign > 0 else tau - math_radians(55)
            rows = [[coat_point(z, flap + math_radians(-20 + 10 * k), .006, table=SKIRT) for z in (.928, .952, .978)]
                    for k in range(5)]
            p.add(grid(rows, flip=True), 'coat', .004)
            for k in range(3):
                a = flap + math_radians(-12 + 12 * k)
                p.add(sphere(coat_point(.940, a, .011, table=SKIRT), (.0055, .0055, .004), 8, 4, axis=(sin(a), -cos(a), 0)), 'brass')


def build_hips():
    """Seat of the breeches, a cartridge box on the right hip and a hanger on the left."""
    p = Part('hips', 'pelvis')
    p.add(loft([(.820, .090, .078, .092, 2.2, 2.2, 0, 0), (.870, .138, .108, .118, 2.2, 2.2, 0, 0), (.930, .162, .126, .122, 2.3, 2.2, 0, 0),
                (1.000, .150, .112, .108, 2.3, 2.2, 0, 0), (1.060, .134, .098, .096, 2.3, 2.2, 0, 0)], 20, cap=(True, True)), 'buff')
    # Cartridge box: local X up, Y along the hip, Z out of it.
    out = Vector((-.6, .8, 0))
    box = frame(out * .180 + Vector((0, 0, .965)), (0, 0, 1), (.8, .6, 0), out)
    p.add(moved(loft([(0, .050, .058, .058, 3.5, 3.5), (.052, .050, .058, .058, 3.5, 3.5)], 16, cap=(True, True)), box), 'leather')
    p.add(moved(loft([(.046, .028, .061, .061, 3.5, 3.5, .024, 0), (.057, .028, .061, .061, 3.5, 3.5, .024, 0)], 16, cap=(True, True)), box), 'leather')
    p.add(moved(sphere((.026, 0, .059), (.011, .011, .004), 8, 4, axis=(0, 0, 1)), box), 'brass')
    # Hanger: scabbard outside the skirt, hilt above the waist. Its own part on the
    # hilt, so the engine can swing it when the hip carries it towards the ground.
    hilt, tip = Vector((.192, .046, 1.015)), Vector((.268, .128, .330))
    d = (tip - hilt).normalized()
    p = Part('hanger', 'pelvis', pivot=hilt)
    p.add(tube([(hilt + d * .03, .016, .011), (hilt + (tip - hilt) * .5, .0125, .0085), (tip - d * .05, .009, .006)], 8, close=(False, False)), 'leather')
    p.add(tube([(tip - d * .05, .0095, .0065), (tip - d * .014, .009, .006), (tip, .005, .004)], 8, close=(False, True)), 'brass')
    p.add(tube([(hilt, .017, .012), (hilt + d * .03, .017, .012)], 8, close=(False, False)), 'brass')
    p.add(tube([(hilt + Vector((0, -.012, .002)), .014, .011), (hilt + Vector((-.008, -.024, .104)), .012, .010)], 8), 'leather')
    p.add(sphere(hilt + Vector((-.008, -.024, .112)), (.016, .014, .012), 8, 5), 'brass')
    p.add(tube([(hilt + Vector((0, -.058, .008)), .006, .005), (hilt + Vector((0, 0, .010)), .0065, .0055),
                (hilt + Vector((0, .052, .008)), .006, .005)], 6), 'brass')


def build_musket():
    """Flintlock musket in its own frame: origin under the right hand, barrel along +Z,
    lock on -X, top towards +Y. The engine poses it like any other prop."""
    p = Part('musket', 'hand_r', pivot=(0, 0, 0))
    stock = [(-.336, .0275, -.0625, .0565), (-.322, .0295, -.0605, .0585), (-.290, .0285, -.054, .053), (-.230, .027, -.044, .046),
             (-.160, .024, -.034, .038), (-.090, .022, -.027, .033), (-.030, .0205, -.024, .031), (.000, .020, -.024, .030),
             (.045, .021, -.027, .033), (.100, .0245, -.026, .036), (.170, .025, -.021, .037), (.240, .0235, -.015, .036),
             (.450, .021, -.011, .036), (.750, .0185, -.009, .036), (1.020, .016, -.007, .036), (1.140, .014, -.006, .036),
             (1.170, .013, -.006, .036)]
    def rings(rows):
        return [(z, hx, (top - bottom) / 2, (top - bottom) / 2, 2.4, 2.4, 0, (top + bottom) / 2) for z, hx, bottom, top in rows]
    p.add(loft(rings(stock), 12, cap=(True, True)), 'wood')
    p.add(loft(rings(stock[:2]), 12, cap=(True, True)), 'brass')
    p.add(tube([((0, .048, z), r, r) for z, r in ((.060, .0135), (.300, .0125), (.900, .0112), (1.150, .0105), (1.170, .0112))], 10), 'barrel')
    for z in (.240, .450, 1.020):
        _, hx, bottom, top = min(stock, key=lambda row: abs(row[0] - z))
        cy = (top + bottom) / 2
        p.add(loft([(z - .009, hx + .0025, cy - bottom + .0025, .062 - cy, 2.4, 2.4, 0, cy),
                    (z + .009, hx + .0025, cy - bottom + .0025, .062 - cy, 2.4, 2.4, 0, cy)], 12, cap=(True, True)), 'brass')
    p.add(sphere((-.024, .018, .100), (.062, .028, .004), 10, 5, axis=(1, 0, 0)), 'steel')
    p.add(tube([((-.028, .040, .062), .0055, .0055), ((-.036, .070, .050), .005, .005), ((-.032, .092, .034), .0045, .0045)],
                6, close=(False, True)), 'steel')
    p.add(sphere((-.029, .052, .128), (.024, .016, .004), 8, 4, axis=(1, 0, 0)), 'steel')
    p.add(tube([((0, -.026, .010), .0045, .0045), ((0, -.046, .022), .0045, .0045), ((0, -.050, .052), .0045, .0045),
                ((0, -.046, .080), .0045, .0045), ((0, -.028, .090), .0045, .0045)], 6, close=(False, False)), 'brass')
    p.add(tube([((0, -.027, .040), .0035, .0035), ((0, -.038, .050), .0035, .0035), ((0, -.034, .062), .0035, .0035)], 6, close=(False, True)), 'steel')
    p.add(tube([((0, -.030, -.220), .0025, .011), ((.030, -.045, -.120), .0025, .011), ((.042, -.040, .120), .0025, .011),
                ((.034, -.030, .400), .0025, .011), ((0, -.016, .600), .0025, .011)], 6), 'leather')

# @@BUILDERS@@

# ---------------------------------------------------------------- realization

def face_normal(points):
    """Newell's normal of a polygon wound counter-clockwise seen from outside."""
    n = Vector()
    for a, b in zip(points, points[1:] + points[:1]):
        n += Vector(((a.y - b.y) * (a.z + b.z), (a.z - b.z) * (a.x + b.x), (a.x - b.x) * (a.y + b.y)))
    return n


def realize(part):
    """Islands of a part in world space, each with its own texels in metres. Cloth with a
    thickness grows an inner shell of lining and a rim, laid out around the outer shell."""
    out = []
    for piece in part.pieces:
        verts = [part.frame @ Vector(v) for v in piece['verts']]
        uvs = [tuple(q) for q in piece['uvs']]
        faces = [tuple(f) for f in piece['faces']]
        t = piece['thickness']
        out.append(dict(verts=verts, faces=faces, uvs=uvs, material=piece['material']))
        if not t:
            continue
        lining = piece['lining'] if piece['lining'] is not None else piece['material']
        normals = [Vector() for _ in verts]
        for face in faces:
            n = face_normal([verts[i] for i in face])
            for i in face:
                normals[i] += n
        inner = [v - n.normalized() * t for v, n in zip(verts, normals)]
        top = max(v for _, v in uvs)
        out.append(dict(verts=inner, faces=[tuple(reversed(face)) for face in faces], uvs=[(u, v + top + .02) for u, v in uvs],
                        material=lining, inner=True))
        edges = {}
        for face in faces:
            for a, b in zip(face, face[1:] + face[:1]):
                edges.setdefault((a, b) if a < b else (b, a), []).append((a, b))
        rim_v, rim_uv, rim_f, down = [], [], [], 0.0
        for seen in edges.values():
            if len(seen) == 1:
                a, b = seen[0]
                k, length = len(rim_v), (verts[b] - verts[a]).length
                rim_v += [verts[b], verts[a], inner[a], inner[b]]
                rim_uv += [(0.0, down), (length, down), (length, down + t), (0.0, down + t)]
                rim_f.append((k, k + 1, k + 2, k + 3))
                down += t + .01
        if rim_f:
            out.append(dict(verts=rim_v, faces=rim_f, uvs=rim_uv, material=lining, inner=True))
    return out


CLOTH, LINING, KIT, FACE = 0, 1, 2, 3
# Shares of the atlas by area: the cloth gets half, the lining and rims a quarter of its
# density, the face and the kit (hands, hip gear, musket) several times more.
SHARES = {CLOTH: ((0, 0), (1, .5)), LINING: ((0, .5), (.5, .75)), KIT: ((.5, .5), (1, .75)), FACE: ((.5, .75), (1, 1))}
KIT_PARTS = ('hand_l', 'hand_r', 'hips', 'hanger', 'musket')


def share(part, island):
    """Which share of the atlas an island goes to. The hat travels with the cloth."""
    material = MATERIALS[island['material']]
    if part == 'head' and material in ('skin', 'skin_dark'):
        return FACE
    if island.get('inner'):
        return LINING
    return KIT if part in KIT_PARTS else CLOTH


def pack(islands, box, gap=.012):
    """Shelf-pack islands, whose texels are in metres, into a box of the atlas at one scale.
    Tall islands are turned on their side so a long rim or stock never sets the height of a row."""
    items = []
    for island in islands:
        q = island['uvs']
        lo = Vector((min(u for u, _ in q), min(v for _, v in q)))
        size = Vector((max(u for u, _ in q), max(v for _, v in q))) - lo
        if size.y > size.x:        # a quarter turn keeps the handedness, so normals stay true
            island['uvs'] = q = [(size.y - (v - lo.y), u - lo.x) for u, v in q]
            lo, size = Vector((0, 0)), Vector((size.y, size.x))
        area = 0.0
        for face in island['faces']:
            corners = [q[i] for i in face]
            area += abs(sum(corners[i][0] * corners[(i + 1) % len(corners)][1] - corners[(i + 1) % len(corners)][0] * corners[i][1]
                            for i in range(len(corners)))) / 2
        items.append((island, lo, size, area))
    if not items:
        return 0.0
    total = sum(item[3] for item in items)
    (u0, v0), (u1, v1) = box
    if '--debug' in FLAGS:
        print('share', box, 'islands', len(items), 'area', round(total, 3))
    for attempt in range(30):
        scale = sqrt((u1 - u0) * (v1 - v0) * .8 / total) * (1 - .04 * attempt)
        x = y = row = 0.0
        plan = []
        for item in sorted(items, key=lambda item: -item[2].y):
            w, h = item[2].x * scale, item[2].y * scale
            if x + w > u1 - u0 or (x and h < row * .8):
                x, y, row = 0.0, y + row + gap, 0.0
            if y + h > v1 - v0:
                break
            plan.append((item, x, y))
            x, row = x + w + gap, max(row, h)
        else:
            for (island, lo, _, _), x, y in plan:
                island['uvs'] = [(u0 + x + (u - lo.x) * scale, v0 + y + (v - lo.y) * scale) for u, v in island['uvs']]
            return scale
    raise RuntimeError('UV islands do not fit their share of the atlas')


def weld(me, shells):
    """Join the coincident copies of a seam column within each shell, so normals run
    smoothly across it while the texels still break there."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    for first, last in shells:
        bmesh.ops.remove_doubles(bm, verts=bm.verts[first:last], dist=1e-6)
    bm.to_mesh(me)
    bm.free()
    me.update()


def combine(realized):
    """One mesh of the whole soldier with the atlas laid out. Also returns where the
    faces of each part begin and end."""
    groups = {}
    for part in parts:
        for island in realized[part.name]:
            groups.setdefault(share(part.name, island), []).append(island)
    for number, box in SHARES.items():
        pack(groups.get(number, []), box)
    verts, faces, texels, mats, spans, base, shells = [], [], [], [], {}, 0, []
    for part in parts:
        spans[part.name] = [len(faces), 0]
        for island in realized[part.name]:
            faces += [tuple(base + i for i in face) for face in island['faces']]
            texels += [c for face in island['faces'] for i in face for c in island['uvs'][i]]
            mats += [island['material']] * len(island['faces'])
            verts += [tuple(v) for v in island['verts']]
            if not island.get('inner'):
                shells.append((base, base + len(island['verts'])))
            base += len(island['verts'])
        spans[part.name][1] = len(faces)
    me = bpy.data.meshes.new('Musketeer')
    me.from_pydata(verts, [], faces)
    for index in range(len(MATERIALS)):
        me.materials.append(get_material(index))
    me.polygons.foreach_set('material_index', mats)
    me.update()
    weld(me, shells)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', texels)
    me.update()
    return me, spans


def unwrap(me):
    """The object that carries the atlas mesh, plus a picture of the layout for debugging."""
    ob = bpy.data.objects.new('Musketeer', me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.context.view_layer.update()
    if PREVIEW and '--png' in FLAGS:
        size = 1024
        layout = bpy.data.images.new('layout', size, size)
        buf = [0.0] * (size * size * 4)
        texels = me.uv_layers.active.data
        for poly in me.polygons:
            corners = [texels[i].uv for i in poly.loop_indices]
            for a, b in zip(corners, corners[1:] + corners[:1]):
                for step in range(9):
                    u, v = a.lerp(b, step / 8)
                    if 0 <= u < 1 and 0 <= v < 1:
                        k = (int(v * size) * size + int(u * size)) * 4
                        buf[k:k + 4] = [1.0, 1.0, 1.0, 1.0]
        layout.pixels = buf
        layout.filepath_raw, layout.file_format = str(PREVIEW / 'musketeer-uv-layout.png'), 'PNG'
        layout.save()
    return ob


def mark_sharp(me, angle=42):
    """Smooth cloth, crisp edges on wood, leather and metal."""
    normals = {}
    for poly in me.polygons:
        for key in poly.edge_keys:
            normals.setdefault(key, []).append(poly.normal)
    for edge in me.edges:
        pair = normals.get(tuple(sorted(edge.vertices)), [])
        if len(pair) == 2 and pair[0].angle(pair[1], 0.0) > math_radians(angle):
            edge.use_edge_sharp = True
    me.update()


def to_game(v):
    """Blender axes to engine axes: Y up, +Z forward."""
    return (v[0], v[2], -v[1])


def packed(kind, values, scale, low, high):
    """Quantised numbers as the base64 of a typed array: the compact form the engine decodes."""
    return base64.b64encode(array(kind, [max(low, min(high, int(round(v * scale)))) for v in values])).decode('ascii')


def export(realized, ob, path):
    """Parts in the axes of their joint. Vertices are welded per position, normal and
    texel so hard edges stay hard without duplicating whole faces. Positions are
    sixteenths of a millimetre, normals and texels fill a byte and two."""
    me = ob.data
    texels, normals = me.uv_layers.active.data, me.corner_normals
    doc = {'version': 2, 'joints': [], 'parts': []}
    for name, parent, _ in JOINTS:
        doc['joints'].append(dict(name=name, parent=JOINT_INDEX[parent] if parent else -1, p=list(to_game(J[name]))))
    loop = 0
    for part in parts:
        pivot = Vector(part.pivot)
        positions, shades, texels_out, index, tints, cache = [], [], [], [], [], {}
        for island in realized[part.name]:
            for face in island['faces']:
                material = island['material']
                corners = []
                for vi in face:
                    co, nrm, uv = island['verts'][vi], normals[loop].vector, texels[loop].uv
                    key = (round(co[0], 5), round(co[1], 5), round(co[2], 5), round(nrm.x, 3), round(nrm.y, 3), round(nrm.z, 3),
                           round(uv.x, 4), round(uv.y, 4), material)
                    if key not in cache:
                        cache[key] = len(positions) // 3
                        positions += to_game(Vector(co) - pivot)
                        shades += to_game(nrm)
                        texels_out += (uv.x, uv.y)
                        tints.append(PALETTE[MATERIALS[material]][1])
                    corners.append(cache[key])
                    loop += 1
                for k in range(1, len(corners) - 1):
                    index += [corners[0], corners[k], corners[k + 1]]
        doc['parts'].append(dict(name=part.name, joint=JOINT_INDEX[part.joint], pivot=to_game(pivot), count=len(positions) // 3,
                                 tris=len(index) // 3, p=packed('h', positions, 8192, -32768, 32767), n=packed('b', shades, 127, -127, 127),
                                 uv=packed('H', texels_out, 65535, 0, 65535), tint=packed('B', tints, 1, 0, 255),
                                 i=packed('H', index, 1, 0, 65535)))
    if path is not None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(doc, separators=(',', ':')) + '\n')
    return doc

# ---------------------------------------------------------------- preview

def preview(ob, folder, suffix=''):
    """Review renders of the atlas object. They never reach the game."""
    scene, T = bpy.context.scene, Vector((0, 0, 1.02))
    bpy.ops.mesh.primitive_plane_add(size=40)
    ground = bpy.context.object
    ground.data.materials.append(plain_material('Ground', 0x6d6c66))
    def aim(o, target):
        o.rotation_euler = (Vector(target) - o.location).to_track_quat('-Z', 'Y').to_euler()
    sun = bpy.data.lights.new('Sun', 'SUN')
    sun.energy, sun.angle = 3.2, .09
    lamp = bpy.data.objects.new('Sun', sun)
    scene.collection.objects.link(lamp)
    lamp.location = (-3, -4, 6)
    aim(lamp, T)
    fill = bpy.data.lights.new('Sky fill', 'AREA')
    fill.energy, fill.size = 260, 4
    soft = bpy.data.objects.new('Sky fill', fill)
    scene.collection.objects.link(soft)
    soft.location = (4, -2, 3.4)
    aim(soft, T)
    world = bpy.data.worlds.new('Preview')
    if world.node_tree is None:
        world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.42, .5, .58, 1)
    scene.world = world
    camera = bpy.data.cameras.new('Review')
    camera.type = 'ORTHO'
    shot = bpy.data.objects.new('Review', camera)
    scene.collection.objects.link(shot)
    scene.camera = shot
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 620, 930
    scene.view_settings.view_transform = 'Standard'
    folder.mkdir(parents=True, exist_ok=True)
    for name, location, scale, target in (('front', (0, -6, 1.15), 2.2, T), ('quarter', (4.2, -4.3, 1.7), 2.2, T),
                                          ('back', (2.8, 4.6, 1.6), 2.2, T), ('detail', (1.5, -3.4, 1.75), .82, (0, 0, 1.5)),
                                          ('top', (.5, -1.6, 5.2), .9, (0, 0, 1.66)), ('game', (1.7, 4.5, 5.0), 2.0, (0, 0, 1.0))):
        shot.location = location
        aim(shot, target)
        camera.ortho_scale = scale
        scene.render.filepath = str(folder / ('musketeer-' + name + suffix + '.png'))
        bpy.ops.render.render(write_still=True)

# ---------------------------------------------------------------- materials and entry

def linear(hex_):
    def channel(v):
        v = max(0.0, min(1.0, v))
        return v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4
    return tuple(channel(((hex_ >> shift) & 255) / 255) for shift in (16, 8, 0)) + (1.0,)


def plain_material(name, hex_):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = linear(hex_)
    bsdf.inputs['Roughness'].default_value = .92
    return mat


def rgb(hex_):
    return linear(hex_)[:3]


class Graph:
    """Helpers that build shader graphs without naming every node."""

    def __init__(self, nt):
        self.nt = nt

    def feed(self, socket, value):
        if hasattr(value, 'is_output'):
            self.nt.links.new(value, socket)
        else:
            socket.default_value = value + (1.0,) if isinstance(value, tuple) and len(value) == 3 else value

    def new(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for key, value in props.items():
            setattr(n, key, value)
        return n

    def math(self, op, *args):
        n = self.new('ShaderNodeMath', operation=op)
        for socket, value in zip(n.inputs, args):
            self.feed(socket, value)
        return n.outputs[0]

    def ramp(self, value, low, high, to_low=0.0, to_high=1.0):
        """Clamped linear ramp: low maps to to_low, high to to_high."""
        n = self.new('ShaderNodeMapRange', clamp=True)
        for name, v in (('Value', value), ('From Min', low), ('From Max', high), ('To Min', to_low), ('To Max', to_high)):
            self.feed(n.inputs[name], v)
        return n.outputs['Result']

    def mix(self, factor, a, b, blend='MIX'):
        n = self.new('ShaderNodeMix', data_type='RGBA', blend_type=blend, clamp_factor=True)
        self.feed(n.inputs[0], factor)
        self.feed(n.inputs[6], a)
        self.feed(n.inputs[7], b)
        return n.outputs[2]

    def noise(self, p, scale, stretch=(1, 1, 1), detail=2.0):
        v = self.new('ShaderNodeVectorMath', operation='MULTIPLY')
        self.feed(v.inputs[0], p)
        v.inputs[1].default_value = stretch
        n = self.new('ShaderNodeTexNoise')
        self.feed(n.inputs['Vector'], v.outputs['Vector'])
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        return n.outputs['Fac']

    def axes(self, v):
        n = self.new('ShaderNodeSeparateXYZ')
        self.feed(n.inputs[0], v)
        return n.outputs['X'], n.outputs['Y'], n.outputs['Z']

    def oval(self, x, z, cx, cz, rx, rz):
        """0 at the centre of an ellipse, 1 on its edge."""
        a = self.math('DIVIDE', self.math('SUBTRACT', x, cx), rx)
        b = self.math('DIVIDE', self.math('SUBTRACT', z, cz), rz)
        return self.math('SQRT', self.math('ADD', self.math('MULTIPLY', a, a), self.math('MULTIPLY', b, b)))

def face_detail(g, p, colour):
    """Eyes, brows, lips, stubble and weather, painted by position around the head joint.
    |x| keeps the face symmetric; every feature fades out away from the front."""
    head = g.new('ShaderNodeVectorMath', operation='SUBTRACT')
    g.feed(head.inputs[0], p)
    head.inputs[1].default_value = tuple(J['Head'])
    x, y, z = g.axes(head.outputs['Vector'])
    ax, front = g.math('ABSOLUTE', x), g.ramp(y, -.045, -.065)
    def inside(value, soft):
        return g.ramp(value, 1.0, soft, 1.0, 0.0)
    eye = g.math('MULTIPLY', inside(g.oval(ax, z, .033, .077, .0130, .0056), 1.25), front)
    iris = g.math('MULTIPLY', inside(g.oval(ax, z, .0318, .0765, .0052, .0052), 1.3), front)
    pupil = g.math('MULTIPLY', inside(g.oval(ax, z, .0318, .0765, .0024, .0024), 1.4), front)
    colour = g.mix(eye, colour, (.76, .72, .66))
    colour = g.mix(iris, colour, (.19, .25, .27))
    colour = g.mix(pupil, colour, (.02, .02, .02))
    lid = g.math('MULTIPLY', g.ramp(z, .0820, .0834), g.ramp(z, .0862, .0848))
    lid = g.math('MULTIPLY', lid, inside(g.oval(ax, z, .033, .0775, .0168, .0078), 1.0))
    colour = g.mix(g.math('MULTIPLY', lid, .8), colour, (.16, .10, .08))
    t = g.math('DIVIDE', g.math('SUBTRACT', ax, .034), .024)
    arch = g.math('ADD', .0995, g.math('MULTIPLY', .011, g.math('SUBTRACT', 1.0, g.math('MULTIPLY', t, t))))
    brow = g.ramp(g.math('ABSOLUTE', g.math('SUBTRACT', z, arch)), .0055, .0028)
    brow = g.math('MULTIPLY', brow, g.ramp(g.math('ABSOLUTE', t), 1.05, .85))
    brow = g.math('MULTIPLY', brow, g.ramp(y, -.05, -.07))
    colour = g.mix(g.math('MULTIPLY', brow, .9), colour, (.13, .09, .07))
    taper = g.ramp(ax, .030, .018)
    line = g.ramp(g.math('ABSOLUTE', g.math('SUBTRACT', z, .0195)), .0028, .0012)
    colour = g.mix(g.math('MULTIPLY', g.math('MULTIPLY', line, taper), front), colour, (.30, .14, .11))
    lip = g.ramp(g.math('ABSOLUTE', g.math('SUBTRACT', z, .0140)), .0060, .0025)
    colour = g.mix(g.math('MULTIPLY', g.math('MULTIPLY', lip, taper), .45), colour, (.70, .42, .34))
    jaw = g.math('MULTIPLY', g.ramp(z, .034, .004), g.ramp(z, -.044, -.036))
    stubble = g.math('MULTIPLY', jaw, g.ramp(g.noise(p, 500, detail=1), .25, .75, .3, 1.0))
    stubble = g.math('MULTIPLY', stubble, g.ramp(y, .05, -.02))
    colour = g.mix(g.math('MULTIPLY', stubble, .4), colour, (.30, .27, .26))
    cheek = g.math('MULTIPLY', inside(g.oval(ax, z, .050, .058, .028, .024), 1.0), front)
    colour = g.mix(g.math('MULTIPLY', cheek, .35), colour, (.72, .44, .36))
    weather = g.noise(p, 60, detail=3)
    colour = g.mix(1, colour, g.ramp(weather, .3, .7, .90, 1.10), 'MULTIPLY')
    pores = g.noise(p, 300, detail=2)
    return colour, g.ramp(weather, .3, .7, .58, .46), g.math('ADD', g.math('MULTIPLY', pores, .2), g.math('MULTIPLY', lid, .5))


MUD = dict(gaiter=.55, coat=.48, facing=.45, leather=.16, buff=.62)


def detail(g, p, name):
    """Colour, roughness, metalness, bump height and the base colour node of one material.
    The bump pair is (strength, distance in metres)."""
    base = g.new('ShaderNodeRGB')
    base.outputs[0].default_value = rgb(PALETTE[name][0]) + (1.0,)
    colour, rough, metal, height, bump = base.outputs[0], .88, 0.0, None, (.5, .004)
    if name in METAL:
        tarnish = g.noise(p, 70, detail=3)
        colour = g.mix(1, colour, g.ramp(tarnish, .3, .7, .70, 1.14), 'MULTIPLY')
        rough, metal, height, bump = g.ramp(tarnish, .3, .7, .55, .24), 1.0, g.noise(p, 260, detail=2), (.3, .0015)
    elif name == 'wood':
        grain = g.new('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Z')
        g.feed(grain.inputs['Vector'], p)
        grain.inputs['Scale'].default_value, grain.inputs['Distortion'].default_value, grain.inputs['Detail'].default_value = 9, 4, 2
        colour = g.mix(1, colour, g.ramp(grain.outputs['Fac'], 0, 1, .66, 1.24), 'MULTIPLY')
        rough, height = .48, g.math('ADD', g.math('MULTIPLY', grain.outputs['Fac'], .6), g.math('MULTIPLY', g.noise(p, 300), .4))
        bump = (.5, .003)
    elif name == 'leather':
        pores = g.new('ShaderNodeTexVoronoi')
        g.feed(pores.inputs['Vector'], p)
        pores.inputs['Scale'].default_value = 300
        worn = g.noise(p, 30, detail=3)
        colour = g.mix(1, colour, g.ramp(pores.outputs['Distance'], 0, .5, .74, 1.12), 'MULTIPLY')
        colour = g.mix(1, colour, g.ramp(worn, .3, .7, .85, 1.18), 'MULTIPLY')
        rough, height, bump = g.ramp(worn, .3, .7, .68, .40), pores.outputs['Distance'], (.6, .006)
    elif name == 'skin':
        colour, rough, height = face_detail(g, p, colour)
    elif name == 'hair':
        strands = g.noise(p, 90, stretch=(6, 6, .25), detail=3)
        colour, rough, height = g.mix(1, colour, g.ramp(strands, .3, .7, .6, 1.5), 'MULTIPLY'), .62, strands
    elif name == 'felt':
        nap = g.noise(p, 320, detail=2)
        colour, rough, height = g.mix(1, colour, g.ramp(nap, .3, .7, .85, 1.2), 'MULTIPLY'), .96, nap
        bump = (.5, .003)
    elif name == 'feather':
        barbs = g.new('ShaderNodeTexWave', wave_type='BANDS', bands_direction='DIAGONAL')
        g.feed(barbs.inputs['Vector'], p)
        barbs.inputs['Scale'].default_value = 260
        colour, rough, height = g.mix(1, colour, g.ramp(barbs.outputs['Fac'], 0, 1, .78, 1.12), 'MULTIPLY'), .8, barbs.outputs['Fac']
        bump = (.4, .002)
    elif name not in ('skin_dark', 'sole'):        # cloth: threads plus soft undulation of the worn cloth
        thread, broad = g.noise(p, 200, detail=1), g.noise(p, 24, detail=3)
        shade = g.math('ADD', .88, g.math('MULTIPLY', thread, .22))
        colour = g.mix(1, colour, g.math('MULTIPLY', shade, g.ramp(broad, .3, .7, .90, 1.12)), 'MULTIPLY')
        rough = g.ramp(broad, .3, .7, .94, .78)
        height, bump = g.math('ADD', g.math('MULTIPLY', thread, .5), broad), (.55, .009)
    if name in MUD:
        dirt = g.math('MULTIPLY', g.ramp(g.axes(p)[2], MUD[name], .04), g.ramp(g.noise(p, 11, detail=2), .35, .7))
        colour = g.mix(g.math('MULTIPLY', dirt, .75), colour, (.19, .145, .105))
    return dict(colour=colour, rough=rough, metal=metal, height=height, base=base, bump=bump)


_materials, _graph = {}, {}


def get_material(index):
    """A lit material with procedural detail; the bake flattens it into the atlas."""
    if index not in _graph:
        name = MATERIALS[index]
        mat = bpy.data.materials.new(name)
        g = Graph(mat.node_tree)
        bsdf, out = mat.node_tree.nodes.get('Principled BSDF'), mat.node_tree.nodes.get('Material Output')
        d = detail(g, g.new('ShaderNodeTexCoord').outputs['Object'], name)
        if d['height'] is not None:
            bump = g.new('ShaderNodeBump')
            bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = d['bump']
            g.feed(bump.inputs['Height'], d['height'])
            g.feed(bsdf.inputs['Normal'], bump.outputs['Normal'])
        g.feed(bsdf.inputs['Base Color'], d['colour'])
        g.feed(bsdf.inputs['Roughness'], d['rough'])
        g.feed(bsdf.inputs['Metallic'], d['metal'])
        ao = g.new('ShaderNodeAmbientOcclusion', only_local=True)
        ao.inputs['Distance'].default_value = .14
        packed = g.new('ShaderNodeCombineColor')
        g.feed(packed.inputs['Red'], ao.outputs['AO'])
        g.feed(packed.inputs['Green'], d['rough'])
        g.feed(packed.inputs['Blue'], d['metal'])
        _graph[index] = dict(d, material=mat, nt=mat.node_tree, graph=g, bsdf=bsdf, out=out,
                             emission=g.new('ShaderNodeEmission'), packed=packed)
        _materials[index] = mat
    return _materials[index]


def bake(ob, out):
    """Flatten the detail into one atlas: albedo, ORM (occlusion, roughness, metalness)
    and a tangent-space normal map. Coat and facings bake to grey so the engine can
    multiply in the team colour; the review renders after the bake read the atlas."""
    scene = bpy.context.scene
    scene.render.engine, scene.cycles.device = 'CYCLES', 'CPU'
    scene.cycles.samples = 32
    settings = scene.render.bake
    # 'EXTEND' erodes island borders in Blender 5.2, so the margin follows adjacent faces.
    settings.margin, settings.margin_type, settings.use_clear = 8, 'ADJACENT_FACES', True
    images = {}
    for kind, size in (('albedo', 2048), ('orm', 1024), ('normal', 1024)):
        images[kind] = bpy.data.images.new('musketeer-next-' + kind, size, size)
        images[kind].colorspace_settings.name = 'sRGB' if kind == 'albedo' else 'Non-Color'
    for mat in ob.data.materials:
        g = _graph[MATERIALS.index(mat.name)]
        g['targets'] = {}
        for kind, image in images.items():
            node = g['nt'].nodes.new('ShaderNodeTexImage')
            node.image, node.label = image, kind
            node.location = (-900, -600 - 300 * len(g['targets']))
            g['targets'][kind] = node
    def run(kind, bake_type, wire):
        scene.render.bake.margin = images[kind].size[0] // 128
        for mat in ob.data.materials:
            g = _graph[MATERIALS.index(mat.name)]
            wire(g)
            g['nt'].nodes.active = g['targets'][kind]
        bpy.ops.object.bake(type=bake_type)
        images[kind].filepath_raw = str(out.with_name(out.stem + '-' + kind + '.webp'))
        images[kind].file_format = 'WEBP'
        images[kind].save(quality=92)
        if '--png' in FLAGS:
            images[kind].filepath_raw = str(out.with_name(out.stem + '-' + kind + '.png'))
            images[kind].file_format = 'PNG'
            images[kind].save()
        print('baked', kind)
    def albedo(g):
        if PALETTE[g['material'].name][1]:
            grey = max(rgb(PALETTE[g['material'].name][0]))
            g['base'].outputs[0].default_value = (grey, grey, grey, 1.0)
        g['graph'].feed(g['emission'].inputs['Color'], g['colour'])
        g['nt'].links.new(g['emission'].outputs['Emission'], g['out'].inputs['Surface'])
    def orm(g):
        g['graph'].feed(g['emission'].inputs['Color'], g['packed'].outputs['Color'])
    run('albedo', 'EMIT', albedo)
    if '--debug' in FLAGS:      # the atlas coordinates and the surface position: both must come out smooth
        def probe(name, socket):
            image = bpy.data.images.new('musketeer-next-' + name, 1024, 1024)
            image.colorspace_settings.name = 'Non-Color'
            for mat in ob.data.materials:
                g = _graph[MATERIALS.index(mat.name)]
                node = g['nt'].nodes.new('ShaderNodeTexImage')
                node.image = image
                g['nt'].nodes.active = node
                g['graph'].feed(g['emission'].inputs['Color'], socket(g))
            scene.render.bake.margin = 0
            bpy.ops.object.bake(type='EMIT')
            image.filepath_raw, image.file_format = str(out.with_name(out.stem + '-' + name + '.png')), 'PNG'
            image.save()
        def uv_socket(g):
            coords = g['graph'].new('ShaderNodeTexCoord')
            split = g['graph'].new('ShaderNodeSeparateXYZ')
            g['graph'].feed(split.inputs[0], coords.outputs['UV'])
            rgb_node = g['graph'].new('ShaderNodeCombineColor')
            g['graph'].feed(rgb_node.inputs['Red'], split.outputs['X'])
            g['graph'].feed(rgb_node.inputs['Green'], split.outputs['Y'])
            return rgb_node.outputs['Color']
        def place_socket(g):
            coords = g['graph'].new('ShaderNodeNewGeometry')
            split = g['graph'].new('ShaderNodeSeparateXYZ')
            g['graph'].feed(split.inputs[0], coords.outputs['Position'])
            rgb_node = g['graph'].new('ShaderNodeCombineColor')
            for name, axis in (('Red', 'X'), ('Green', 'Z'), ('Blue', 'Y')):
                scaled = g['graph'].math('MULTIPLY_ADD', split.outputs[axis], .5, .5)
                g['graph'].feed(rgb_node.inputs[name], scaled)
            return rgb_node.outputs['Color']
        probe('uv', uv_socket)
        probe('place', place_socket)
        orm(_graph[MATERIALS.index(ob.data.materials[0].name)])
    run('orm', 'EMIT', orm)
    run('normal', 'NORMAL', lambda g: g['nt'].links.new(g['bsdf'].outputs['BSDF'], g['out'].inputs['Surface']))
    # From here the materials read the atlas the way the engine will.
    scene.render.engine = 'BLENDER_EEVEE'
    for mat in ob.data.materials:
        g, graph = _graph[MATERIALS.index(mat.name)], None
        graph, bsdf = g['graph'], g['bsdf']
        colour = g['targets']['albedo'].outputs['Color']
        if PALETTE[mat.name][1]:
            tint = rgb(PALETTE[mat.name][0])
            colour = graph.mix(1, colour, tuple(c / max(tint) for c in tint), 'MULTIPLY')
        graph.feed(bsdf.inputs['Base Color'], colour)
        split = graph.new('ShaderNodeSeparateColor')
        graph.feed(split.inputs[0], g['targets']['orm'].outputs['Color'])
        graph.feed(bsdf.inputs['Roughness'], split.outputs['Green'])
        graph.feed(bsdf.inputs['Metallic'], split.outputs['Blue'])
        mapping = graph.new('ShaderNodeNormalMap')
        graph.feed(mapping.inputs['Color'], g['targets']['normal'].outputs['Color'])
        g['nt'].links.new(mapping.outputs['Normal'], bsdf.inputs['Normal'])
        g['nt'].links.new(bsdf.outputs['BSDF'], g['out'].inputs['Surface'])

# @@SHADERS@@


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_torso()
    build_head()
    if '--head-only' in FLAGS:        # a debugging aid: bake the head on its own
        if '--skull-only' in FLAGS:
            skull = next(p for p in parts if p.name == 'head')
            skull.pieces = skull.pieces[:1]
            parts[:] = [skull]
        realized = {p.name: realize(p) for p in parts}
        me, spans = combine(realized)
        ob = unwrap(me)
        if OUT is not None:
            bake(ob, OUT)
        return
    build_arms()
    build_legs()
    build_skirts()
    build_hips()
    build_musket()
    realized = {p.name: realize(p) for p in parts}
    # For review renders the musket stands at the feet; the export keeps its own frame.
    shown = dict(realized)
    if 'musket' in shown:
        stand = Vector((-.62, -.30, .336))
        shown['musket'] = [dict(island, verts=[v + stand for v in island['verts']]) for island in realized['musket']]
    me, spans = combine(shown)
    mark_sharp(me)
    ob = unwrap(me)
    doc = export(realized, ob, OUT)
    baked = BAKE and OUT is not None
    if baked:
        bake(ob, OUT)
    if PREVIEW:
        preview(ob, PREVIEW, '-baked' if baked else '')
    print({piece['name']: piece['tris'] for piece in doc['parts']})
    print('triangles', sum(piece['tris'] for piece in doc['parts']))


main()
