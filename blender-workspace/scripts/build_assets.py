"""작업물 라이브러리 웹사이트용 3D 에셋을 만들고, 조명을 구워, 웹에서 쓰는 파일로 내보낸다.

실행 순서
  1) node blender-workspace/scripts/export_layout.mjs      (웹 코드의 치수·배치·색을 layout.json 으로. 개발 서버가 켜져 있어야 한다)
  2) blender -b --python blender-workspace/scripts/build_assets.py [-- 옵션]

옵션
  --no-bake      조명을 굽지 않는다(형태와 재질만 다시 내보내고 확인용 그림을 렌더한다)
  --only wide    한 가지 화면(wide 또는 compact)만 만든다. 빛과 재질을 빠르게 확인할 때
  --samples N    굽기 품질(기본 320)
  --probe        빛 방향 확인용 공을 세운다(웹의 ?probe 와 비교)

만드는 것
  public/models/room.glb                            방, 가구·책 묶음, 소품 묶음, 작업물 책, 펜던트 조명(책의 겉모습 그림 포함)
  public/models/lightmap_{room,set,works}_{wide,compact}.jpg, lightmap_props_wide.jpg   구운 조명
  public/models/env_{wide,compact}.hdr              웹에서 반사와 움직이는 책의 조명에 쓰는 주변 사진
  public/models/window_view.jpg                     창밖 풍경
  blender-workspace/renders/record-room/preview_*.png   Blender에서 렌더한 확인용 그림(웹이 맞춰야 할 기준)
  blender-workspace/scenes/record-room.blend        원본 장면

원칙
- 치수, 배치, 재질의 색은 전부 layout.json(=src/constants.ts, src/logic/layout.ts)에서 읽는다.
- 형태는 웹과 같은 좌표계(three.js: y가 위, z가 앞)로 적고 마지막에 Blender 좌표로 바꾼다.
- 방 전체의 빛은 실제 실내를 찍은 환경 사진(ENV)이고, 웹도 같은 사진을 같은 방향·밝기로 쓴다.
- 보이는 것은 거의 다 조명을 굽는다(직접광 + 반사광, 그림자 포함). 화면 종류마다 배치가 달라 따로 굽는다.
  · 방(벽, 벽판, 몰딩, 마루)
  · 묶음(Set): 수납장, 꽂아 둔 책, 상자, 스피커, 창을 하나로 합친 것
  · 소품(Props): 사진으로 만든 탁상시계, 화분, 벽시계를 합친 것(시곗바늘은 웹에서 돌리므로 따로 내보내고 굽지 않는다)
  · 작업물 책(Work): 꽂힌 자리에서 권마다 구운다. 웹에서 뽑혀 나오면 환경 사진의 실시간 조명으로 넘어간다
- 웹에는 따로 켜는 조명도, 실시간 그림자도 없다. 구운 물체는 표면의 광택(반사)만 실시간으로 계산한다.
- 책은 실제 책을 본뜬 모델 세트(Poly Haven CC0)를 쓴다. 아래 "책" 부분의 설명을 볼 것.
"""
import bpy
import bmesh
import math
import json
import random
import struct
import sys
import numpy as np
from pathlib import Path
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT.parent
DOWNLOADS = ROOT / 'downloads' / 'polyhaven'
BLEND = ROOT / 'scenes' / 'record-room.blend'
RENDERS = ROOT / 'renders' / 'record-room'
MODELS = PROJECT / 'public' / 'models'
GLB = MODELS / 'room.glb'
REPORT = ROOT / 'logs' / 'record-room-report.json'

CONFIG = json.loads((ROOT / 'layout.json').read_text(encoding='utf-8'))
C = CONFIG['constants']
ROOM, CAB, REC, WIN, LAMP, DECOR = C['ROOM'], C['CABINET'], C['RECORD'], C['WINDOW'], C['LAMP'], C['DECOR']
BOOKS = C['BOOKS']                  # 책장을 채우는 실제 책 모델
LIGHTMAP_RANGE = C['ASSETS']['lightmapRange']

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DO_BAKE = '--no-bake' not in ARGS
SAMPLES = int(ARGS[ARGS.index('--samples') + 1]) if '--samples' in ARGS else 320
PREVIEW_SAMPLES = 96
# --only wide : 한 가지 화면만 만든다(빛과 재질을 빠르게 확인할 때)
VARIANTS = [ARGS[ARGS.index('--only') + 1]] if '--only' in ARGS else ['wide', 'compact']
# --probe : 빛 방향 확인용 공을 세운다(웹의 ?probe 와 비교). 굽지 않을 때만 쓴다
PROBE = '--probe' in ARGS
PROBE_AT = C['ENV']['spheresAt']
EXPORT = '--no-export' not in ARGS    # --no-export : 에셋 파일은 그대로 두고 확인용 그림과 주변 사진만 다시 만든다

# 질감 한 장이 덮는 길이의 역수
UV_WOOD = 1 / 2.6
UV_FLOOR = 1 / 5.0
UV_WALL = 1 / 3.5
LIGHTMAP_ROOM = 4096
LIGHTMAP_SET = 4096
LIGHTMAP_PROPS = 2048
LIGHTMAP_WORKS = 2048

ENV = C['ENV']                      # 방 전체를 비추는 실내 환경 사진
BAKE = C['BAKE']                    # 굽기에만 쓰는, 장면 안 광원들의 세기
TEXTURES = ROOT / 'textures' / 'record-room'      # 만들면서 생기는 그림(돌린 환경 사진, 구운 책 그림)
ENV_BLENDER = TEXTURES / 'env_2k.hdr'

# three.js 좌표 (x, y, z) -> Blender 좌표 (x, -z, y)
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
# 회전체의 임시 축(Z) -> three.js 의 세로축(Y) / 가로축(X)
SPIN_TO_Y = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
SPIN_TO_X = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))

random.seed(11)


def blender_point(p):
    return Vector((p[0], -p[2], p[1]))


def log(*parts):
    print('ASSETS:', *parts, flush=True)


# ---------------------------------------------------------------- 재질

