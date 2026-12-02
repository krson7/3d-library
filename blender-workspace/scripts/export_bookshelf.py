"""Blender CLI: blender -b --python export_bookshelf.py [-- --resume]
Source is read-only. Output uses standard glTF PBR + baked-radiance emissiveTexture.
No runtime lights are needed in baked mode. For relighting/moving books, disable
emissive intensity and supply runtime lighting; the albedo/normal/ORM stay intact.
"""
import bpy
import bmesh
import numpy as np
import math
import json
import struct
import hashlib
import sys
from pathlib import Path
from mathutils import Matrix, Vector

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/'scenes/walnut_atelier.blend'
WEB=ROOT/'scenes/bookshelf-web.blend'
GLB=ROOT/'exports/bookshelf.glb'
TEX=ROOT/'textures/bookshelf-web'
LOG=ROOT/'logs/bookshelf-web'
SIZE=4096
LIGHTING_GAIN=8.0
PARTS={0:{'name':'Bookshelf_Static','book':None,'pivot':(0,0,0)}}
BOOKS=[]
PRESERVED={}


def status(stage,**extra):
    LOG.mkdir(parents=True,exist_ok=True)
    (LOG/'progress.json').write_text(json.dumps({'stage':stage,**extra},indent=2),encoding='utf-8')
    print('WEB_EXPORT:',stage,extra,flush=True)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def device(scene):
    scene.cycles.device='CPU'
    try:
        prefs=bpy.context.preferences.addons['cycles'].preferences
        for backend in ['OPTIX','CUDA','HIP','ONEAPI','METAL']:
            try:
                prefs.compute_device_type=backend;prefs.get_devices()
                if any(d.type==backend for d in prefs.devices):
                    for d in prefs.devices:d.use=d.type==backend
                    scene.cycles.device='GPU';return backend
            except (TypeError,RuntimeError):pass
    except (KeyError,AttributeError):pass
    return 'CPU'


def prepare():
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
    scene=bpy.context.scene
    originals=list(scene.objects)
    roots=[o for o in originals if o.type=='EMPTY' and o.name.startswith('Volume ') and abs(o.rotation_euler.y)<.2]
    # Visible books spread over all four levels, deterministic and independent of object order.
    targets=[(-.67,.2),(.58,.6),(-.78,1.0),(.55,1.4),(-.35,1.4)]
    chosen=[]
    for x,z in targets:
        candidates=[o for o in roots if o not in chosen]
        chosen.append(min(candidates,key=lambda o:(o.location.x-x)**2+5*(o.location.z-z)**2))
    for i,root in enumerate(chosen):
        boards=sorted([o for o in root.children if o.name.startswith('Cloth covered book board')],key=lambda o:o.location.x)
        page=next(o for o in root.children if o.name.startswith('Deckled, layered paper block'))
        BOOKS.append({'name':f'Interactive_Book_{i+1:02d}','source':root.name,
                      'matrix':root.matrix_world.copy(),'left':boards[0].location.x,
                      'right':boards[1].location.x,'front':-boards[0].dimensions.y/2,
                      'page':page,'root':root})
        for j,role in enumerate(['CoverBack','CoverFront','Spine','PagesLeft','PagesRight']):
            pid=1+i*5+j
            pivot=(boards[j].location.x,-boards[j].dimensions.y/2,0) if j<2 else ((0,0,0) if j==2 else (0,-page.dimensions.y/2,0))
            PARTS[pid]={'name':role,'book':i,'pivot':pivot}
    source_meshes=[];low_objects=[]
    deps=bpy.context.evaluated_depsgraph_get()
    skip_details=('Gold foil spine rule','Fine brass shelf inlay','Cover foil line',
                  'Pressed hinge channel','Publisher paper label','Colour block on dust jacket')
    for ob in originals:
        if ob.type not in {'MESH','FONT'}:continue
        if ob.name in {'Studio floor','Neutral plaster backdrop'}:continue
        # The original objects keep their local Generated coordinates during projection.
        if ob.type=='FONT':
            mesh=bpy.data.meshes.new_from_object(ob.evaluated_get(deps),depsgraph=deps)
            high=bpy.data.objects.new('HIGH_'+ob.name,mesh);scene.collection.objects.link(high)
            high.matrix_world=ob.matrix_world;source_meshes.append(high);ob.hide_render=True
            continue
        source_meshes.append(ob)
        if ob.name.startswith(skip_details):continue
        parent=ob.parent
        book_index=next((i for i,b in enumerate(BOOKS) if parent==b['root']),None)
        pid=0
        if book_index is not None:
            offset=1+book_index*5
            if ob.name.startswith('Cloth covered book board'):
                pid=offset+(0 if ob.location.x<0 else 1)
            elif ob.name.startswith('Deckled, layered paper block'):pid=offset+3
            elif ob.name.startswith('Silk bookmark'):pid=offset+4
            else:pid=offset+2
        low=ob.copy();low.data=ob.data.copy();scene.collection.objects.link(low)
        low.name='LOW_'+ob.name;low.parent=None;low.matrix_world=ob.matrix_world
        for mod in low.modifiers:
            if mod.type=='BEVEL':mod.segments=1
        deps.update()
        mesh=bpy.data.meshes.new_from_object(low.evaluated_get(deps),depsgraph=deps)
        low.modifiers.clear();low.data=mesh
        if book_index is not None and ob.name.startswith('Deckled, layered paper block'):
            halves=[]
            for side in [-1,1]:
                copy=low.copy();copy.data=low.data.copy();scene.collection.objects.link(copy)
                bm=bmesh.new();bm.from_mesh(copy.data)
                result=bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
                    plane_co=(0,0,0),plane_no=(1,0,0),clear_outer=side<0,clear_inner=side>0,dist=.000001)
                edges=[g for g in result['geom_cut'] if isinstance(g,bmesh.types.BMEdge) and g.is_boundary]
                if edges:
                    bmesh.ops.holes_fill(bm,edges=edges,sides=0)
                bm.to_mesh(copy.data);bm.free();copy.data.update()
                attr=copy.data.attributes.new('part_id','INT','FACE')
                for v in attr.data:v.value=1+book_index*5+(3 if side<0 else 4)
                halves.append(copy)
            bpy.data.objects.remove(low,do_unlink=True);low_objects.extend(halves)
        else:
            attr=mesh.attributes.new('part_id','INT','FACE')
            for v in attr.data:v.value=pid
            low_objects.append(low)
    bpy.ops.object.select_all(action='DESELECT')
    for o in low_objects:o.select_set(True)
    bpy.context.view_layer.objects.active=low_objects[0]
    bpy.ops.object.join()
    target=bpy.context.object;target.name='BAKE_TARGET'
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    target.data.materials.clear()
    bake_material=bpy.data.materials.new('Atlas bake target');bake_material.use_nodes=True
    target.data.materials.append(bake_material)
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66),margin_method='FRACTION',
                             island_margin=.001,area_weight=.6,correct_aspect=True,scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    target.data.uv_layers.active.name='AtlasUV'
    scene.render.engine='CYCLES';scene.cycles.samples=24
    scene.cycles.max_bounces=8;scene.cycles.diffuse_bounces=4
    scene.render.bake.use_selected_to_active=True
    scene.render.bake.cage_extrusion=.003
    scene.render.bake.max_ray_distance=.008
    scene.render.bake.margin=3;scene.render.bake.use_clear=True
    try:scene.render.bake.view_from='ACTIVE_CAMERA'
    except TypeError:pass
    # One projection source avoids the severe per-source-object overhead of baking
    # 1,500 separate objects. Preserve Generated coordinates in a vertex attribute.
    status('merging_projection_source')
    bpy.ops.object.select_all(action='DESELECT')
    for o in source_meshes:o.select_set(True)
    bpy.context.view_layer.objects.active=source_meshes[0]
    bpy.ops.object.convert(target='MESH')
    source_meshes=list(bpy.context.selected_objects)
    materials={m for o in source_meshes for m in o.data.materials if m and m.use_nodes}
    for o in source_meshes:
        points=np.empty(len(o.data.vertices)*3,dtype=np.float32)
        o.data.vertices.foreach_get('co',points);points=points.reshape(-1,3)
        minimum=points.min(axis=0);span=np.maximum(points.max(axis=0)-minimum,.000001)
        coords=(points-minimum)/span
        attr=o.data.attributes.new('source_generated','FLOAT_VECTOR','POINT')
        attr.data.foreach_set('vector',coords.ravel())
    for m in materials:
        tree=m.node_tree;attribute=tree.nodes.new('ShaderNodeAttribute');attribute.attribute_name='source_generated'
        for n in list(tree.nodes):
            if n.type=='TEX_COORD':
                for edge in list(n.outputs['Generated'].links):tree.links.new(attribute.outputs['Vector'],edge.to_socket)
            elif n.type.startswith('TEX_') and 'Vector' in n.inputs and not n.inputs['Vector'].is_linked:
                tree.links.new(attribute.outputs['Vector'],n.inputs['Vector'])
    bpy.ops.object.join()
    projection=bpy.context.object;projection.name='Projection_High_PreserveGenerated'
    return scene,target,[projection],originals