def hex_linear(code):
    code = code.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(code[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def srgb_encode(linear):
    linear = np.clip(linear, 0, 1)
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)


def principled(material):
    return next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def flat_material(name, color, roughness=0.6, metallic=0.0, emission=None, strength=0.0, double=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = principled(m)
    p.inputs['Base Color'].default_value = (*hex_linear(color), 1)
    p.inputs['Roughness'].default_value = roughness
    p.inputs['Metallic'].default_value = metallic
    if emission:
        p.inputs['Emission Color'].default_value = (*hex_linear(emission), 1)
        p.inputs['Emission Strength'].default_value = strength
    m.use_backface_culling = not double
    return m


def photo_material(name, asset, coat=0.0):
    """Poly Haven(CC0)에서 받은 실사 질감: 색, 거칠기·금속성(arm), 요철(nor_gl).
    색과 윤기는 constants.ts 의 MATERIALS 에서 재질 이름으로 찾아 적용한다:
      paint  질감의 색 대신 이 단색으로 칠한다(요철과 거칠기는 질감 것을 쓴다)
      tint   질감의 색에 이 색을 곱한다
      gloss  거칠기에 곱하는 배율(작을수록 매끈)
      relief 요철의 세기
    여기서 정한 색이 조명 굽기(반사광의 색)와 웹에 똑같이 쓰인다.
    """
    spec = C['MATERIALS']
    paint, tint = spec['paint'].get(name), spec['tint'].get(name)
    gloss, relief = spec['gloss'].get(name, 1.0), spec['relief'].get(name, 1.0)
    folder = DOWNLOADS / asset
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    p = principled(m)

    def tex(file, colorspace):
        node = tree.nodes.new('ShaderNodeTexImage')
        node.image = bpy.data.images.load(str(folder / file), check_existing=True)
        node.image.colorspace_settings.name = colorspace
        return node

    if paint:
        p.inputs['Base Color'].default_value = (*hex_linear(paint), 1)
    else:
        color = tex('Diffuse.jpg', 'sRGB').outputs['Color']
        if tint:
            mix = tree.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs[0].default_value = 1.0
            first, second = [s for s in mix.inputs if s.type == 'RGBA'][:2]
            tree.links.new(color, first)
            second.default_value = (*hex_linear(tint), 1)
            color = [s for s in mix.outputs if s.type == 'RGBA'][0]
        tree.links.new(color, p.inputs['Base Color'])
    sep = tree.nodes.new('ShaderNodeSeparateColor')
    sep.mode = 'RGB'
    tree.links.new(tex('arm.jpg', 'Non-Color').outputs['Color'], sep.inputs[0])
    roughness = sep.outputs[1]
    if gloss != 1.0:
        scale = tree.nodes.new('ShaderNodeMath')
        scale.operation = 'MULTIPLY'
        tree.links.new(roughness, scale.inputs[0])
        scale.inputs[1].default_value = gloss
        roughness = scale.outputs[0]
    tree.links.new(roughness, p.inputs['Roughness'])
    tree.links.new(sep.outputs[2], p.inputs['Metallic'])
    bump = tree.nodes.new('ShaderNodeNormalMap')
    bump.inputs['Strength'].default_value = relief
    tree.links.new(tex('nor_gl.jpg', 'Non-Color').outputs['Color'], bump.inputs['Color'])
    tree.links.new(bump.outputs['Normal'], p.inputs['Normal'])
    # 바니시를 얇게 올린 듯한 윤기
    for socket, value in (('Coat Weight', coat), ('Coat Roughness', 0.22)):
        if socket in p.inputs:
            p.inputs[socket].default_value = value
    return m


def glass_material(name):
    """창유리: 거의 투명하고 매끈하다. 빛을 구울 때 햇빛이 통과하도록 알파를 낮춘다."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = principled(m)
    p.inputs['Base Color'].default_value = (0.9, 0.95, 1.0, 1)
    p.inputs['Roughness'].default_value = 0.04
    p.inputs['Alpha'].default_value = 0.08
    for attribute, value in (('blend_method', 'BLEND'), ('surface_render_method', 'BLENDED')):
        try:
            setattr(m, attribute, value)
        except (AttributeError, TypeError):
            pass
    return m


def render_window_view():
    """창밖 풍경: 실제 야외를 찍은 전방위 사진(Poly Haven CC0)에서 창이 향한 쪽만 잘라 그림으로 만든다."""
    scene = bpy.data.scenes.new('Window view')
    world = bpy.data.worlds.new('Outside')
    world.use_nodes = True
    tree = world.node_tree
    sky = tree.nodes.new('ShaderNodeTexEnvironment')
    sky.image = bpy.data.images.load(str(DOWNLOADS / 'symmetrical_garden_02' / 'sky_4k.hdr'))
    tree.links.new(sky.outputs['Color'], next(n for n in tree.nodes if n.type == 'BACKGROUND').inputs['Color'])
    scene.world = world
    data = bpy.data.cameras.new('outside')
    data.angle = math.radians(WIN['viewFov'])
    camera = bpy.data.objects.new('outside', data)
    camera.rotation_euler = (math.radians(90 + WIN['viewPitch']), 0, math.radians(WIN['viewYaw']))
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4
    scene.render.resolution_x = scene.render.resolution_y = WIN['viewPixels']
    scene.render.resolution_percentage = 100
    scene.view_settings.exposure = WIN['viewExposure']
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 88
    scene.render.filepath = str(MODELS / 'window_view.jpg')
    bpy.ops.render.render(write_still=True, scene=scene.name)
    bpy.data.scenes.remove(scene)
    log('window view rendered')


# ---------------------------------------------------------------- 형태

class Builder:
    """상자, 몰딩, 회전체를 three.js 좌표로 쌓아 물체 하나를 만든다."""

    def __init__(self, name, matrix=None):
        self.name = name
        self.matrix = matrix or Matrix.Identity(4)   # 모든 부품에 마지막으로 적용할 변환(three.js 좌표)
        self.bm = bmesh.new()
        self.bm.loops.layers.uv.new('UVMap')
        self.materials = []
        self.scratch = bpy.data.meshes.new('scratch')

    def slot(self, material):
        if material not in self.materials:
            self.materials.append(material)
        return self.materials.index(material)

    def _merge(self, part, matrix):
        bmesh.ops.transform(part, matrix=TO_BLENDER @ self.matrix @ matrix, verts=list(part.verts))
        part.normal_update()
        part.to_mesh(self.scratch)
        part.free()
        self.bm.from_mesh(self.scratch)

    def box(self, size, center, material, bevel=0.005, segments=2, wood=False, long_axis=None,
            pick=None, uv=None, uv_scale=UV_WOOD):
        """모서리를 둥글린 상자.
        wood: 나무결(질감의 U 방향)이 가장 긴 변을 따라 흐르도록 UV를 잡는다.
        pick(normal) -> 재질: 면의 방향에 따라 재질을 고른다.
        uv(normal, co) -> (u, v) 또는 None: 면마다 UV를 직접 정한다(co는 물체 기준이 아닌 실제 위치).
        """
        part = bmesh.new()
        layer = part.loops.layers.uv.new('UVMap')
        bmesh.ops.create_cube(part, size=1.0)
        for v in part.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if bevel > 0:
            width = min(bevel, min(size) * 0.45)
            bmesh.ops.bevel(part, geom=list(part.edges), offset=width, segments=segments,
                            profile=0.5, affect='EDGES')
        part.normal_update()
        if long_axis is None:
            long_axis = max(range(3), key=lambda i: size[i])
        offset = (random.random() * 7, random.random() * 7)
        default = self.slot(material)
        origin = Vector(center)
        for face in part.faces:
            n = face.normal
            axis = max(range(3), key=lambda i: abs(n[i]))
            face.smooth = abs(n[axis]) < 0.999          # 평평한 면은 각지게, 둥근 모서리는 부드럽게
            face.material_index = self.slot(pick(n)) if pick and not face.smooth else default
            others = [i for i in range(3) if i != axis]
            u_axis, v_axis = (long_axis, [i for i in others if i != long_axis][0]) if long_axis in others else others
            for loop in face.loops:
                co = loop.vert.co
                custom = uv(n, co + origin) if uv else None
                if custom:
                    loop[layer].uv = custom
                elif wood:
                    loop[layer].uv = (co[u_axis] * uv_scale + offset[0], co[v_axis] * uv_scale + offset[1])
        self._merge(part, Matrix.Translation(center))

    def molding(self, profile, half_x, front_z, back_z, material, base_y=0.0):
        """몰딩: 단면(바깥으로 나온 거리, 높이)을 왼쪽 옆 -> 앞 -> 오른쪽 옆으로 돌려 두른다.
        단면은 아래에서 위로, 나무가 안쪽에 오도록 적는다. 모서리는 45도로 맞물린다.
        """
        part = bmesh.new()
        layer = part.loops.layers.uv.new('UVMap')
        rows = []
        lengths = [0.0]
        for i, (o, y) in enumerate(profile):
            if i:
                lengths.append(lengths[-1] + math.hypot(o - profile[i - 1][0], y - profile[i - 1][1]))
            yy = base_y + y
            rows.append([part.verts.new(p) for p in ((-(half_x + o), yy, back_z), (-(half_x + o), yy, front_z + o),
                                                     (half_x + o, yy, front_z + o), (half_x + o, yy, back_z))])
        outward = (Vector((-1, 0, 0)), Vector((0, 0, 1)), Vector((1, 0, 0)))
        along = (2, 0, 2)
        offset = (random.random() * 7, random.random() * 7)
        index = self.slot(material)
        for i in range(len(profile) - 1):
            do = profile[i + 1][0] - profile[i][0]
            dy = profile[i + 1][1] - profile[i][1]
            if abs(do) + abs(dy) < 1e-9:
                continue
            for j in range(3):
                face = part.faces.new((rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]))
                face.normal_update()
                expected = outward[j] * dy + Vector((0, 1, 0)) * (-do)
                if face.normal.dot(expected) < 0:
                    face.normal_flip()
                face.smooth = True
                face.material_index = index
                for loop in face.loops:
                    row = i if loop.vert in rows[i] else i + 1
                    loop[layer].uv = (loop.vert.co[along[j]] * UV_WOOD + offset[0] + j * 1.37,
                                      lengths[row] * UV_WOOD + offset[1])
        self._merge(part, Matrix.Identity(4))

    def extrude_y(self, profile, y0, y1, material, inside, cap_material=None, uv_rect=(0, 0, 1, 1),
                  closed=False, pages=False):
        """(x, z) 점들을 이은 단면을 세로(y)로 뽑는다. 책등이나 속지 뭉치처럼 한 방향으로 둥근 형태에 쓴다.
        inside   물체 안쪽에 있는 점(면이 바깥을 보게 하는 기준)
        closed   단면의 끝점을 첫 점과 이어 속이 찬 기둥으로 만든다
        uv_rect  단면을 따라 0~1, 세로로 0~1 인 UV를 이 사각형 안에 편다
        pages    속지용 UV: 종이가 쌓인 방향(단면을 따라가는 방향)이 질감의 세로가 된다
        """
        part = bmesh.new()
        layer = part.loops.layers.uv.new('UVMap')
        count = len(profile)
        lengths = [0.0]
        for i in range(1, count + (1 if closed else 0)):
            a, c = profile[i - 1], profile[i % count]
            lengths.append(lengths[-1] + math.hypot(c[0] - a[0], c[1] - a[1]))
        total = lengths[-1] or 1.0
        low = [part.verts.new((x, y0, z)) for x, z in profile]
        high = [part.verts.new((x, y1, z)) for x, z in profile]
        index = self.slot(material)
        for i in range(count if closed else count - 1):
            j = (i + 1) % count
            face = part.faces.new((low[i], low[j], high[j], high[i]))
            face.normal_update()
            outward = Vector(((profile[i][0] + profile[j][0]) / 2 - inside[0], 0,
                              (profile[i][1] + profile[j][1]) / 2 - inside[1]))
            if face.normal.dot(outward) < 0:
                face.normal_flip()
            face.smooth = True
            face.material_index = index
            for loop in face.loops:
                top = loop.vert in high
                along = lengths[i] if loop.vert in (low[i], high[i]) else lengths[i + 1]
                if pages:
                    loop[layer].uv = (y1 if top else y0, along)
                else:
                    loop[layer].uv = (uv_rect[0] + along / total * uv_rect[2],
                                      uv_rect[1] + (1.0 if top else 0.0) * uv_rect[3])
        if cap_material is not None:
            cap = self.slot(cap_material)
            for ring, up in ((high, 1), (low, -1)):
                face = part.faces.new(ring)
                face.normal_update()
                if face.normal.y * up < 0:
                    face.normal_flip()
                face.smooth = True                      # 옆면과는 각이 커서 따로 놀고, 면 자체는 평평하게 보인다
                face.material_index = cap
                if pages:
                    for loop in face.loops:
                        loop[layer].uv = (loop.vert.co.x, loop.vert.co.z)
        self._merge(part, Matrix.Identity(4))

    def frame_molding(self, profile, half_w, half_h, material):
        """벽에 붙는 네모난 틀 몰딩(문선). 단면은 (열린 곳에서 바깥으로 나간 거리, 벽에서 튀어나온 높이)이고
        안쪽 가장자리에서 바깥으로, 나무가 벽 쪽에 오도록 적는다. 네 모서리는 45도로 맞물린다.
        """
        part = bmesh.new()
        layer = part.loops.layers.uv.new('UVMap')
        rows = []
        lengths = [0.0]
        for i, (o, d) in enumerate(profile):
            if i:
                lengths.append(lengths[-1] + math.hypot(o - profile[i - 1][0], d - profile[i - 1][1]))
            x, y = half_w + o, half_h + o
            rows.append([part.verts.new(p) for p in ((-x, -y, d), (-x, y, d), (x, y, d), (x, -y, d))])
        outward = (Vector((-1, 0, 0)), Vector((0, 1, 0)), Vector((1, 0, 0)), Vector((0, -1, 0)))
        along = (1, 0, 1, 0)
        offset = (random.random() * 7, random.random() * 7)
        index = self.slot(material)
        for i in range(len(profile) - 1):
            do = profile[i + 1][0] - profile[i][0]
            dd = profile[i + 1][1] - profile[i][1]
            if abs(do) + abs(dd) < 1e-9:
                continue
            for j in range(4):
                k = (j + 1) % 4
                face = part.faces.new((rows[i][j], rows[i][k], rows[i + 1][k], rows[i + 1][j]))
                face.normal_update()
                expected = outward[j] * (-dd) + Vector((0, 0, 1)) * do
                if face.normal.dot(expected) < 0:
                    face.normal_flip()
                face.smooth = True
                face.material_index = index
                for loop in face.loops:
                    row = i if loop.vert in rows[i] else i + 1
                    loop[layer].uv = (loop.vert.co[along[j]] * UV_WALL + offset[0] + j * 1.37,
                                      lengths[row] * UV_WALL + offset[1])
        self._merge(part, Matrix.Identity(4))

    def lathe(self, profile, center, material, axis='y', steps=56, pick=None, tilt=None):
        """(반지름, 축 방향 위치) 점들을 축 둘레로 돌려 만든 회전체."""
        part = bmesh.new()
        verts = [part.verts.new((r, 0, a)) for r, a in profile]
        edges = [part.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
        bmesh.ops.spin(part, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), dvec=(0, 0, 0),
                       angle=2 * math.pi, steps=steps, use_duplicate=False)
        bmesh.ops.remove_doubles(part, verts=list(part.verts), dist=1e-5)
        bmesh.ops.recalc_face_normals(part, faces=list(part.faces))
        # UV: 결(질감의 U)이 축을 따라 흐르고, 둘레 방향으로 감긴다.
        # UV가 없는 면에 요철 질감을 입히면 웹에서 계산이 깨져 화면 전체가 검게 나오므로 반드시 넣는다.
        layer = part.loops.layers.uv.new('UVMap')
        girth = max(r for r, _ in profile)
        for face in part.faces:
            angles = [math.atan2(l.vert.co.y, l.vert.co.x) if l.vert.co.xy.length > 1e-7 else None for l in face.loops]
            known = [a for a in angles if a is not None] or [0.0]
            if max(known) - min(known) > math.pi:              # 이음매를 가로지르는 면
                known = [a + 2 * math.pi if a < 0 else a for a in known]
                angles = [None if a is None else (a + 2 * math.pi if a < 0 else a) for a in angles]
            middle = sum(known) / len(known)
            for loop, angle in zip(face.loops, angles):
                loop[layer].uv = (loop.vert.co.z * UV_WOOD, (middle if angle is None else angle) * girth * UV_WOOD)
        to_three = {'y': SPIN_TO_Y, 'x': SPIN_TO_X}.get(axis, Matrix.Identity(4))
        bmesh.ops.transform(part, matrix=to_three, verts=list(part.verts))
        part.normal_update()
        default = self.slot(material)
        for face in part.faces:
            face.smooth = True
            face.material_index = self.slot(pick(face.normal, face.calc_center_median())) if pick else default
        # tilt: 원점(회전체의 기준점)을 중심으로 기울인 뒤 제자리에 놓는다
        self._merge(part, Matrix.Translation(center) @ (tilt or Matrix.Identity(4)))

    def sphere(self, radius, center, material):
        part = bmesh.new()
        part.loops.layers.uv.new('UVMap')
        bmesh.ops.create_uvsphere(part, u_segments=28, v_segments=18, radius=radius)
        index = self.slot(material)
        for face in part.faces:
            face.smooth = True
            face.material_index = index
        self._merge(part, Matrix.Translation(center))

    def finish(self, parent=None, extras=None):
        bm = self.bm
        bm.normal_update()
        # 모서리 정점의 법선을 맞닿은 평면 쪽으로 끌어당겨, 넓은 면이 울지 않고 모서리만 빛을 받게 한다
        normals = []
        for face in bm.faces:
            for loop in face.loops:
                if not face.smooth:
                    normals.append(face.normal.copy())
                    continue
                linked = loop.vert.link_faces
                flats = [f for f in linked if not f.smooth]
                total = Vector((0, 0, 0))
                if flats:
                    for f in flats:
                        total += f.normal
                else:
                    for f in linked:
                        if f.normal.dot(face.normal) > 0.5:
                            total += f.normal * f.calc_area()
                normals.append(total.normalized() if total.length > 1e-9 else face.normal.copy())
        mesh = bpy.data.meshes.new(self.name)
        bm.to_mesh(mesh)
        bm.free()
        bpy.data.meshes.remove(self.scratch)
        for polygon in mesh.polygons:
            polygon.use_smooth = True
        mesh.normals_split_custom_set(normals)
        for material in self.materials:
            mesh.materials.append(material)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        if parent:
            obj.parent = parent
        for key, value in (extras or {}).items():
            obj[key] = value
        return obj


def cylinder(radius, a0, a1):
    return [(0, a1), (radius, a1), (radius, a0), (0, a0)]


def arc(center, radius, start, end, steps):
    """몰딩 단면에 쓰는 원호. center=(바깥 방향, 높이), 각도는 도 단위."""
    points = []
    for i in range(steps + 1):
        t = math.radians(start + (end - start) * i / steps)
        points.append((center[0] + radius[0] * math.cos(t), center[1] + radius[1] * math.sin(t)))
    return points


# ---------------------------------------------------------------- 물체

def build_cabinet(name, inner, M):
    """책 수납장. 바닥이 y=0 이고, 웹에서 방 바닥 높이로 옮겨 놓는다.

    사펠리 무늬목으로 마감한 사이드보드. 결은 옆판에서는 세로로, 윗판과 선반에서는 가로로 흐른다.
    윗판은 몸통에서 살짝 떠 보이도록 그림자 틈을 두고 얹었고, 뒤판은 좌우 대칭으로 맞붙인 두 장이다.
    아래로 갈수록 가늘어지며 바깥으로 벌어진 둥근 다리에 황동 발을 끼웠고, 가운데 선반 앞에는 황동 띠를 둘렀다.
    """
    outer = inner + CAB['side'] * 2
    half = outer / 2
    front = CAB['depth'] / 2
    back = -CAB['depth'] / 2
    leg_height = CAB['plinth']
    floors = [leg_height + CAB['board'] + i * (CAB['tierHeight'] + CAB['board']) for i in range(CAB['tiers'])]
    top_y = floors[-1] + CAB['tierHeight'] + CAB['top']
    gap = 0.014                                         # 윗판 아래의 그림자 틈
    slab = CAB['top'] - gap
    side_top = top_y - CAB['top']
    side_x = inner / 2 + CAB['side'] / 2
    wood = M['cabinet_wood']
    b = Builder(name)

    # 옆판: 통판처럼 보이도록 결을 세로로
    for x in (-side_x, side_x):
        b.box((CAB['side'], side_top - leg_height, CAB['depth']), (x, (side_top + leg_height) / 2, 0), wood,
              bevel=0.006, segments=3, wood=True)
    # 윗판: 사방으로 조금 더 나오고, 아랫면 모서리를 크게 굴려 얇고 가벼워 보인다
    overhang = CAB['topOverhang']
    b.box((outer + overhang * 2, slab, CAB['depth'] + overhang), (0, top_y - slab / 2, overhang / 2), wood,
          bevel=0.012, segments=4, wood=True)
    # 그림자 틈: 윗판과 몸통 사이의 어두운 띠
    b.box((outer - 0.02, gap, CAB['depth'] - 0.02), (0, side_top + gap / 2, 0), M['shadow_gap'], bevel=0)
    # 몸통의 천장판
    b.box((inner + 0.002, 0.03, CAB['depth'] - CAB['back']), (0, side_top - 0.015, CAB['back'] / 2), wood, bevel=0.003, wood=True)

    # 선반: 앞에 통나무 코를 붙인 듯 둥글린 판. 옆판보다 살짝 안으로 들어간다
    shelf_depth = CAB['depth'] - CAB['back'] - 0.03
    shelf_z = (CAB['back'] - 0.03) / 2 + 0.002
    for y in floors:
        b.box((inner + 0.002, CAB['board'], shelf_depth), (0, y - CAB['board'] / 2, shelf_z), wood,
              bevel=0.009, segments=4, wood=True)
    # 가운데 선반 앞의 황동 띠
    for y in floors[1:]:
        b.box((inner - 0.004, CAB['board'] * 0.3, 0.006), (0, y - CAB['board'] / 2, shelf_z + shelf_depth / 2 + 0.001),
              M['brass'], bevel=0.0015, segments=1)

    # 뒤판: 가운데에서 맞붙인 두 장. 결을 세로로 두고, 사이에 가는 홈이 있다
    for side in (-1, 1):
        b.box((inner / 2 - 0.001, side_top - leg_height, CAB['back']),
              (side * inner / 4, (side_top + leg_height) / 2, back + CAB['back'] / 2), M['cabinet_back'],
              bevel=0.003, segments=1, wood=True, long_axis=1)

    # 받침: 무광 검정 철제 틀. 네모난 관으로 짠 테 아래로 곧은 다리가 내려오고, 바닥에는 높이 조절 발이 있다.
    # 몸통보다 조금 안으로 들어가 있어 나무 몸통이 가볍게 떠 보인다
    steel = M['steel']
    tube = 0.055
    inset = 0.06
    foot = 0.014
    rail_y = leg_height - tube / 2
    x_edge = half - inset - tube / 2
    z_edge = front - inset - tube / 2
    for z in (z_edge, -z_edge):
        b.box((outer - inset * 2, tube, tube), (0, rail_y, z), steel, bevel=0.006, segments=2)
    columns = [-x_edge, x_edge] + ([0.0] if outer > 2.4 else [])
    for x in columns:
        b.box((tube, tube, CAB['depth'] - inset * 2 - tube * 2), (x, rail_y, 0), steel, bevel=0.006, segments=2)
        for z in (z_edge, -z_edge):
            b.box((tube, leg_height - tube - foot, tube), (x, foot + (leg_height - tube - foot) / 2, z), steel,
                  bevel=0.006, segments=2)
            b.lathe(cylinder(tube * 0.4, 0, foot), (x, 0, z), M['steel_foot'], steps=20)

    return b.finish()


# ---------------------------------------------------------------- 책
# 책은 직접 만들지 않고, 실제 책을 본떠 만든 세트(Poly Haven CC0 "decorative_book_set_01", 87권)를 쓴다.
# 세트의 책은 권마다 따로 떨어진 물체이고, 책 종류별 바탕 질감 위에 권마다 다른 표지 그림(뒤표지·책등·앞표지가
# 이어진 한 장)을 닳은 자국과 함께 섞는 재질을 갖고 있다. 이 재질은 웹으로 그대로 가져갈 수 없어서 구워서 쓴다.
#   꽂아 둔 책   자리에 놓고 하나로 합친 뒤, 겉모습(색, 거칠기)을 그림 한 장에 굽는다
#   작업물 책   표지는 웹에서 제목을 넣어 그리므로, 표지와 무관한 바탕(닳은 자국, 속지)과 "표지가 비치는 정도"로 나눠 굽는다

def solid_image(name, color):
    """한 가지 색으로 채운 작은 그림."""
    code = color.lstrip('#')
    rgb = [int(code[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    image = bpy.data.images.new(name, 8, 8, alpha=False)
    image.pixels.foreach_set(np.tile(np.array([*rgb, 1.0], dtype=np.float32), 64))
    image.update()
    return image


def save_png(name, rgb, colorspace):
    """(높이, 너비, 3) 값을 PNG 로 저장하고, 재질에 쓸 수 있는 그림으로 돌려준다. 값은 이미 그 색공간으로 적힌 것이어야 한다."""
    h, w = rgb.shape[:2]
    image = bpy.data.images.new(name, width=w, height=h, alpha=False)
    image.colorspace_settings.name = colorspace
    rgba = np.concatenate([np.clip(rgb, 0, 1), np.ones((h, w, 1), dtype=np.float32)], axis=2).astype(np.float32)
    image.pixels.foreach_set(rgba.ravel())
    TEXTURES.mkdir(parents=True, exist_ok=True)
    image.filepath_raw = str(TEXTURES / f'{name}.png')
    image.file_format = 'PNG'
    image.save()
    return image


def bake_texture(objects, name, size, uv_layer, kind, passes=None, margin=8):
    """재질의 한 성분(색, 거칠기)을 그림으로 굽는다. 조명과는 무관하다. 반환: (크기, 크기, 3) 선형 값."""
    scene = bpy.context.scene
    image = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    image.colorspace_settings.name = 'Non-Color'
    for obj in objects:
        for material in obj.data.materials:
            nodes = material.node_tree.nodes
            node = nodes.get('BakeTarget') or nodes.new('ShaderNodeTexImage')
            node.name = 'BakeTarget'
            node.image = image
            nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.hide_render = False
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    samples = scene.cycles.samples
    scene.cycles.samples = 4
    bpy.ops.object.bake(type=kind, pass_filter=passes or set(), uv_layer=uv_layer, use_clear=True, margin=margin,
                        use_selected_to_active=False)
    scene.cycles.samples = samples
    values = np.empty(size * size * 4, dtype=np.float32)
    image.pixels.foreach_get(values)
    bpy.data.images.remove(image)
    return values.reshape(size, size, 4)[:, :, :3]


def arrange_uv(mesh, order):
    """UV 층을 정해진 순서와 이름으로 다시 만든다. order = [(지금 이름, 새 이름), ...]. 첫 번째가 기본 UV가 된다."""
    data = {}
    for old, _ in order:
        values = np.empty(len(mesh.loops) * 2, dtype=np.float32)
        mesh.uv_layers[old].data.foreach_get('uv', values)
        data[old] = values
    while mesh.uv_layers:
        mesh.uv_layers.remove(mesh.uv_layers[0])
    for old, new in order:
        layer = mesh.uv_layers.new(name=new, do_init=False)
        layer.data.foreach_set('uv', data[old])
    first = mesh.uv_layers[order[0][1]]
    mesh.uv_layers.active = first
    first.active_render = True


def textured_material(name, color, orm, normal=None, uv_map=None):
    """구운 그림으로 된 단순한 재질(웹으로 그대로 나간다): 색, 거칠기(초록)·금속성(파랑), 요철."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    p = principled(m)

    def tex(image):
        node = tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        if uv_map:
            coordinate = tree.nodes.new('ShaderNodeUVMap')
            coordinate.uv_map = uv_map
            tree.links.new(coordinate.outputs['UV'], node.inputs['Vector'])
        return node

    tree.links.new(tex(color).outputs['Color'], p.inputs['Base Color'])
    sep = tree.nodes.new('ShaderNodeSeparateColor')
    sep.mode = 'RGB'
    tree.links.new(tex(orm).outputs['Color'], sep.inputs[0])
    tree.links.new(sep.outputs[1], p.inputs['Roughness'])
    tree.links.new(sep.outputs[2], p.inputs['Metallic'])
    if normal:
        bump = tree.nodes.new('ShaderNodeNormalMap')
        if uv_map:
            bump.uv_map = uv_map
        tree.links.new(tex(normal).outputs['Color'], bump.inputs['Color'])
        tree.links.new(bump.outputs['Normal'], p.inputs['Normal'])
    return m


def load_book_library(scene):
    """책 세트를 불러와 권마다 형태를 정리한다.
    변형(휨, 다듬기)을 적용하고, 기준점을 "책등 앞면의 아래 가운데"로 맞춘다. 책등은 -Y 쪽, 앞표지는 +X 쪽이다.
    반환: (책 목록 [{name, kind, cover, mesh, size(두께, 깊이, 높이: m)}], 작업물 책의 원형으로 쓸 한 권)
    """
    folder = DOWNLOADS / 'decorative_book_set_01'
    known = set(bpy.data.images)
    with bpy.data.libraries.load(str(folder / 'decorative_book_set_01.blend'), link=False) as (source, target):
        target.objects = list(source.objects)
    sources = [o for o in target.objects if o is not None and o.type == 'MESH']
    # 그림 경로가 원래 파일 기준으로 적혀 있어서, 찾지 못하는 것은 받아 둔 폴더에서 다시 찾는다
    for image in bpy.data.images:
        if image in known or image.source != 'FILE' or not image.filepath:
            continue
        if not Path(bpy.path.abspath(image.filepath)).exists():
            local = folder / 'textures' / Path(image.filepath.replace('\\', '/')).name
            if local.exists():
                image.filepath = str(local)
                image.reload()
            else:
                log('missing book texture', image.filepath)
    for obj in sources:
        scene.collection.objects.link(obj)

    def evaluate(objects, level, prefix):
        """면을 level 번 더 잘게 나눈 형태로 굳힌다."""
        for obj in objects:
            for modifier in obj.modifiers:
                if modifier.type == 'SUBSURF':
                    modifier.levels = modifier.render_levels = level
        bpy.context.view_layer.update()
        deps = bpy.context.evaluated_depsgraph_get()
        books = []
        for obj in objects:
            mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
            mesh.transform(obj.matrix_world)
            co = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
            mesh.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            low, high = co.min(axis=0), co.max(axis=0)
            co -= np.array([(low[0] + high[0]) / 2, low[1], low[2]], dtype=np.float32)
            mesh.vertices.foreach_set('co', co.ravel())
            mesh.update()
            mesh.name = prefix + obj.name
            books.append({'name': obj.name, 'kind': obj.name.rsplit('_cover', 1)[0], 'mesh': mesh,
                          'cover': mesh.materials[0].name if mesh.materials else obj.name,
                          'size': tuple(float(v) for v in (high - low))})
        return books

    library = evaluate(sources, BOOKS['subdivision'], 'lib_')
    hero = evaluate([o for o in sources if o.name == BOOKS['heroSource']], BOOKS['heroSubdivision'], 'hero_')[0]
    for obj in sources:
        bpy.data.objects.remove(obj, do_unlink=True)
    log('book library', len(library), 'books', len({b['cover'] for b in library}), 'covers',
        sorted({b['kind'] for b in library}), 'faces per book', len(library[0]['mesh'].polygons))
    return library, hero


def book_deck(library, rng):
    """꽂을 책을 섞어 둔 더미. 칸에 들어가는 종류만 고르고, 같은 표지가 두 번 나오지 않게 한 권씩만 앞에 둔다."""
    scale = BOOKS['scale']
    max_height = CAB['tierHeight'] - 0.05
    max_depth = CAB['depth'] - REC['inset'] - CAB['back'] - 0.08
    fits = [b for b in library if b['kind'] in BOOKS['kinds']
            and b['size'][2] * scale <= max_height and b['size'][1] * scale <= max_depth]
    rng.shuffle(fits)
    seen, first, again = set(), [], []
    for book in fits:
        (again if book['cover'] in seen else first).append(book)
        seen.add(book['cover'])
    return first + again


def place_book(book, name, x, floor_y, front_z, yaw=0.0, lean=0.0, lying=False, face_down=False, hidden=()):
    """책 한 권을 놓는다(three.js 좌표). front_z 는 책등 앞면, floor_y 는 바닥.
    세운 책: x 는 두께의 가운데.  기댄 책: x 는 받침점(왼쪽 아래 모서리).  눕힌 책: x 는 오른쪽 끝.
    face_down: 눕힐 때 앞표지가 아래로 가게 뒤집는다.
    hidden: 다른 것에 가려 보이지 않을 면('left' 뒤표지, 'right' 앞표지, 'back' 책배, 'top', 'bottom').
            그림에 작게 담도록 표시해 둔다.
    """
    scale = BOOKS['scale']
    mesh = book['mesh'].copy()
    mesh.name = name
    normals = np.empty(len(mesh.polygons) * 3, dtype=np.float32)
    mesh.polygons.foreach_get('normal', normals)
    n = normals.reshape(-1, 3)
    sides = {'right': n[:, 0] > 0.9, 'left': n[:, 0] < -0.9, 'back': n[:, 1] > 0.9, 'top': n[:, 2] > 0.9,
             'bottom': n[:, 2] < -0.9}
    flags = np.zeros(len(n), dtype=np.int32)
    for side in hidden:
        flags[sides[side]] = 1
    mesh.attributes.new('sparse', 'INT', 'FACE').data.foreach_set('value', flags)

    obj = bpy.data.objects.new(name, mesh)
    thickness = book['size'][0] * scale
    obj.scale = (scale, scale, scale)
    if lying and face_down:
        obj.rotation_euler = (0, math.pi / 2, yaw)
        obj.location = (x - book['size'][2] * scale, -front_z, floor_y + thickness / 2)
    elif lying:
        # 앞표지가 위로 오게 눕힌다. 책등은 그대로 앞을 보고, 책 위쪽이 왼쪽으로 간다
        obj.rotation_euler = (0, -math.pi / 2, yaw)
        obj.location = (x, -front_z, floor_y + thickness / 2)
    elif lean:
        obj.rotation_euler = (0, -lean, 0)
        obj.location = (x + thickness / 2 * math.cos(lean), -front_z, floor_y + thickness / 2 * math.sin(lean))
    else:
        obj.rotation_euler = (0, 0, yaw)
        obj.location = (x, -front_z, floor_y)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def fill_zone(zone, deck, rng, front_z, name):
    """구간 하나를 책으로 채운다. deck 은 섞어 둔 책 더미로, 앞에서부터 들어가는 책을 뽑아 쓴다."""
    scale, gap = BOOKS['scale'], BOOKS['gap']
    width = zone['x1'] - zone['x0']

    def take(room, footprint):
        for i, book in enumerate(deck):
            if footprint(book) <= room:
                return deck.pop(i)
        return None

    upright = lambda book: book['size'][0] * scale
    # 마지막 한 권을 왼쪽 책에 기대어 세우는 구간: 그 책이 차지할 폭을 먼저 떼어 둔다
    leaner, lean = None, BOOKS['lean']
    if zone['lean']:
        tilted = lambda book: book['size'][2] * scale * math.sin(lean) + book['size'][0] * scale * math.cos(lean)
        leaner = take(width - 0.12, tilted)
        if leaner:
            width -= tilted(leaner) + gap
    chosen, used = [], 0.0
    while True:
        book = take(width - used, upright)
        if not book:
            break
        chosen.append(book)
        used += upright(book) + gap
    if leaner and not chosen:
        # 기댈 책이 없으면 그냥 세운다
        chosen, used, leaner = [leaner], upright(leaner) + gap, None

    left_aligned = zone['align'] == 'left'
    cursor = zone['x0'] if left_aligned else zone['x1'] - max(used - gap, 0)
    placed = []
    log(name, [book['name'] for book in chosen] + ([leaner['name'] + ' (leaning)'] if leaner else []))
    for i, book in enumerate(chosen):
        # 구간의 열린 쪽 끝에 선 책은 옆면(표지)이 보인다
        open_side = 'right' if left_aligned and i == len(chosen) - 1 and not leaner else 'left' if not left_aligned and i == 0 else None
        hidden = [side for side in ('left', 'right', 'back', 'bottom') if side != open_side]
        z = front_z - rng.uniform(0, BOOKS['depthJitter'])        # 책등이 완벽히 줄 맞춰 있지 않게
        placed.append(place_book(book, f'{name}_{i}', cursor + upright(book) / 2, zone['floorY'], z,
                                 yaw=rng.uniform(-BOOKS['yawJitter'], BOOKS['yawJitter']), hidden=hidden))
        cursor += upright(book) + gap
    if leaner:
        pivot = cursor - gap + leaner['size'][2] * scale * math.sin(lean)
        placed.append(place_book(leaner, f'{name}_lean', pivot, zone['floorY'], front_z - BOOKS['depthJitter'],
                                 lean=lean, hidden=('left', 'back', 'bottom')))
    return placed


def stack_books(deck, rng, right, floor_y, front_z, count, name):
    """눕혀 쌓은 책 몇 권. 큰 책이 아래로 가게 쌓는다.
    책등의 글자는 책마다 찍힌 방향이 다르다. 위에서 아래로 읽히는 책은 앞표지를 위로, 아래에서 위로 읽히는 책
    (BOOKS.readsUpward)은 앞표지를 아래로 눕혀야 글자가 바로 보인다.
    """
    scale = BOOKS['scale']
    chosen = []
    for _ in range(count):
        index = next((i for i, book in enumerate(deck) if book['kind'].startswith('book_')), None)
        if index is None:
            break
        chosen.append(deck.pop(index))
    chosen.sort(key=lambda book: -book['size'][1] * book['size'][2])
    log('stack (bottom to top)', [book['name'] for book in chosen])
    placed, y = [], floor_y
    for i, book in enumerate(chosen):
        face_down = book['name'] in BOOKS['readsUpward']
        # 맨 위 책의 위를 보는 표지만 보인다
        covers = ['left', 'right']
        if i == len(chosen) - 1:
            covers.remove('left' if face_down else 'right')
        placed.append(place_book(book, f'{name}_{i}', right - rng.uniform(0, 0.04), y, front_z - rng.uniform(0, 0.03),
                                 yaw=rng.uniform(-0.06, 0.06), lying=True, face_down=face_down, hidden=[*covers, 'back']))
        y += book['size'][0] * scale
    return placed


def unwrap_islands(obj, layer_name, margin, cardinal=False):
    """새 UV 층에 모든 면을 겹치지 않게 자동으로 편다.
    'sparse' 로 표시된 면(다른 책에 가려 보이지 않는 면)은 BOOKS.hiddenDensity 배로 줄여 담아, 보이는 면이 그림을 넉넉히 쓰게 한다.
    """
    mesh = obj.data
    mesh.uv_layers.active = mesh.uv_layers.new(name=layer_name)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    project = dict(angle_limit=math.radians(66), margin_method='FRACTION', area_weight=0.0, correct_aspect=True,
                   scale_to_bounds=False)
    count = len(mesh.polygons)
    sparse = np.zeros(count, dtype=np.int32)
    attribute = mesh.attributes.get('sparse')
    if attribute is not None:
        attribute.data.foreach_get('value', sparse)
    sparse = sparse > 0
    if not sparse.any():
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(island_margin=margin, **project)
        bpy.ops.object.mode_set(mode='OBJECT')
        return

    # 보이는 면과 가려진 면을 따로 편 다음(각각 그림 한 장을 꽉 채운다), 가려진 쪽을 줄이고 함께 다시 채워 넣는다
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    for group in (~sparse, sparse):
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='DESELECT')
        bpy.ops.object.mode_set(mode='OBJECT')
        mesh.polygons.foreach_set('select', group)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.uv.smart_project(island_margin=0.0, **project)
        bpy.ops.object.mode_set(mode='OBJECT')

    layer = mesh.uv_layers[layer_name]
    uv = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    layer.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    starts = np.empty(count, dtype=np.int32)
    totals = np.empty(count, dtype=np.int32)
    areas = np.empty(count, dtype=np.float32)
    mesh.polygons.foreach_get('loop_start', starts)
    mesh.polygons.foreach_get('loop_total', totals)
    mesh.polygons.foreach_get('area', areas)
    # 면마다 UV 에서의 넓이(신발끈 공식)
    following = np.arange(len(uv)) + 1
    following[starts + totals - 1] = starts
    cross = uv[:, 0] * uv[following, 1] - uv[following, 0] * uv[:, 1]
    uv_areas = np.abs(np.add.reduceat(cross, starts)) / 2
    density = lambda group: math.sqrt(float(uv_areas[group].sum()) / max(float(areas[group].sum()), 1e-9))
    factor = BOOKS['hiddenDensity'] * density(~sparse) / density(sparse)
    corner_sparse = np.repeat(sparse, totals)
    uv[corner_sparse] *= factor
    mesh.uv_layers[layer_name].data.foreach_set('uv', uv.ravel())

    bpy.context.tool_settings.use_uv_select_sync = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    options = dict(rotate=True, margin_method='FRACTION', margin=margin, shape_method='AABB')
    try:
        bpy.ops.uv.pack_islands(rotate_method='CARDINAL' if cardinal else 'ANY', **options)
    except TypeError:
        bpy.ops.uv.pack_islands(**options)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    mesh.uv_layers[layer_name].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    cross = uv[:, 0] * uv[following, 1] - uv[following, 0] * uv[:, 1]
    uv_areas = np.abs(np.add.reduceat(cross, starts)) / 2
    log('unwrapped', obj.name, layer_name, 'range', round(float(uv.min()), 3), round(float(uv.max()), 3),
        'used', round(float(uv_areas.sum()), 3), 'visible per unit', round(density(~sparse), 4))


def bake_books(parts, title, size):
    """꽂아 놓은 실제 책들을 하나로 합치고, 권마다 다른 복잡한 재질을 그림 두 장(색, 거칠기)으로 구워 단순한 재질 하나로 바꾼다."""
    count = len(parts)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    books = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    books.name = books.data.name = 'books_' + title
    unwrap_islands(books, 'Atlas', 0.004, cardinal=True)
    color = bake_texture([books], 'bake_color', size, 'Atlas', 'DIFFUSE', {'COLOR'}, margin=12)
    rough = bake_texture([books], 'bake_rough', size, 'Atlas', 'ROUGHNESS', margin=12)[..., 0]
    orm = np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], axis=2)
    material = textured_material('Books_' + title, save_png(f'books_{title.lower()}_color', srgb_encode(color), 'sRGB'),
                                 save_png(f'books_{title.lower()}_orm', orm, 'Non-Color'))
    books.data.materials.clear()
    books.data.materials.append(material)
    books.data.polygons.foreach_set('material_index', np.zeros(len(books.data.polygons), dtype=np.int32))
    arrange_uv(books.data, [('Atlas', 'UVMap')])
    log('books', title, 'count', count, 'faces', len(books.data.polygons))
    return books