def bake(scene,target,high):
    TEX.mkdir(parents=True,exist_ok=True)
    images={}
    backend=device(scene)
    mats={m for o in high for m in o.data.materials if m and m.use_nodes}
    outputs={m:next(n for n in m.node_tree.nodes if n.type=='OUTPUT_MATERIAL' and n.is_active_output) for m in mats}
    surfaces={m:outputs[m].inputs['Surface'].links[0].from_socket for m in mats}
    bsdfs={m:next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None) for m in mats}
    target_mat=target.data.materials[0]
    image_node=target_mat.node_tree.nodes.new('ShaderNodeTexImage');target_mat.node_tree.nodes.active=image_node
    bpy.ops.object.select_all(action='DESELECT')
    for ob in high:ob.select_set(True)
    target.select_set(True);bpy.context.view_layer.objects.active=target
    resume='--resume' in sys.argv
    for channel,bake_type in [('normal','NORMAL'),('lighting','COMBINED'),('albedo','EMIT'),('orm','EMIT')]:
        path=TEX/(channel+'.png')
        if resume and path.exists():
            image=bpy.data.images.load(str(path),check_existing=False)
            image.colorspace_settings.name='sRGB' if channel in {'albedo','lighting'} else 'Non-Color'
            images[channel]=image;continue
        image=bpy.data.images.new('Bookshelf_'+channel,width=SIZE,height=SIZE,alpha=False,float_buffer=channel=='lighting')
        image.colorspace_settings.name='sRGB' if channel in {'albedo','lighting'} else 'Non-Color'
        image_node.image=image
        for m in mats:
            tree=m.node_tree;out=outputs[m]
            for edge in list(out.inputs['Surface'].links):tree.links.remove(edge)
            if channel in {'normal','lighting'}:
                tree.links.new(surfaces[m],out.inputs['Surface']);continue
            emit=tree.nodes.new('ShaderNodeEmission');emit.label='Temporary bake override'
            p=bsdfs[m]
            if channel=='albedo':
                if p:
                    src=p.inputs['Base Color']
                    if src.is_linked:tree.links.new(src.links[0].from_socket,emit.inputs['Color'])
                    else:emit.inputs['Color'].default_value=src.default_value
            else:
                comb=tree.nodes.new('ShaderNodeCombineColor');comb.mode='RGB';comb.inputs[0].default_value=1
                for index,socket in [(1,'Roughness'),(2,'Metallic')]:
                    if p:
                        src=p.inputs[socket]
                        if src.is_linked:tree.links.new(src.links[0].from_socket,comb.inputs[index])
                        else:comb.inputs[index].default_value=src.default_value
                tree.links.new(comb.outputs[0],emit.inputs['Color'])
            tree.links.new(emit.outputs[0],out.inputs['Surface'])
        if channel=='lighting':
            b=scene.render.bake
            b.use_pass_direct=True;b.use_pass_indirect=True;b.use_pass_color=True
            b.use_pass_diffuse=True;b.use_pass_glossy=True;b.use_pass_emit=True;b.use_pass_transmission=False
        status('baking_'+channel,backend=backend,size=SIZE)
        try:bpy.ops.object.bake(type=bake_type)
        except RuntimeError:
            if scene.cycles.device=='CPU':raise
            scene.cycles.device='CPU';backend='CPU fallback';bpy.ops.object.bake(type=bake_type)
        if channel=='lighting':
            values=np.empty(SIZE*SIZE*4,dtype=np.float32);image.pixels.foreach_get(values)
            values=values.reshape(-1,4);values[:,:3]*=.25
            image.pixels.foreach_set(values.ravel());image.update()
        image.filepath_raw=str(path);image.file_format='PNG';image.save()
        images[channel]=image
    for m in mats:
        tree=m.node_tree
        for edge in list(outputs[m].inputs['Surface'].links):tree.links.remove(edge)
        tree.links.new(surfaces[m],outputs[m].inputs['Surface'])
    return images