def jacket_node(material):
    """세트의 책 재질에서 표지 그림이 꽂힌 자리(표지용 UV 를 쓰는 그림 노드)."""
    for node in material.node_tree.nodes:
        if node.type != 'TEX_IMAGE' or not node.inputs['Vector'].links:
            continue
        source = node.inputs['Vector'].links[0].from_node
        if source.type == 'UVMAP' and source.uv_map == 'cover':
            return node
    raise RuntimeError('표지 그림 노드를 찾지 못했다: ' + material.name)


def make_hero(entry, scene):
    """작업물 책의 원형: 세트의 양장본 한 권을 웹의 책 방향(+z 앞표지, -x 책등, 원점은 가운데)과 크기에 맞춘다."""
    mesh = entry['mesh']
    mesh.name = 'Book'
    thickness, depth, height = entry['size']
    sx, sy, sz = REC['width'] / depth, REC['height'] / height, REC['thickness'] / thickness
    # 세트의 좌표(x 두께, y 깊이, z 높이) -> Blender 좌표로 본 웹의 책(x 폭, -y 두께, z 높이)
    mesh.transform(Matrix(((0, sx, 0, -depth / 2 * sx), (-sz, 0, 0, 0), (0, 0, sy, -height / 2 * sy), (0, 0, 0, 1))))
    mesh.update()
    hero = bpy.data.objects.new('Book', mesh)
    scene.collection.objects.link(hero)

    # 표지 그림(뒤표지 · 책등 · 앞표지가 이어진 한 장)에서 각 면이 차지하는 범위. 웹에서 표지를 그릴 때 이 자리에 맞춘다
    cover = mesh.uv_layers['cover'].data
    groups = {'back': [], 'spine': [], 'front': []}
    for polygon in mesh.polygons:
        n, c = polygon.normal, polygon.center
        if n.y < -0.9 and c.y < -REC['thickness'] * 0.4:
            groups['front'].append(polygon)
        elif n.y > 0.9 and c.y > REC['thickness'] * 0.4:
            groups['back'].append(polygon)
        elif n.x < -0.8 and c.x < -REC['width'] * 0.45:
            groups['spine'].append(polygon)
    spans = {}
    for key, polygons in groups.items():
        points = np.array([cover[li].uv[:] for polygon in polygons for li in polygon.loop_indices])
        spans[key] = (points.min(axis=0), points.max(axis=0))
    rows = (min(spans['front'][0][1], spans['back'][0][1]), max(spans['front'][1][1], spans['back'][1][1]))
    # [뒤표지 u 시작·끝, 책등 u 시작·끝, 앞표지 u 시작·끝, 책 아래쪽 v, 위쪽 v]
    jacket = [float(spans['back'][0][0]), float(spans['back'][1][0]), float(spans['spine'][0][0]), float(spans['spine'][1][0]),
              float(spans['front'][0][0]), float(spans['front'][1][0]), float(rows[0]), float(rows[1])]
    jacket = [round(v, 4) for v in jacket]
    hero['jacket'] = jacket          # 물체에 적어 두면 에셋 파일에 함께 실려 웹에서 읽을 수 있다
    log('hero', entry['name'], 'scale', round(sx, 3), round(sy, 3), round(sz, 3), 'faces', len(mesh.polygons),
        'jacket', jacket)
    return hero


def bake_hero_maps(hero):
    """작업물 책의 바탕 그림을 굽고, 웹으로 내보낼 재질을 만든다.

    작업물 책의 표지는 웹에서 제목을 넣어 실시간으로 그린다. 그러려면 세트의 표지 재질(표지 그림 + 닳은 자국 + 속지)을
    "표지 그림과 무관한 바탕색"과 "표지 그림이 비치는 정도"로 나눠야 한다. 표지 자리에 흰색과 검은색을 넣고 각각 구우면
    검은색 결과가 바탕색, 둘의 차이가 비치는 정도다.  웹의 색 = 바탕색 + 표지 그림 x 비침.

    닳은 무늬는 재질 안에서 "물체마다 다른 난수"로 정해진다. 나란히 꽂힌 책들이 똑같이 닳아 있으면 가짜처럼 보이므로,
    물체 이름을 바꿔 가며(난수는 이름에서 나온다) 몇 가지를 굽고 작업물 책들이 번갈아 쓴다.
    반환: (내보낼 재질들, 굽는 장면에서 작업물 색을 입혀 쓸 원래 재질)
    """
    size = BOOKS['heroTexture']
    original = hero.data.materials[0]
    nodes = original.node_tree.nodes
    # 닳은 정도: 세트의 책은 꽤 낡았는데, 작업물 책은 그보다 잘 간수한 책으로 둔다
    tear = next(n for n in nodes if n.type == 'GROUP')
    for name, value in BOOKS['heroWear'].items():
        tear.inputs[name].default_value = value
    cover = jacket_node(original)
    normal = next(n.image for n in nodes if n.type == 'TEX_IMAGE' and n.image and '_nor' in n.image.name)
    kept = cover.image
    shades = {shade: solid_image('hero_' + shade, color) for shade, color in (('white', '#ffffff'), ('black', '#000000'))}
    materials = []
    for variant in range(BOOKS['heroVariants']):
        hero.name = f'Book_wear_{variant}'
        baked = {}
        for shade, image in shades.items():
            cover.image = image
            baked[shade] = bake_texture([hero], 'bake_hero_' + shade, size, 'standard_uv', 'DIFFUSE', {'COLOR'})
        rough = bake_texture([hero], 'bake_hero_rough', size, 'standard_uv', 'ROUGHNESS')[..., 0]
        show = np.clip((baked['white'] - baked['black']).mean(axis=2), 0, 1)
        orm = np.stack([np.ones_like(show), rough, show], axis=2)
        materials.append(textured_material(f'Book_{variant}', save_png(f'book_base_{variant}', srgb_encode(baked['black']), 'sRGB'),
                                           save_png(f'book_rough_show_{variant}', orm, 'Non-Color'), normal=normal, uv_map='Base'))
        log('hero maps', variant, 'jacket shows on', round(float((show > 0.5).mean()), 3), 'of the texture',
            'roughness', round(float(rough[show > 0.5].mean()), 3))
    cover.image = kept
    hero.name = 'Book'
    return materials, original