def pbr(images,name):
    m=bpy.data.materials.new(name);m.use_nodes=True
    p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    tree=m.node_tree
    textures={}
    for channel,image in images.items():
        n=tree.nodes.new('ShaderNodeTexImage');n.image=image;n.label=channel;textures[channel]=n
    tree.links.new(textures['albedo'].outputs['Color'],p.inputs['Base Color'])
    normal=tree.nodes.new('ShaderNodeNormalMap');normal.uv_map='AtlasUV'
    tree.links.new(textures['normal'].outputs['Color'],normal.inputs['Color']);tree.links.new(normal.outputs['Normal'],p.inputs['Normal'])
    sep=tree.nodes.new('ShaderNodeSeparateColor');sep.mode='RGB'
    tree.links.new(textures['orm'].outputs['Color'],sep.inputs[0])
    tree.links.new(sep.outputs[1],p.inputs['Roughness']);tree.links.new(sep.outputs[2],p.inputs['Metallic'])
    tree.links.new(textures['lighting'].outputs['Color'],p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value=LIGHTING_GAIN
    m['bakedLighting']=f'Standard emissiveTexture, strength {LIGHTING_GAIN}, AtlasUV; no additional diffuse lights in baked mode.'
    m['relight']='Set emissiveIntensity=0 and provide runtime lighting; full PBR textures remain available.'
    return m


def extract(mesh,pid,name,transform,material,collection):
    faces=[p for p in mesh.polygons if mesh.attributes['part_id'].data[p.index].value==pid]
    vertices=[];polygons=[];lookup={};uvs=[];normals=[]
    inv=transform.inverted();normal_matrix=transform.to_3x3().transposed()
    for face in faces:
        poly=[]
        for loop_index in face.loop_indices:
            old=mesh.loops[loop_index].vertex_index
            if old not in lookup:
                lookup[old]=len(vertices);vertices.append(inv@mesh.vertices[old].co)
            poly.append(lookup[old]);uvs.append(tuple(mesh.uv_layers.active.data[loop_index].uv))
            normals.append((normal_matrix@mesh.corner_normals[loop_index].vector).normalized())
        polygons.append(poly)
    data=bpy.data.meshes.new(name);data.from_pydata(vertices,[],polygons);data.update()
    uv=data.uv_layers.new(name='AtlasUV')
    for entry,coord in zip(uv.data,uvs):entry.uv=coord
    for face in data.polygons:face.use_smooth=True
    data.normals_split_custom_set(normals)
    data.materials.append(material)
    ob=bpy.data.objects.new(name,data);collection.objects.link(ob)
    return ob


def assemble(scene,target,images):
    web=bpy.data.scenes.new('Bookshelf Web | baked PBR')
    static_mat=pbr(images,'Bookshelf_Static_PBR_Baked')
    book_mat=pbr(images,'Books_Interactive_PBR_Baked')
    container=bpy.data.objects.new('Bookshelf',None);web.collection.objects.link(container)
    container['lightingMode']='baked radiance in standard emissiveTexture; add no ambient/diffuse lights'
    container['relighting']='Disable emissiveIntensity before runtime lighting. Moving books do not rebake shadows.'
    roots=[]
    for i,book in enumerate(BOOKS):
        root=bpy.data.objects.new(book['name'],None);web.collection.objects.link(root)
        root.parent=container;root.matrix_world=book['matrix']
        root['interactive']=True;root['title']=book['source'].split('|')[-1].strip()
        root['pull_axis_local']=[0,0,1];root['pull_distance_m']=.42
        root['hinge_axis_local']=[0,1,0];root['metadata_coordinate_system']='glTF Y-up'
        root['open_degrees']={'CoverBack':100,'CoverFront':-100,'PagesLeft':78,'PagesRight':-78}
        roots.append(root)
    for pid,part in PARTS.items():
        if pid==0:
            obj=extract(target.data,pid,'Bookshelf_Static',Matrix.Identity(4),static_mat,web.collection)
            obj.parent=container
        else:
            i=part['book'];root=roots[i];pivot=Vector(part['pivot'])
            if part['name']=='Spine':
                obj=extract(target.data,pid,f'{root.name}_Spine',BOOKS[i]['matrix'],book_mat,web.collection)
                obj.parent=root
            else:
                hinge=bpy.data.objects.new(f'{root.name}_{part["name"]}_Pivot',None);web.collection.objects.link(hinge)
                hinge.parent=root;hinge.location=pivot
                hinge['axis']='local Z (glTF local Y after Y-up conversion)'
                matrix=BOOKS[i]['matrix']@Matrix.Translation(pivot)
                obj=extract(target.data,pid,f'{root.name}_{part["name"]}',matrix,book_mat,web.collection)
                obj.parent=hinge
    web.render.engine='CYCLES';web.view_settings.view_transform='AgX'
    web.cycles.device='CPU';web['source_sha256']=PRESERVED['blend']
    web['lighting_storage']='glTF emissiveTexture + KHR_materials_emissive_strength; PBR albedo/normal/ORM retained'
    return web


def glb_stats():
    raw=GLB.read_bytes();length,tag=struct.unpack_from('<II',raw,12)
    doc=json.loads(raw[20:20+length])
    triangles=sum(doc['accessors'][p['indices']]['count']//3 for m in doc['meshes'] for p in m['primitives'])
    images=[{'name':i.get('name'),'mime':i.get('mimeType'),'bytes':doc['bufferViews'][i['bufferView']]['byteLength']} for i in doc['images']]
    roots=[n for n in doc['nodes'] if n.get('extras',{}).get('interactive')]
    assert len(roots)==5
    assert all('emissiveTexture' in m and 'normalTexture' in m and 'baseColorTexture' in m['pbrMetallicRoughness'] and 'metallicRoughnessTexture' in m['pbrMetallicRoughness'] for m in doc['materials'] if m.get('name')!='Interior_Paper')
    return {'glb_bytes':len(raw),'triangles':triangles,'mesh_count':len(doc['meshes']),
            'draw_primitives':sum(len(m['primitives']) for m in doc['meshes']),
            'material_count':len(doc['materials']),'texture_bytes':sum(i['bytes'] for i in images),
            'images':images,'interactive_books':[n['name'] for n in roots],
            'lighting':'standard emissiveTexture, automatically consumed by Three.js GLTFLoader',
            'source_preserved':True}


def repair_page_interiors(web,images):
    paper=bpy.data.materials.get('Interior_Paper') or bpy.data.materials.new('Interior_Paper')
    paper.use_nodes=True
    shader=next(n for n in paper.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value=(.76,.71,.60,1)
    shader.inputs['Roughness'].default_value=.82
    shader.inputs['Emission Color'].default_value=(.76,.71,.60,1)
    shader.inputs['Emission Strength'].default_value=1
    repaired=0
    for ob in web.objects:
        if ob.type!='MESH' or not any(s in ob.name for s in ['PagesLeft','PagesRight']):continue
        if paper not in list(ob.data.materials):ob.data.materials.append(paper)
        slot=list(ob.data.materials).index(paper)
        for face in ob.data.polygons:
            if abs(face.center.x)<.00002 and abs(face.normal.x)>.95:
                face.material_index=slot;repaired+=1
    return repaired


def verify_roundtrip(web):
    bpy.context.window.scene=bpy.data.scenes.new('GLB roundtrip verification')
    bpy.ops.import_scene.gltf(filepath=str(GLB))
    imported=bpy.context.scene
    meshes=[o for o in imported.objects if o.type=='MESH']
    assert len(meshes)==26,(len(meshes),'unexpected mesh count')
    assert len([o for o in imported.objects if o.get('interactive')])==5
    assert len([o for o in imported.objects if o.get('axis')])==20
    assert all(o.data.uv_layers and o.data.materials for o in meshes)
    # A roundtrip image uses the baked radiance alone: no studio lights/world contribution.
    original_camera=next((o for o in bpy.data.objects if o.type=='CAMERA' and o.name.startswith('Hero camera')),None)
    if original_camera is None:
        with bpy.data.libraries.load(str(SOURCE),link=False) as (available,loaded):
            loaded.objects=[name for name in available.objects if name=='Hero camera']
        original_camera=loaded.objects[0]
    cam=original_camera.copy();cam.data=original_camera.data.copy();imported.collection.objects.link(cam)
    imported.camera=cam;imported.render.engine='CYCLES';device(imported)
    imported.cycles.samples=24;imported.cycles.use_denoising=True
    imported.cycles.max_bounces=0;imported.cycles.diffuse_bounces=0;imported.cycles.glossy_bounces=0
    world=bpy.data.worlds.new('Unlit verification world');world.use_nodes=True
    next(n for n in world.node_tree.nodes if n.type=='BACKGROUND').inputs['Strength'].default_value=0
    imported.world=world
    imported.render.film_transparent=True;imported.view_settings.view_transform='AgX'
    try:imported.view_settings.look='AgX - Medium High Contrast'
    except TypeError:pass
    imported.render.resolution_x=1280;imported.render.resolution_y=720;imported.render.resolution_percentage=100
    imported.render.filepath=str(LOG/'roundtrip.png');bpy.ops.render.render(write_still=True)
    bpy.context.window.scene=web
    return {'imported_meshes':len(meshes),'interactive_roots':5,'hinge_pivots':20,
            'all_meshes_have_uvs_and_materials':True,'image':str(LOG/'roundtrip.png')}


def main():
    TEX.mkdir(parents=True,exist_ok=True);LOG.mkdir(parents=True,exist_ok=True)
    if '--finalize' in sys.argv or '--verify-only' in sys.argv:
        PRESERVED.update(json.loads((LOG/'source-hashes.json').read_text(encoding='utf-8')))
        bpy.ops.wm.open_mainfile(filepath=str(WEB));web=bpy.context.scene
        mat=next(o.data.materials[0] for o in web.objects if o.type=='MESH')
        images={n.label:n.image for n in mat.node_tree.nodes if n.type=='TEX_IMAGE'}
        if '--verify-only' in sys.argv:
            report=glb_stats();report['roundtrip']=verify_roundtrip(web)
            assert sha(SOURCE)==PRESERVED['blend']
            assert sha(ROOT/'renders/walnut_atelier/walnut_final.png')==PRESERVED['render']
            (LOG/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
            status('complete',**report)
            return
    else:
        PRESERVED.update(blend=sha(SOURCE),render=sha(ROOT/'renders/walnut_atelier/walnut_final.png'))
        (LOG/'source-hashes.json').write_text(json.dumps(PRESERVED,indent=2),encoding='utf-8')
        status('preparing_geometry')
        scene,target,high,originals=prepare()
        images=bake(scene,target,high)
        status('assembling_web_asset')
        web=assemble(scene,target,images)
    patched=repair_page_interiors(web,images)
    for mat in {m for ob in web.objects if ob.type=='MESH' for m in ob.data.materials}:
        if mat.name!='Interior_Paper':
            shader=next(n for n in mat.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
            shader.inputs['Emission Strength'].default_value=LIGHTING_GAIN
            mat['bakedLighting']=f'Standard emissiveTexture, strength {LIGHTING_GAIN}, AtlasUV; no extra diffuse lights.'
    for ob in web.objects:
        if ob.type=='MESH' and not any(m.type=='TRIANGULATE' for m in ob.modifiers):
            mod=ob.modifiers.new('Web triangulation / preserve UV tangents','TRIANGULATE')
            if hasattr(mod,'keep_custom_normals'):mod.keep_custom_normals=True
    bpy.context.window.scene=web
    bpy.data.libraries.write(str(WEB),{web},fake_user=True,compress=True)
    status('exporting_glb')
    bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',use_active_scene=True,
        export_extras=True,export_yup=True,export_animations=False,export_cameras=False,
        export_lights=False,export_materials='EXPORT',export_image_format='WEBP',
        export_image_quality=92,export_normals=True,export_tangents=True,export_apply=True)
    report=glb_stats();status('roundtrip_verification',**report)
    report['paper_interiors_patched']=patched
    report['roundtrip']=verify_roundtrip(web)
    assert sha(SOURCE)==PRESERVED['blend']
    assert sha(ROOT/'renders/walnut_atelier/walnut_final.png')==PRESERVED['render']
    # Only the web scene is included in the deliverable, not the projection/high source scene.
    bpy.data.libraries.write(str(WEB),{web},fake_user=True,compress=True)
    (LOG/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    status('complete',**report)


if __name__=='__main__':
    try:main()
    except Exception as error:
        status('failed',error=repr(error));raise