WORK_MATERIALS = {}


def work_material(original, index):
    """굽는 장면에서 작업물 책이 쓸 재질: 세트의 재질 그대로에, 표지 그림만 그 작업물의 색으로 바꾼 것."""
    if index not in WORK_MATERIALS:
        material = original.copy()
        material.name = f'Work_Staging_{index}'
        jacket_node(material).image = solid_image(f'work_color_{index}', CONFIG['works'][index]['color'])
        WORK_MATERIALS[index] = material
    return WORK_MATERIALS[index]


def finish_work(book, material):
    """작업물 책을 내보낼 모양으로 정리한다. UV 는 [표지 그림용, 구운 조명용, 바탕 그림용] 순서로 나간다."""
    arrange_uv(book.data, [('cover', 'UVMap'), ('Lightmap', 'Lightmap'), ('standard_uv', 'Base')])
    book.data.materials.clear()
    book.data.materials.append(material)


def build_room(M):
    floor_y, wall_z, wh = ROOM['floorY'], ROOM['wallZ'], ROOM['wainscotHeight']
    half, height, depth = ROOM['halfWidth'], ROOM['wallHeight'], ROOM['depth']
    span = half * 2
    root = bpy.data.objects.new('Room', None)
    bpy.context.scene.collection.objects.link(root)

    wall_uv = lambda n, co: (co.x * UV_WALL, co.y * UV_WALL)
    solid = Builder('Room_Wall_Solid')
    solid.box((span, height, 0.1), (0, floor_y + height / 2, wall_z - 0.05), M['wall'], bevel=0, uv=wall_uv)
    solid.finish(parent=root)

    # 넓은 화면용 벽: 창 자리를 비우고 네 조각으로 둘러싼다
    cabinet = CONFIG['layouts']['wide']['cabinet']
    wx = -(cabinet['outerWidth'] / 2 + WIN['offsetFromCabinet'])
    wy = WIN['centerY']
    hw, hh = WIN['width'] / 2 + 0.022, WIN['height'] / 2 + 0.022
    top, bottom = floor_y + height, floor_y
    opened = Builder('Room_Wall_Open')
    for x0, x1, y0, y1 in ((-half, wx - hw, bottom, top), (wx + hw, half, bottom, top),
                           (wx - hw, wx + hw, wy + hh, top), (wx - hw, wx + hw, bottom, wy - hh)):
        opened.box((x1 - x0, y1 - y0, 0.1), ((x0 + x1) / 2, (y0 + y1) / 2, wall_z - 0.05), M['wall'], bevel=0, uv=wall_uv)
    opened.finish(parent=root)

    floor = Builder('Room_Floor')
    # 널이 벽과 나란히 흐르도록 질감을 90도 돌려 붙인다
    floor.box((span, 0.1, depth), (0, floor_y - 0.05, wall_z + depth / 2), M['floor'], bevel=0,
              uv=lambda n, co: (co.z * UV_FLOOR, co.x * UV_FLOOR))
    floor.finish(parent=root)

    # 허리 벽판: 세로대와 가로대로 틀을 짜고, 그 사이 칸마다 안으로 들어간 판을 끼운다
    panel = Builder('Room_Wainscot')
    base_h = 0.16
    rail_top, rail_bottom, stile = 0.13, 0.12, 0.13
    frame_z = wall_z + 0.012 + 0.011
    panel.box((span, rail_top, 0.022), (0, floor_y + wh - rail_top / 2, frame_z), M['wainscot'], wood=True, uv_scale=UV_WALL, bevel=0.005)
    panel.box((span, rail_bottom, 0.022), (0, floor_y + base_h + rail_bottom / 2, frame_z), M['wainscot'], wood=True, uv_scale=UV_WALL, bevel=0.005)
    inner_bottom = floor_y + base_h + rail_bottom
    inner_top = floor_y + wh - rail_top
    pitch = 1.15
    centers = [k * pitch + pitch / 2 for k in range(-int(half / pitch) - 1, int(half / pitch) + 1)]
    for x in centers:
        panel.box((stile, inner_top - inner_bottom, 0.022), (x, (inner_top + inner_bottom) / 2, frame_z),
                  M['wainscot'], wood=True, uv_scale=UV_WALL, bevel=0.005)
        panel.box((pitch - stile, inner_top - inner_bottom, 0.012),
                  (x + pitch / 2, (inner_top + inner_bottom) / 2, wall_z + 0.006), M['wainscot'], wood=True, uv_scale=UV_WALL, bevel=0)
    panel.finish(parent=root)

    trim = Builder('Room_Trim')
    trim.box((span, 0.05, 0.068), (0, floor_y + wh + 0.025, wall_z + 0.034), M['trim'], wood=True, uv_scale=UV_WALL, bevel=0.014, segments=3)
    trim.box((span, 0.028, 0.044), (0, floor_y + wh - 0.014, wall_z + 0.022), M['trim'], wood=True, uv_scale=UV_WALL, bevel=0.008, segments=2)
    trim.box((span, base_h, 0.05), (0, floor_y + base_h / 2, wall_z + 0.025), M['trim'], wood=True, uv_scale=UV_WALL, bevel=0.012, segments=3)
    trim.finish(parent=root)
    return root


def build_window(M):
    """오르내리창. 원점은 벽 앞면의 창 중심이고, 창짝은 벽 속으로 들어가 있다(-z).

    벽에 두른 문선은 단면을 돌려 만든 몰딩이고, 창짝 두 장은 실제 창처럼 앞뒤로 어긋나 겹친다.
    유리, 걸쇠와 손잡이, 창턱과 그 아래 받침까지 따로 만든다. 창밖 풍경은 벽 뒤로 떨어진 면에 붙여
    보는 자리가 바뀌면 풍경이 창틀 뒤에서 따로 움직인다.
    """
    w, h = WIN['width'], WIN['height']
    paint = M['window_trim']
    b = Builder('Window')
    paint_box = dict(wood=True, uv_scale=UV_WALL)

    # 창밖 풍경을 붙일 면 (UV 0~1)
    view = WIN['viewSize']
    shift = WIN['viewShift']
    b.box((view, view, 0.002), (shift[0], shift[1], -WIN['viewDepth']), M['window_view'], bevel=0,
          uv=lambda n, co: ((co.x - shift[0]) / view + 0.5, (co.y - shift[1]) / view + 0.5))

    # 벽 두께만큼 들어간 옆면(문설주)
    reveal = WIN['reveal']
    for x in (-(w / 2 + 0.011), w / 2 + 0.011):
        b.box((0.022, h + 0.044, reveal), (x, 0, -reveal / 2), paint, bevel=0.002, **paint_box)
    for y in (-(h / 2 + 0.011), h / 2 + 0.011):
        b.box((w, 0.022, reveal), (0, y, -reveal / 2), paint, bevel=0.002, **paint_box)

    # 문선: 안쪽 둥근 모서리 -> 평평한 띠 -> 한 단 올라선 바깥 테
    casing = [(0.0, 0.0), (0.0, 0.016)]
    casing += arc((0.010, 0.016), (-0.010, 0.010), 0, 90, 5)[1:]
    casing += [(0.062, 0.026), (0.062, 0.034)]
    casing += arc((0.074, 0.034), (-0.012, 0.012), 0, 90, 5)[1:]
    casing += [(0.104, 0.046)]
    casing += arc((0.104, 0.034), (0.012, 0.012), 90, 0, 5)[1:]
    casing += [(0.116, 0.0)]
    b.frame_molding(casing, w / 2 + 0.022, h / 2 + 0.022, paint)
    # 문선 위의 갓: 얹은 판과 그 아래 작은 턱
    b.box((w + 0.34, 0.034, 0.085), (0, h / 2 + 0.022 + 0.116 + 0.017, 0.0425), paint, bevel=0.008, segments=3, **paint_box)
    b.box((w + 0.29, 0.02, 0.062), (0, h / 2 + 0.022 + 0.116 - 0.01, 0.031), paint, bevel=0.006, segments=2, **paint_box)

    # 창짝 두 장: 위짝은 뒤에, 아래짝은 앞에 있고 가운데에서 겹친다
    def sash(center_y, height, z, bottom_rail):
        stile, rail, depth, bar = 0.048, 0.048, 0.04, 0.02
        for x in (-(w / 2 - stile / 2), w / 2 - stile / 2):
            b.box((stile, height, depth), (x, center_y, z), paint, bevel=0.006, segments=2, **paint_box)
        b.box((w - stile * 2, rail, depth), (0, center_y + height / 2 - rail / 2, z), paint, bevel=0.006, segments=2, **paint_box)
        b.box((w - stile * 2, bottom_rail, depth), (0, center_y - height / 2 + bottom_rail / 2, z), paint,
              bevel=0.006, segments=2, **paint_box)
        inner_h = height - rail - bottom_rail
        inner_y = center_y + (bottom_rail - rail) / 2
        # 창살: 유리 앞뒤로 살짝 도드라진 가는 살
        b.box((bar, inner_h, depth * 0.7), (0, inner_y, z), paint, bevel=0.005, segments=2, **paint_box)
        b.box((w - stile * 2, bar, depth * 0.7), (0, inner_y, z), paint, bevel=0.005, segments=2, **paint_box)
        b.box((w - stile * 2 + 0.01, inner_h + 0.01, 0.005), (0, inner_y, z), M['glass'], bevel=0)

    half_h = h / 2
    overlap = 0.048
    sash_z = -reveal * 0.62
    sash(half_h / 2 - overlap / 4, half_h + overlap / 2, sash_z, 0.048)          # 위짝
    sash(-half_h / 2 + overlap / 4, half_h + overlap / 2, sash_z + 0.044, 0.07)  # 아래짝

    # 걸쇠(가운데 겹치는 가로대 위)와 손잡이 두 개(아래짝 밑 가로대)
    lock_z = sash_z + 0.044 + 0.02
    b.box((0.07, 0.012, 0.03), (0, overlap / 2 + 0.004, lock_z - 0.004), M['brass'], bevel=0.003)
    b.lathe(cylinder(0.011, 0, 0.014), (0, overlap / 2 + 0.012, lock_z - 0.004), M['brass'], steps=16)
    b.box((0.012, 0.01, 0.034), (0.02, overlap / 2 + 0.022, lock_z - 0.004), M['brass'], bevel=0.003)
    for x in (-w * 0.22, w * 0.22):
        b.box((0.075, 0.012, 0.018), (x, -half_h + 0.05, lock_z + 0.012), M['brass'], bevel=0.004, segments=2)
        b.box((0.012, 0.018, 0.014), (x - 0.028, -half_h + 0.05, lock_z + 0.004), M['brass'], bevel=0.002)
        b.box((0.012, 0.018, 0.014), (x + 0.028, -half_h + 0.05, lock_z + 0.004), M['brass'], bevel=0.002)

    # 창턱: 앞 코를 둥글린 판이 문선 밖으로 귀를 내밀고, 아래에는 받침 띠가 붙는다
    b.box((w + 0.38, 0.042, reveal + 0.17), (0, -(half_h + 0.022 + 0.021), (0.17 - reveal) / 2), paint,
          bevel=0.016, segments=4, **paint_box)
    b.box((w + 0.25, 0.085, 0.026), (0, -(half_h + 0.022 + 0.042 + 0.0425), 0.013), paint, bevel=0.008, segments=3, **paint_box)
    b.box((w + 0.29, 0.02, 0.036), (0, -(half_h + 0.022 + 0.042 + 0.085 + 0.006), 0.018), paint, bevel=0.007, segments=2, **paint_box)
    return b.finish()


def build_lamp(M):
    r = LAMP['shadeRadius']
    half = LAMP['shadeHeight'] / 2
    b = Builder('Lamp')
    # 두께가 있는 갓: 바깥면 -> 말린 테두리 -> 안쪽면
    profile = [(0, half + 0.015), (0.028, half + 0.015), (0.05, half - 0.002), (r, -half + 0.008),
               (r + 0.006, -half), (r, -half - 0.006), (r - 0.008, -half + 0.002),
               (0.046, half - 0.014), (0, half - 0.014)]
    b.lathe(profile, (0, 0, 0), M['lamp_metal'], steps=72,
            pick=lambda n, c: M['lamp_inner'] if n.y < -0.05 and c.y < half - 0.012 else M['lamp_metal'])
    b.lathe(cylinder(0.028, half + 0.015, half + 0.08), (0, 0, 0), M['lamp_metal'], steps=24)
    b.lathe(cylinder(0.006, half + 0.08, half + LAMP['cordLength']), (0, 0, 0), M['lamp_metal'], steps=8)
    b.sphere(0.065, (0, -half + 0.05, 0), M['bulb'])
    return b.finish()


def build_speaker(M):
    s = DECOR['speaker']
    w, h, d = s['width'], s['height'], s['depth']
    b = Builder('Speaker')
    b.box((w, h, d), (0, h / 2, 0), M['speaker_body'], bevel=0.018, segments=3)
    b.box((w - 0.04, h - 0.04, 0.006), (0, h / 2, d / 2 + 0.002), M['speaker_baffle'], bevel=0.003)
    front = d / 2 + 0.006
    woofer = [(0, 0.004), (0.034, -0.006), (0.085, 0.004), (0.097, 0.011), (0.108, 0.004),
              (0.118, 0.006), (0.118, -0.002), (0, -0.002)]
    b.lathe(woofer, (0, h * 0.36, front), M['speaker_cone'], axis='z', steps=48)
    tweeter = [(0, 0.012), (0.02, 0.008), (0.03, 0.0), (0.042, 0.004), (0.048, 0.004), (0.048, -0.002), (0, -0.002)]
    b.lathe(tweeter, (0, h * 0.78, front), M['speaker_cone'], axis='z', steps=36)
    return b.finish()


def build_crate(M):
    c = DECOR['crate']
    w, h, d = c['width'], c['height'], c['depth']
    b = Builder('Crate')
    b.box((w, h - 0.12, d), (0, (h - 0.12) / 2, 0), M['crate'], bevel=0.01)
    b.box((w + 0.016, 0.13, d + 0.016), (0, h - 0.065, 0), M['crate'], bevel=0.01)
    b.box((0.17, 0.075, 0.006), (0, h * 0.5, d / 2 + 0.003), M['brass'], bevel=0.002)
    b.box((0.14, 0.05, 0.007), (0, h * 0.5, d / 2 + 0.0036), M['paper'], bevel=0)
    return b.finish()


def import_meshes(asset, keep=None, drop=()):
    """Poly Haven(CC0) 모델 파일을 불러와 그 안의 물체들을 돌려준다(부모 관계는 풀고 변형은 형태에 굳힌다).
    keep: 이름이 이 글자로 끝나는 물체만 남긴다.  drop: 이름에 이 글자가 든 물체는 버린다.
    """
    before = {o.name for o in bpy.data.objects}
    bpy.ops.import_scene.gltf(filepath=str(DOWNLOADS / asset / 'model.gltf'))
    created = [o.name for o in bpy.data.objects if o.name not in before]
    meshes = [bpy.data.objects[n] for n in created if bpy.data.objects[n].type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    kept = [o.name for o in meshes if (not keep or o.name.endswith(keep)) and not any(word in o.name for word in drop)]
    for n in created:
        if n not in kept:
            bpy.data.objects.remove(bpy.data.objects[n], do_unlink=True)
    return [bpy.data.objects[n] for n in kept]


def mesh_points(obj):
    co = np.empty(len(obj.data.vertices) * 3, dtype=np.float32)
    obj.data.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)


def set_mesh_points(obj, co):
    obj.data.vertices.foreach_set('co', np.ascontiguousarray(co, dtype=np.float32).ravel())
    obj.data.update()


def lighten(obj, ratio):
    """삼각형 수를 줄인다(화면에 작게 나오는 것은 가볍게)."""
    modifier = obj.modifiers.new('Lighter', 'DECIMATE')
    modifier.ratio = ratio
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def split_loose(obj, wanted):
    """물체에서 서로 떨어진 조각들 가운데 wanted(조각의 최소·최대 모서리 좌표) 가 참인 것을 떼어 새 물체들로 돌려준다."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    seen, picked = set(), []
    for start in bm.verts:
        if start.index in seen:
            continue
        seen.add(start.index)
        stack, part = [start], []
        while stack:
            vert = stack.pop()
            part.append(vert)
            for edge in vert.link_edges:
                other = edge.other_vert(vert)
                if other.index not in seen:
                    seen.add(other.index)
                    stack.append(other)
        points = np.array([v.co[:] for v in part])
        if wanted(points.min(axis=0), points.max(axis=0)):
            picked.append({v.index for v in part})
    bm.free()

    def without(target, indices, keep):
        edit = bmesh.new()
        edit.from_mesh(target.data)
        doomed = [v for v in edit.verts if (v.index in indices) != keep]
        bmesh.ops.delete(edit, geom=doomed, context='VERTS')
        edit.to_mesh(target.data)
        edit.free()
        target.data.update()

    pieces = []
    for indices in picked:
        piece = obj.copy()
        piece.data = obj.data.copy()
        bpy.context.scene.collection.objects.link(piece)
        without(piece, indices, keep=True)
        pieces.append(piece)
    if picked:
        without(obj, set().union(*picked), keep=False)
    return pieces


def finish_prop(name, meshes, target_size, axis, decimate=None, hands=None, pivot=None):
    """물체들을 하나로 합치고, 바닥 중심을 원점으로 맞춘 뒤 원하는 크기로 줄인다.

    hands: {'Hour': 물체, ...} 시곗바늘. 웹에서 시각에 맞춰 돌리므로 합치지 않고 따로 내보낸다.
           바늘은 12시를 가리키게 세우고, 기준점을 바늘 축(pivot: 모델 좌표의 x, z)에 둔다.
    """
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active

    co = mesh_points(obj)
    low, high = co.min(axis=0), co.max(axis=0)
    scale = target_size / (high - low)[axis]
    origin = np.array([(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]], dtype=np.float32)
    set_mesh_points(obj, (co - origin) * scale)
    obj.name = name
    obj.data.name = name
    if decimate:
        lighten(obj, decimate)
    for material in obj.data.materials:
        material.name = f'{name}_{material.name}'

    for key, hand in (hands or {}).items():
        points = (mesh_points(hand) - origin) * scale
        axis_x, axis_z = (pivot[0] - origin[0]) * scale, (pivot[1] - origin[2]) * scale
        flat = points[:, [0, 2]] - np.array([axis_x, axis_z], dtype=np.float32)
        # 바늘이 가리키는 방향: 꼭짓점들이 가장 길게 늘어선 방향 가운데, 축에서 더 멀리 뻗은 쪽
        centered = flat - flat.mean(axis=0)
        _, vectors = np.linalg.eigh(centered.T @ centered)
        along = vectors[:, -1]
        reach = flat @ along
        if abs(reach.min()) > abs(reach.max()):
            along = -along
        turn = math.atan2(along[0], along[1])               # 12시에서 시계 방향으로 잰 각도
        c, s = math.cos(turn), math.sin(turn)
        depth = float(points[:, 1].mean())
        upright = np.stack([flat[:, 0] * c - flat[:, 1] * s, points[:, 1] - depth, flat[:, 0] * s + flat[:, 1] * c], axis=1)
        set_mesh_points(hand, upright)
        hand.name = hand.data.name = f'{name}_{key}'
        hand['axis'] = [round(float(v), 5) for v in (axis_x, depth, axis_z)]     # 소품 안에서 바늘 축의 자리
        log('hand', hand.name, 'was at', round(math.degrees(turn), 1), 'deg, length', round(float(upright[:, 2].max()), 3))
    log('prop', name, 'size', [round(float(v), 3) for v in (high - low) * scale])
    return obj


def import_prop(name, asset, target_size, axis, decimate=None):
    return finish_prop(name, import_meshes(asset), target_size, axis, decimate)


def import_wall_clock(name, target_size):
    """벽시계: 모델에 시침·분침·초침이 따로 들어 있다."""
    meshes = import_meshes('wall_clock')
    suffixes = {'Hour': 'hours_hand', 'Minute': 'minute_hand', 'Second': 'second_hand'}
    hands = {key: next(o for o in meshes if o.name.endswith(suffix)) for key, suffix in suffixes.items()}
    body = [o for o in meshes if o not in hands.values()]
    co = np.concatenate([mesh_points(o) for o in body])
    center = (co.min(axis=0) + co.max(axis=0)) / 2
    return finish_prop(name, body, target_size, 0, hands=hands, pivot=(center[0], center[2]))


def import_mantel_clock(name, target_size):
    """탁상시계: 바늘이 몸통과 한 물체로 묶여 있어서, 문자판 가운데에 놓인 얇고 긴 조각 둘을 찾아 떼어 낸다."""
    meshes = import_meshes('mantel_clock_01')
    glass = next(o for o in meshes if 'glass' in o.name)
    body = next(o for o in meshes if o is not glass)
    co = mesh_points(glass)
    center = (co.min(axis=0) + co.max(axis=0)) / 2
    radius = float((co.max(axis=0) - co.min(axis=0))[0]) / 2

    def is_hand(low, high):
        size = high - low
        long_side, short_side = max(size[0], size[2]), min(size[0], size[2])
        middle = (low + high) / 2
        near = abs(middle[0] - center[0]) < radius * 0.5 and abs(middle[2] - center[2]) < radius * 0.5
        return near and size[1] < radius * 0.03 and radius * 0.5 < long_side < radius * 1.05 and short_side < radius * 0.25

    # 바늘 하나가 앞면·옆면·뒷면 조각으로 나뉘어 있다. 길이가 비슷한 것끼리 묶으면 짧은 묶음이 시침, 긴 묶음이 분침이다
    pieces = split_loose(body, is_hand)
    length = lambda o: float(np.ptp(mesh_points(o), axis=0).max())
    lengths = [length(o) for o in pieces] or [0.0]
    middle = (min(lengths) + max(lengths)) / 2
    hands = {}
    for key, group in (('Hour', [o for o in pieces if length(o) < middle]), ('Minute', [o for o in pieces if length(o) >= middle])):
        if not group or max(lengths) - min(lengths) < radius * 0.05:
            raise RuntimeError(f'탁상시계의 바늘을 찾지 못했다(찾은 조각 {len(pieces)}개)')
        bpy.ops.object.select_all(action='DESELECT')
        for o in group:
            o.select_set(True)
        bpy.context.view_layer.objects.active = group[0]
        if len(group) > 1:
            bpy.ops.object.join()
        hands[key] = bpy.context.view_layer.objects.active
    return finish_prop(name, [body, glass], target_size, 0, hands=hands, pivot=(center[0], center[2]))


def import_plant(name, target_size):
    """바닥의 큰 화분: 토분(다른 화분 모델의 것)에 파키라(잎이 풍성하고 꼿꼿한 관엽식물)를 심는다."""
    pot = import_meshes('potted_plant_02', drop=('leaves',))
    tree = import_meshes('pachira_aquatica_01', keep=DECOR['plant']['variant'])
    for o in pot + tree:
        ratio = next((r for word, r in DECOR['plant']['lighten'].items() if word in o.name), None)
        if ratio:
            lighten(o, ratio)
    soil = max(float(mesh_points(o)[:, 2].max()) for o in pot if 'dirt' in o.name)
    trunk = mesh_points(next(o for o in tree if 'bark' in o.name))
    foot = trunk[trunk[:, 2] < trunk[:, 2].min() + 0.02]
    shift = np.array([-foot[:, 0].mean(), -foot[:, 1].mean(), soil - DECOR['plant']['sink'] - trunk[:, 2].min()], dtype=np.float32)
    for o in tree:
        set_mesh_points(o, mesh_points(o) + shift)
    return finish_prop(name, pot + tree, target_size, 2)


# ---------------------------------------------------------------- 조명 굽기

def cycles_device(scene):
    scene.cycles.device = 'CPU'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for backend in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
            try:
                prefs.compute_device_type = backend
                prefs.get_devices()
                if any(d.type == backend for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = d.type == backend
                    scene.cycles.device = 'GPU'
                    return backend
            except (TypeError, RuntimeError):
                pass
    except (KeyError, AttributeError):
        pass
    return 'CPU'


def three_coords(co):
    return (co.x, co.z, -co.y)


def planar_lightmap(obj, mapper, rect, front, limit=-0.5):
    """조명용 UV를 한 방향에서 본 모습 그대로 펼친다. 뒤를 향한 면은 쓰지 않는 구석으로 모은다.
    limit을 올리면 옆을 향한 면도 뺀다(창 구멍의 안쪽 면처럼 센 빛을 받는 옆면이 가장자리로 번지지 않게).
    """
    mesh = obj.data
    layer = mesh.uv_layers.new(name='Lightmap')
    world = obj.matrix_world
    pad = 0.004
    for polygon in mesh.polygons:
        n = polygon.normal
        facing = (n.x, n.z, -n.y)
        hidden = sum(a * b for a, b in zip(facing, front)) < limit
        for li in polygon.loop_indices:
            if hidden:
                layer.data[li].uv = (0.9995, 0.9995)
                continue
            u, v = mapper(*three_coords(world @ mesh.vertices[mesh.loops[li].vertex_index].co))
            u = min(max(u, 0), 1) * (1 - 2 * pad) + pad
            v = min(max(v, 0), 1) * (1 - 2 * pad) + pad
            layer.data[li].uv = (rect[0] + u * rect[2], rect[1] + v * rect[3])
    mesh.uv_layers.active = mesh.uv_layers['UVMap']


def unwrapped_lightmap(obj, rect=(0, 0, 1, 1)):
    """조명용 UV를 자동으로 펼친다(면이 여러 방향을 향한 물체용). rect 는 그림에서 이 물체가 쓸 칸이다."""
    mesh = obj.data
    active = mesh.uv_layers.active.name
    unwrap_islands(obj, 'Lightmap', 0.003)
    layer = mesh.uv_layers['Lightmap']
    uv = np.empty(len(mesh.loops) * 2, dtype=np.float32)
    layer.data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    uv[:, 0] = rect[0] + uv[:, 0] * rect[2]
    uv[:, 1] = rect[1] + uv[:, 1] * rect[3]
    layer.data.foreach_set('uv', uv.ravel())
    mesh.uv_layers.active = mesh.uv_layers[active]


def copy_object(source, name, location=(0, 0, 0), rotation=(0, 0, 0), scale=(1, 1, 1), material=None, unique=False):
    """굽는 장면에 세워 둘 복제본. 위치·회전·크기는 three.js 좌표로 받는다.
    unique: 형태 데이터를 따로 복사한다(나중에 합치거나, 조명용 UV를 따로 펼칠 것).
    """
    obj = source.copy()
    obj.name = name
    if material or unique:
        obj.data = source.data.copy()
        obj.data.name = name
    if material:
        for i in range(len(obj.data.materials)):
            if obj.data.materials[i].name.startswith(material[0]):
                obj.data.materials[i] = material[1]
    obj.location = blender_point(location)
    # three.js 의 x, y, z 축 회전 -> Blender 의 x, z, -y 축 회전
    obj.rotation_euler = (rotation[0], -rotation[2], rotation[1])
    obj.scale = (scale[0], scale[2], scale[1])
    obj.hide_render = False
    bpy.context.scene.collection.objects.link(obj)
    return obj


def glassify(material):
    """가져온 모델의 유리: 빛이 그대로 지나가게 한다. 그러지 않으면 조명을 구울 때 유리 뒤(시계 문자판)가 까맣게 나온다."""
    p = principled(material)
    for name, value in (('Alpha', 0.06), ('Transmission Weight', 0.0)):
        if name not in p.inputs:
            continue
        for link in list(p.inputs[name].links):
            material.node_tree.links.remove(link)
        p.inputs[name].default_value = value
    for attribute, value in (('blend_method', 'BLEND'), ('surface_render_method', 'BLENDED')):
        try:
            setattr(material, attribute, value)
        except (AttributeError, TypeError):
            pass


def prepare_environment():
    """장면을 비출 실내 환경 사진(Poly Haven CC0)을 가로로 돌려 저장한다.
    돌리는 양(ENV.turn)만큼 그림 자체를 밀어 두므로 따로 회전을 줄 필요가 없다.
    이 사진은 조명을 굽는 데 쓰고, 웹에서 쓸 주변 사진은 장면을 다 세운 뒤 render_surroundings 가 따로 찍는다.
    """
    name = ENV['source']
    result = None
    for resolution, target in (('2k', ENV_BLENDER),):
        image = bpy.data.images.load(str(DOWNLOADS / name / f'{name}_{resolution}.hdr'))
        w, h = image.size
        pixels = np.empty(w * h * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        pixels = np.roll(pixels.reshape(h, w, 4), int(round(w * ENV['turn'])), axis=1)
        rolled = bpy.data.images.new(f'env_{resolution}', w, h, alpha=False, float_buffer=True)
        rolled.pixels.foreach_set(pixels.ravel())
        target.parent.mkdir(parents=True, exist_ok=True)
        rolled.filepath_raw = str(target)
        rolled.file_format = 'HDR'
        rolled.save()
        bpy.data.images.remove(image)
        if resolution == '2k':
            result = rolled
        else:
            bpy.data.images.remove(rolled)
    log('environment', name, 'turn', ENV['turn'])
    return result


def work_cell(index):
    """작업물 책 6권이 조명 그림 한 장을 나눠 쓴다: 3열 2행 중 한 칸."""
    columns, rows, pad = 3, 2, 0.008
    return (index % columns / columns + pad, index // columns / rows + pad, 1 / columns - pad * 2, 1 / rows - pad * 2)


def stage_scene(variant, A, books):
    """웹과 같은 자리에 수납장, 책, 소품, 조명을 세운다.
    반환: (다 쓰고 치울 것들, 하나로 합칠 가구·책, 하나로 합칠 소품, 작업물 책들)
    """
    layout = CONFIG['layouts'][variant]
    cabinet = layout['cabinet']
    compact = layout['compact']
    title = variant.capitalize()
    floor_y, wall_z, top_y = ROOM['floorY'], ROOM['wallZ'], cabinet['topY']
    temp, static, props, works = [], [], [], []

    static.append(copy_object(A['Cabinet_Compact' if compact else 'Cabinet_Wide'], 'set_cabinet', (0, floor_y, 0), unique=True))

    # 작업물 책: 웹에서 움직이므로 합치지 않는다. 꽂힌 자리의 조명을 권마다 따로 구워 둔다
    for i, home in enumerate(layout['homes']):
        work = copy_object(A['Book'], f'Work_{title}_{i}', home, (0, REC['shelfAngle'], 0), unique=True)
        work.data.materials[0] = work_material(books['original'], i)
        works.append(work)

    # 꽂아 둔 책: 구간마다 실제 책을 뽑아 채운다(화면 종류마다 다른 책이 꽂힌다)
    rng = random.Random(BOOKS['seed'] + (100 if compact else 0))
    deck = book_deck(books['library'], rng)
    shelved = []
    for index, zone in enumerate(layout['zones']):
        shelved += fill_zone(zone, deck, rng, layout['shelfFrontZ'], f'book_{index}')

    lamp_pos = LAMP['position']
    temp.append(copy_object(A['Lamp'], 'bake_lamp', lamp_pos))
    if not compact:
        right = cabinet['innerWidth'] / 2 - CAB['padding']
        speaker, crate, stack, clock, plant = (DECOR[k] for k in ('speaker', 'crate', 'stack', 'clock', 'plant'))
        static.append(copy_object(A['Speaker'], 'set_speaker', (speaker['x'], top_y, -0.1), unique=True))
        static.append(copy_object(A['Crate'], 'set_crate', (right - crate['width'] / 2 - 0.04, cabinet['tierFloors'][-1],
                                                            CAB['depth'] / 2 - crate['depth'] / 2 - 0.06), unique=True))
        # 윗칸 오른쪽에 눕혀 쌓은 책
        shelved += stack_books(deck, rng, right - stack['margin'], cabinet['tierFloors'][0],
                               CAB['depth'] / 2 - stack['inset'], stack['count'], 'book_stack')
        window_x = -(cabinet['outerWidth'] / 2 + WIN['offsetFromCabinet'])
        static.append(copy_object(A['Window'], 'set_window', (window_x, WIN['centerY'], wall_z), unique=True))
        # 사진으로 만든 소품들: 자체 질감이 있어 따로 한 묶음으로 합친다
        wall_clock = DECOR['wallClock']
        props.append(copy_object(A['Clock'], 'prop_clock', (clock['x'], top_y, clock['z']), unique=True))
        props.append(copy_object(A['Plant'], 'prop_plant',
                                 (cabinet['outerWidth'] / 2 + plant['offset'], floor_y, plant['z']), unique=True))
        top_plant = DECOR['topPlant']
        props.append(copy_object(A['TopPlant'], 'prop_top_plant', (top_plant['x'], top_y, top_plant['z']), unique=True))
        props.append(copy_object(A['WallClock'], 'prop_wall_clock',
                                 (cabinet['outerWidth'] / 2 + wall_clock['offset'], wall_clock['y'],
                                  wall_z + wall_clock['gap']), unique=True))
        # 시곗바늘: 웹에서 지금 시각에 맞춰 돌리므로 굽지 않는다(굽는 동안에는 렌더에서 빠져 있어 그림자도 남지 않는다).
        # 바늘 축이 제자리에 오도록 놓아 두면 그 자리 그대로 내보내진다
        clocks = (('Clock', (clock['x'], top_y, clock['z'])),
                  ('WallClock', (cabinet['outerWidth'] / 2 + wall_clock['offset'], wall_clock['y'], wall_z + wall_clock['gap'])))
        for prefix, at in clocks:
            for key in ('Hour', 'Minute', 'Second'):
                hand = A.get(f'{prefix}_{key}')
                if hand:
                    hand.location = blender_point(at) + Vector(list(hand['axis']))
    static.append(bake_books(shelved, title, BOOKS['atlas'][variant]))

    def light(name, kind, position):
        data = bpy.data.lights.new(name, kind)
        obj = bpy.data.objects.new(name, data)
        obj.visible_camera = False                    # 빛만 내고 확인용 렌더에는 찍히지 않게
        obj.location = blender_point(position)
        bpy.context.scene.collection.objects.link(obj)
        temp.append(obj)
        return obj, data

    def aim(obj, target):
        direction = blender_point(target) - obj.location
        obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    # 방 전체의 빛은 환경 사진(실제 실내)이 맡는다. 여기서는 장면 안의 광원만 더한다.
    # 펜던트 조명: 갓 안의 전구 자리에 둔 점광원. 갓이 위쪽 빛을 가려 아래로 둥글게 퍼진다
    _, lamp_data = light('bake_bulb', 'POINT', (lamp_pos[0], lamp_pos[1] - LAMP['shadeHeight'] / 2 + 0.03, lamp_pos[2]))
    lamp_data.energy = BAKE['lampPower']
    lamp_data.color = hex_linear(C['COLORS']['lampGlow'])
    lamp_data.shadow_soft_size = 0.06

    if not compact:
        # 창으로 들어오는 낮 빛: 벽 뒤에서 창짝을 지나 들어온다.
        # 벽 뒤로 충분히 물려 둔다. 기울어진 빛판의 모서리가 벽 앞으로 나오면 벽에 빛 줄무늬가 구워진다
        window_obj, window_data = light('bake_window_light', 'AREA', (window_x - 0.35, WIN['centerY'] + 0.5, wall_z - 1.6))
        window_data.shape = 'RECTANGLE'
        window_data.size = WIN['width'] * 1.3
        window_data.size_y = WIN['height'] * 1.1
        window_data.energy = BAKE['windowPower']
        window_data.color = hex_linear(C['COLORS']['daylight'])
        aim(window_obj, (window_x + 0.9, WIN['centerY'] - 1.2, wall_z + 1.6))

        # 벽에 떨어지는 햇빛 무늬: 멀리서 거의 나란히 들어오는 네모난 빛다발과, 그 앞을 가리는 창살
        sun = BAKE['sunPatch']
        direction = Vector(sun['direction']).normalized()
        target = Vector((cabinet['outerWidth'] / 2 + sun['offset'], sun['y'], wall_z))
        sun_obj, sun_data = light('bake_sun', 'AREA', tuple(target - direction * sun['distance']))
        sun_data.shape = 'RECTANGLE'
        sun_data.size = sun['width']
        sun_data.size_y = sun['height']
        sun_data.energy = sun['power']
        sun_data.color = hex_linear(C['COLORS']['sunlight'])
        sun_data.spread = sun['spread']
        aim(sun_obj, tuple(target))
        bars = Builder('bake_sun_bars')
        dark = flat_material('Bake_bars', '#000000', 1.0)
        bars.box((sun['bar'], 0.01, sun['height']), (0, -0.2, 0), dark, bevel=0)
        for offset in (-sun['height'] / 6, sun['height'] / 6):
            bars.box((sun['width'], 0.01, sun['bar']), (0, -0.2, offset), dark, bevel=0)
        bars_obj = bars.finish(parent=sun_obj)
        bars_obj.visible_camera = False
        temp.append(bars_obj)

    if PROBE:
        # 빛 방향 확인용 공 두 개(거울, 흰 무광). 웹에서 ?probe 로 같은 자리에 같은 공을 띄워 비교한다
        probe = Builder('bake_probe')
        probe.sphere(0.3, tuple(PROBE_AT), flat_material('Probe_Mirror', '#ffffff', 0.03, 1.0))
        probe.sphere(0.3, (PROBE_AT[0] + 0.75, PROBE_AT[1], PROBE_AT[2]), flat_material('Probe_White', '#cccccc', 1.0))
        temp.append(probe.finish())

    return temp, static, props, works


def render_surroundings(variant, scene):
    """수납장 앞에 서서 사방을 찍은 사진(가로 360도). 웹에서 광택 반사와, 뽑혀 나온 책의 조명에 쓴다.
    환경 사진만 쓰면 반사에 "이 방"이 아니라 사진 속 다른 방만 비쳐서, 마루와 수납장 안쪽이 실제보다 밝고 뿌옇게 뜬다.
    여기서 찍은 사진에는 이 방의 벽, 수납장, 마루가 그대로 들어 있고, 그 너머로 환경 사진이 보인다.
    """
    data = bpy.data.cameras.new('surroundings')
    data.type = 'PANO'
    data.panorama_type = 'EQUIRECTANGULAR'
    camera = bpy.data.objects.new('surroundings', data)
    camera.location = blender_point(ENV['probePosition'])
    # +X를 보고 +Z가 위: 그림 가운데가 +X, 오른쪽이 -Y 가 되어 환경 사진과 같은 규칙이 된다
    camera.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    scene.collection.objects.link(camera)
    previous = (scene.camera, scene.view_settings.view_transform, scene.view_settings.exposure)
    scene.camera = camera
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = 0.0
    scene.render.resolution_x, scene.render.resolution_y = 1024, 512
    scene.cycles.samples = 128
    scene.render.image_settings.file_format = 'HDR'
    scene.render.filepath = str(MODELS / f'env_{variant}.hdr')
    bpy.ops.render.render(write_still=True)
    scene.camera, scene.view_settings.view_transform, scene.view_settings.exposure = previous
    bpy.data.objects.remove(camera, do_unlink=True)
    bpy.data.cameras.remove(data)
    log('surroundings', variant)


def join_set(name, parts):
    """움직이지 않는 것들을 하나로 합치고, 조명을 구울 UV를 새로 펼친다."""
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    joined.name = name
    joined.data.name = name
    unwrapped_lightmap(joined)
    log('joined', name, 'faces', len(joined.data.polygons))
    return joined


def bake_image(label, variant, targets, size, scene):
    """targets 에 떨어지는 빛(직접광 + 반사광, 재질 색은 빼고)을 구워 JPEG 로 저장한다."""
    image = bpy.data.images.new(f'bake_{label}_{variant}', size, size, alpha=False, float_buffer=True)
    image.colorspace_settings.name = 'Non-Color'
    for obj in targets:
        for material in obj.data.materials:
            nodes = material.node_tree.nodes
            node = nodes.get('BakeTarget') or nodes.new('ShaderNodeTexImage')
            node.name = 'BakeTarget'
            node.image = image
            nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    for obj in targets:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = targets[0]
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, uv_layer='Lightmap',
                        use_clear=True, margin=10, use_selected_to_active=False)
    values = np.empty(size * size * 4, dtype=np.float32)
    image.pixels.foreach_get(values)
    bpy.data.images.remove(image)
    rgb = values.reshape(-1, 4)[:, :3]
    lit = rgb[rgb.sum(axis=1) > 0]
    stats = {'max': round(float(rgb.max()), 2), 'p99': round(float(np.percentile(lit, 99)), 2) if len(lit) else 0.0,
             'mean': round(float(lit.mean()), 3) if len(lit) else 0.0}
    encoded = np.ones((size * size, 4), dtype=np.float32)
    encoded[:, :3] = srgb_encode(rgb / LIGHTMAP_RANGE)
    out = bpy.data.images.new(f'lightmap_{label}_{variant}', size, size, alpha=False)
    out.colorspace_settings.name = 'sRGB'
    out.pixels.foreach_set(encoded.ravel())
    out.filepath_raw = str(MODELS / f'lightmap_{label}_{variant}.jpg')
    out.file_format = 'JPEG'
    scene.render.image_settings.quality = 93
    out.save()
    bpy.data.images.remove(out)
    log('baked', label, variant, stats)
    return stats


def bake_variant(variant, A, scene, earlier, books):
    """화면 종류 하나(wide 또는 compact)의 장면을 세우고, 확인용 그림을 렌더한 뒤 조명을 굽는다.
    반환: (내보낼 물체들, 굽기 통계)
    """
    layout = CONFIG['layouts'][variant]
    wall = A['Room_Wall_Solid' if layout['compact'] else 'Room_Wall_Open']
    room = [wall, A['Room_Floor'], A['Room_Wainscot'], A['Room_Trim']]

    # 원점에 놓인 원본들과 앞서 만든 다른 화면용 물체는 숨기고, 방만 남긴다
    for obj in A.values():
        obj.hide_render = obj not in room
    for obj in earlier:
        obj.hide_render = True
    temp, static, props, works = stage_scene(variant, A, books)
    title = variant.capitalize()
    set_obj = join_set('Set_' + title, static)
    props_obj = join_set('Props_' + title, props) if props else None
    for i, book in enumerate(works):
        unwrapped_lightmap(book, work_cell(i))
    bpy.context.view_layer.update()

    # Blender에서 본 모습(확인용). 웹의 카메라와 같은 자리, 같은 화각
    camera_data = bpy.data.cameras.new('preview')
    camera_data.sensor_fit = 'VERTICAL'
    camera_data.angle_y = math.radians(C['CAMERA']['fov'])
    camera = bpy.data.objects.new('preview', camera_data)
    camera.location = blender_point((0, 0, layout['cameraDistance']))
    camera.rotation_euler = (math.pi / 2, 0, 0)
    scene.collection.objects.link(camera)
    temp.append(camera)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = (640, 1100) if layout['compact'] else (1280, 800)
    scene.render.resolution_percentage = 100
    scene.cycles.samples = PREVIEW_SAMPLES
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = str(RENDERS / f'preview_{variant}.png')
    bpy.ops.render.render(write_still=True)
    log('preview', variant)
    render_surroundings(variant, scene)

    results = {}
    if DO_BAKE:
        scene.cycles.samples = SAMPLES
        results['room'] = bake_image('room', variant, room, LIGHTMAP_ROOM, scene)
        results['set'] = bake_image('set', variant, [set_obj], LIGHTMAP_SET, scene)
        if props_obj:
            results['props'] = bake_image('props', variant, [props_obj], LIGHTMAP_PROPS, scene)
        results['works'] = bake_image('works', variant, works, LIGHTMAP_WORKS, scene)

    for obj in temp:
        data = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if data and data.users == 0:
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)
            elif isinstance(data, bpy.types.Camera):
                bpy.data.cameras.remove(data)
    # 작업물 책은 웹에서 직접 자리를 잡아 주므로 원점에 놓아 내보낸다(구운 조명은 UV에 붙어 있어 그대로 남는다)
    for book in works:
        book.location = (0, 0, 0)
        book.rotation_euler = (0, 0, 0)
        finish_work(book, books['materials'][works.index(book) % len(books['materials'])])
    return [set_obj] + ([props_obj] if props_obj else []) + works, results


# ---------------------------------------------------------------- 실행

def glb_report():
    raw = GLB.read_bytes()
    length, _ = struct.unpack_from('<II', raw, 12)
    doc = json.loads(raw[20:20 + length])
    triangles = sum(doc['accessors'][p['indices']]['count'] // 3 for m in doc['meshes'] for p in m['primitives'])
    factors = {m['name']: {k: [round(v, 3) for v in f] if isinstance(f, list) else round(f, 3)
                           for k, f in m.get('pbrMetallicRoughness', {}).items() if k.endswith('Factor')}
               for m in doc['materials']}
    # 책 재질의 그림들이 몇 번째 UV 를 쓰는지(작업물 책은 바탕 그림이 세 번째 UV 를 쓴다)
    channels = {}
    for m in doc['materials']:
        if not m['name'].startswith('Book'):
            continue
        pbr = m.get('pbrMetallicRoughness', {})
        slots = {'color': pbr.get('baseColorTexture'), 'rough': pbr.get('metallicRoughnessTexture'), 'normal': m.get('normalTexture')}
        channels[m['name']] = {k: v.get('texCoord', 0) for k, v in slots.items() if v}
    uv_sets = {m['name']: sorted(k for k in m['primitives'][0]['attributes'] if k.startswith('TEXCOORD'))
               for m in doc['meshes'] if m['name'].startswith(('Work_Wide_0', 'Set_'))}
    extras = {n['name']: n.get('extras') for n in doc['nodes'] if n['name'] in ('Work_Wide_0', 'Work_Compact_0')}
    return {'glb_bytes': len(raw), 'triangles': triangles, 'meshes': len(doc['meshes']),
            'nodes': sorted(n['name'] for n in doc['nodes']), 'factors': factors,
            'book_uv_channels': channels, 'uv_sets': uv_sets, 'extras': extras}


def main():
    for folder in (MODELS, BLEND.parent, REPORT.parent, RENDERS):
        folder.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    M = {
        'cabinet_wood': photo_material('Cabinet_Wood', 'sapele_veneer', coat=0.35),
        'cabinet_back': photo_material('Cabinet_Back', 'sapele_veneer'),
        'shadow_gap': flat_material('Shadow_Gap', '#0c0a09', 0.9),
        'glass': glass_material('Glass'),
        'floor': photo_material('Wood_Floor', 'laminate_floor_02', coat=0.2),
        'wall': photo_material('Wall', 'beige_wall_001'),
        'wainscot': photo_material('Wainscot', 'beige_wall_001'),
        'trim': photo_material('Trim', 'beige_wall_001'),
        'window_trim': photo_material('Window_Trim', 'beige_wall_001'),
        'window_view': flat_material('Window_View', C['COLORS']['windowGlow'], 1.0, emission=C['COLORS']['windowGlow'],
                                     strength=BAKE['windowViewGlow']),
        'lamp_metal': flat_material('Lamp_Metal', '#141312', 0.38, 0.6, double=True),
        'lamp_inner': flat_material('Lamp_Inner', '#ffd9a0', 0.6, emission='#ffd9a0', strength=3.2, double=True),
        'bulb': flat_material('Bulb', '#ffd9a0', 0.4, emission='#ffd9a0', strength=24),
        'speaker_body': flat_material('Speaker_Body', '#26211e', 0.75),
        'speaker_baffle': flat_material('Speaker_Baffle', '#1a1715', 0.9),
        'speaker_cone': flat_material('Speaker_Cone', '#101010', 0.45, 0.1),
        'crate': flat_material('Crate', '#b9a88f', 0.9),
        'brass': flat_material('Brass', '#b08d57', 0.35, 0.9),
        'paper': flat_material('Paper', '#efe6d8', 0.85),
        'slit': flat_material('Slit', '#0a0908', 0.9),
        'steel': flat_material('Steel', C['COLORS']['steel'], 0.46),
        'steel_foot': flat_material('Steel_Foot', '#0d0d0d', 0.7),
    }

    environment = prepare_environment()
    render_window_view()
    build_room(M)
    build_cabinet('Cabinet_Wide', CAB['innerWidth'], M)
    build_cabinet('Cabinet_Compact', CAB['compactInnerWidth'], M)
    build_window(M)
    build_lamp(M)
    build_speaker(M)
    build_crate(M)
    import_mantel_clock('Clock', DECOR['clock']['width'])
    import_plant('Plant', DECOR['plant']['height'])
    import_wall_clock('WallClock', DECOR['wallClock']['size'])
    import_prop('TopPlant', 'potted_plant_01', DECOR['topPlant']['height'], 2, decimate=0.4)
    for material in bpy.data.materials:
        if 'glass' in material.name.lower() and material.name != 'Glass':
            glassify(material)
    A = {o.name: o for o in scene.objects if o.type == 'MESH'}
    log('objects', sorted(A))

    # 방의 조명용 UV: 한 장에 벽·바닥·벽판·몰딩을 띠 모양으로 나눠 담는다
    half, height, depth = ROOM['halfWidth'], ROOM['wallHeight'], ROOM['depth']
    floor_y, wall_z, wh = ROOM['floorY'], ROOM['wallZ'], ROOM['wainscotHeight']
    for wall in ('Room_Wall_Solid', 'Room_Wall_Open'):
        planar_lightmap(A[wall], lambda x, y, z: ((x + half) / (2 * half), (y - floor_y) / height),
                        (0, 0, 1, 0.40), (0, 0, 1), limit=0.5)
    planar_lightmap(A['Room_Floor'], lambda x, y, z: ((x + half) / (2 * half), (z - wall_z) / depth),
                    (0, 0.40, 1, 0.30), (0, 1, 0))
    planar_lightmap(A['Room_Wainscot'], lambda x, y, z: ((x + half) / (2 * half), (y - floor_y) / wh),
                    (0, 0.70, 1, 0.14), (0, 0, 1))
    unwrapped_lightmap(A['Room_Trim'], (0, 0.84, 1, 0.16))

    scene.render.engine = 'CYCLES'
    backend = cycles_device(scene)
    scene.cycles.use_denoising = True
    try:
        scene.view_settings.view_transform = 'ACES 1.3'
    except TypeError:
        scene.view_settings.view_transform = 'Filmic'
    # 웹의 톤 매핑(three.js 의 ACES)은 밝기를 1/0.6배 올려서 넣는다. 확인용 그림도 같은 밝기가 되게 맞춘다
    scene.view_settings.exposure = math.log2(C['EFFECTS']['exposure'] / 0.6)
    # 방 전체를 비추는 빛: 실제 실내를 찍은 환경 사진. 웹에서도 같은 사진을 같은 밝기로 쓴다
    world = bpy.data.worlds.new('Room light')
    world.use_nodes = True
    tree = world.node_tree
    background = next(n for n in tree.nodes if n.type == 'BACKGROUND')
    sky = tree.nodes.new('ShaderNodeTexEnvironment')
    sky.image = environment
    tree.links.new(sky.outputs['Color'], background.inputs['Color'])
    background.inputs['Strength'].default_value = ENV['strength']
    scene.world = world
    log('cycles', backend, 'bake' if DO_BAKE else 'no bake', 'samples', SAMPLES)

    # 실제 책 모델: 꽂아 둘 책들과, 작업물 책의 원형
    library, hero = load_book_library(scene)
    A['Book'] = make_hero(hero, scene)
    hero_materials, hero_original = bake_hero_maps(A['Book'])
    books = {'library': library, 'materials': hero_materials, 'original': hero_original}

    kept, baked = [], {}
    for variant in VARIANTS:
        objects, baked[variant] = bake_variant(variant, A, scene, kept, books)
        kept += objects

    # 굽기에 쓴 임시 노드를 치우고, 묶음에 합쳐졌거나 권마다 따로 만든 것의 원본은 내보내지 않는다
    for material in bpy.data.materials:
        if material.use_nodes and material.node_tree.nodes.get('BakeTarget'):
            material.node_tree.nodes.remove(material.node_tree.nodes['BakeTarget'])
    merged = ['Cabinet_Wide', 'Cabinet_Compact', 'Speaker', 'Crate', 'Window', 'Book', 'Clock', 'Plant', 'WallClock',
              'TopPlant']
    for name in merged:
        bpy.data.objects.remove(A.pop(name), do_unlink=True)
    for obj in list(A.values()) + kept:
        obj.hide_render = False

    if not EXPORT:
        log('DONE (no export)', json.dumps(baked))
        return
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)
    # 접선은 내보내지 않는다. UV가 한 점에 뭉친 작은 면에서는 접선이 법선과 나란해지는데,
    # 그러면 웹에서 요철 계산이 깨진 픽셀이 생기고 빛 번짐 효과를 타고 화면 전체가 검게 된다.
    options = dict(filepath=str(GLB), export_format='GLB', use_active_scene=True,
                   export_extras=True, export_yup=True, export_animations=False,
                   export_cameras=False, export_lights=False, export_materials='EXPORT',
                   export_image_format='WEBP', export_image_quality=90,
                   export_normals=True, export_tangents=False, export_apply=True)
    try:
        bpy.ops.export_scene.gltf(**options, export_vertex_color='NONE')
    except TypeError:
        log('export_vertex_color 옵션이 없어 기본값으로 내보낸다')
        bpy.ops.export_scene.gltf(**options)
    report = glb_report()
    report['baked'] = baked
    REPORT.write_text(json.dumps(report, indent=2), encoding='utf-8')
    log('DONE', json.dumps(report))


if __name__ == '__main__':
    main()
