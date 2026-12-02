"""One furniture asset. Reproduce: blender -b --python this_file.py
Optional: -- --preview. No downloads, paid assets, or GPU-specific requirement.
"""
import bpy
import math
import random
import json
import sys
from pathlib import Path
from mathutils import Vector, Quaternion

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'renders/walnut_atelier'
BLEND = ROOT / 'scenes/walnut_atelier.blend'
OUT.mkdir(parents=True, exist_ok=True)
R = random.Random(7319)
SCENE = None
FONT = {}


def material(name, color, roughness=.5, metal=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = roughness
    p.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*color, 1)
    return m, p


def node(m, kind, **values):
    n = m.node_tree.nodes.new(kind)
    for key, val in values.items():
        n.inputs[key.replace('_',' ')].default_value = val
    return n


def link(m, a, out, b, inp):
    m.node_tree.links.new(a.outputs[out], b.inputs[inp])


def ramp(m, source, stops):
    n = node(m, 'ShaderNodeValToRGB')
    cr = n.color_ramp
    for i, (position, rgb) in enumerate(stops):
        e = cr.elements[i] if i < 2 else cr.elements.new(position)
        e.position, e.color = position, (*rgb, 1)
    link(m, source, 'Fac', n, 'Fac')
    return n


def walnut(axis, variant):
    m, p = material('Oiled American walnut | '+axis+str(variant), (.12,.052,.022), .32)
    tex = node(m, 'ShaderNodeTexCoord')
    scale = node(m, 'ShaderNodeVectorMath'); scale.operation = 'MULTIPLY'
    scale.inputs[1].default_value = (1.5, 22, 15) if axis == 'X' else (18, 20, 1.4)
    link(m, tex, 'Generated', scale, 0)
    warp = node(m, 'ShaderNodeTexNoise', Scale=2.6, Detail=3.8, Roughness=.7)
    link(m, tex, 'Generated', warp, 'Vector')
    warp_scale = node(m, 'ShaderNodeVectorMath'); warp_scale.operation='SCALE'
    warp_scale.inputs['Scale'].default_value=.9
    link(m, warp, 'Color', warp_scale, 0)
    add = node(m, 'ShaderNodeVectorMath'); add.operation='ADD'
    link(m, scale, 'Vector', add, 0); link(m, warp_scale, 'Vector', add, 1)
    grain = node(m, 'ShaderNodeTexNoise', Scale=3.2, Detail=4.5, Roughness=.68, Distortion=.28)
    link(m, add, 'Vector', grain, 'Vector')
    tone = 1 + (variant-1)*.075
    colors = [(0.18,(.018,.008,.004)),(.36,(.041,.017,.008)),(.54,(.093,.041,.019)),(.70,(.155,.081,.040)),(.87,(.055,.023,.010))]
    colors = [(pos, tuple(c*tone for c in rgb)) for pos,rgb in colors]
    color = ramp(m, grain, colors)
    link(m, color, 'Color', p, 'Base Color')
    pores = node(m, 'ShaderNodeTexNoise', Scale=48, Detail=2.3, Roughness=.8)
    link(m, scale, 'Vector', pores, 'Vector')
    fine = node(m, 'ShaderNodeBump', Strength=.20, Distance=.00038)
    link(m, pores, 'Fac', fine, 'Height')
    bump = node(m, 'ShaderNodeBump', Strength=.17, Distance=.00065)
    link(m, grain, 'Fac', bump, 'Height'); link(m, fine, 'Normal', bump, 'Normal')
    link(m, bump, 'Normal', p, 'Normal')
    rough = node(m, 'ShaderNodeMapRange', From_Min=0, From_Max=1, To_Min=.26, To_Max=.44)
    link(m, pores, 'Fac', rough, 'Value'); link(m, rough, 'Result', p, 'Roughness')
    p.inputs['Coat Weight'].default_value=.16
    p.inputs['Coat Roughness'].default_value=.29
    return m


def textile(name, rgb, leather=False):
    m,p=material(name,rgb,.46 if leather else .73)
    tex=node(m,'ShaderNodeTexNoise',Scale=210 if leather else 330,Detail=2,Roughness=.8)
    bump=node(m,'ShaderNodeBump',Strength=.18,Distance=.00013)
    link(m,tex,'Fac',bump,'Height');link(m,bump,'Normal',p,'Normal')
    remap=node(m,'ShaderNodeMapRange',To_Min=.35 if leather else .60,To_Max=.57 if leather else .84)
    link(m,tex,'Fac',remap,'Value');link(m,remap,'Result',p,'Roughness')
    return m


def mesh_obj(name, vertices, faces, mat, parent=None, bevel=0):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(vertices,[],faces);mesh.update()
    ob=bpy.data.objects.new(name,mesh);SCENE.collection.objects.link(ob)
    if mat: mesh.materials.append(mat)
    if parent: ob.parent=parent
    if bevel:
        b=ob.modifiers.new('Machined edge radii','BEVEL');b.width=bevel;b.segments=3
        b.harden_normals=True
        for f in mesh.polygons:f.use_smooth=True
        w=ob.modifiers.new('Area weighted corner normals','WEIGHTED_NORMAL');w.keep_sharp=True
    return ob


def box(name, pos, dims, mat, bevel=.001, parent=None):
    x,y,z=[d/2 for d in dims]
    verts=[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    faces=[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    ob=mesh_obj(name,verts,faces,mat,parent,min(bevel,min(dims)*.35));ob.location=pos
    return ob


def text(name, body, pos, size, mat, parent=None, vertical=False, serif=True, side=False):
    curve=bpy.data.curves.new(name,'FONT');curve.body=body;curve.size=size
    curve.align_x='CENTER';curve.align_y='CENTER';curve.space_character=1.12
    curve.extrude=.000045;curve.bevel_depth=.000015;curve.bevel_resolution=1
    curve.font=FONT['serif' if serif else 'sans']
    ob=bpy.data.objects.new(name,curve);SCENE.collection.objects.link(ob)
    if parent:ob.parent=parent
    ob.location=pos;ob.rotation_euler=(math.pi/2,0,math.pi/2 if side else 0)
    if vertical:
        ob.rotation_mode='QUATERNION'
        ob.rotation_quaternion=ob.rotation_euler.to_quaternion() @ Quaternion((0,0,1),math.pi/2)
    curve.materials.append(mat)
    return ob


def area(name, pos, target, power, color, size, size_y=None):
    data=bpy.data.lights.new(name,'AREA');data.energy=power;data.color=color
    data.shape='RECTANGLE' if size_y else 'DISK';data.size=size
    if size_y:data.size_y=size_y
    ob=bpy.data.objects.new(name,data);SCENE.collection.objects.link(ob);ob.location=pos
    ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
    return ob


TITLES=[('THE QUIET FORM','E. LIND'),('ARCHITECTURE','A. STONE'),('WALDEN','H. D. THOREAU'),('BOTANICA','M. GREEN'),('OBJECT & SPACE','L. MORA'),('NORTHERN LIGHT','S. HOLM'),('MATERIAL CULTURE','A. REED'),('THE MODERN HOME','P. ELLIS'),('ATLAS OF WOOD','J. ASH'),('COLOUR STUDIES','R. BELL'),('JAPAN / FORM','K. MORI'),('POETICS OF SPACE','G. BACHELARD'),('STILL LIFE','I. WEST'),('COLLECTED WORKS','T. GRAY'),('LANDSCAPES','O. FIELD'),('BAUHAUS','W. GROPIUS'),('ESSAYS','V. WOOLF'),('MONOGRAPH','D. HALL')]


def book(index, x, shelf_z, mats, paper, foil, inks, horizontal=False, y=0):
    title,author=TITLES[index%len(TITLES)]
    w=R.uniform(.033,.063);h=R.uniform(.256,.353);d=R.uniform(.213,.285)
    if index%11==0:w=.075;h=.359
    style=index%6;cover=mats[index%len(mats)];ink=foil if style in [0,1,4] else inks[index%2]
    root=bpy.data.objects.new(f'Volume {index+1:02d} | {title}',None);SCENE.collection.objects.link(root)
    root.location=(x,y,shelf_z+.005)
    box('Deckled, layered paper block',(0,.005,h/2),(w-.007,d-.018,h-.012),paper,.0008,root)
    for sign in [-1,1]:
        box('Cloth covered book board',(sign*(w/2-.0014),0,h/2),(.0028,d+.006,h+.004),cover,.0008,root)
        box('Pressed hinge channel',(sign*(w/2-.0037),-d/2+.011,h/2),(.0011,.002,h-.009),cover,.0003,root)
    # Convex sewn spine, with real thickness instead of a flat coloured rectangle.
    n=12;verts=[]
    for z in [0,h]:
        verts.extend([(w*(i/n-.5),-d/2-.002-.0035*math.sin(math.pi*i/n),z) for i in range(n+1)])
    faces=[(i,i+1,n+2+i,n+1+i) for i in range(n)]
    spine=mesh_obj('Rounded bound spine',verts,faces,cover,root,.00065)
    for z in [.009,h-.009]:
        box('Woven headband',(0,-d/2+.003,z),(w-.009,.0032,.0026),paper,.0008,root)
    front=-d/2-.0065
    if style in [0,1,4]:
        for z in [.030,.037,h-.028,h-.034]:
            box('Gold foil spine rule',(0,front,z),(w*.73,.00035,.00065),foil,.0001,root)
    elif style==2:
        box('Publisher paper label',(0,front-.0002,h*.63),(w*.85,.00055,h*.46),inks[1],.0005,root)
        ink=inks[0]
    elif style==3:
        box('Colour block on dust jacket',(0,front-.0002,h*.28),(w*.97,.0005,h*.22),mats[(index+3)%len(mats)],.0005,root)
    labelsize=min(.0135,(h*.66)/(len(title)*.56))
    text('Foil embossed title',title,(0,front-.0011,h*.57),labelsize,ink,root,True,style%2==0)
    text('Author imprint',author,(0,front-.00115,.064),min(.0048,w/(len(author)*.6)),ink,root,False,False)
    text('Publisher mark',('N' if index%2 else 'A'),(0,front-.0012,.019),.0075,ink,root)
    # A restrained cover composition is visible on the outer books at oblique angles.
    text('Cover typography',title.replace(' ','\n',1),(w/2+.0005,-.006,h*.64),.012,ink,root,False,True,True)
    for zz in [.21,.76]:
        box('Cover foil line',(w/2+.0006,-.005,h*zz),(.0003,d*.64,.0007),ink,.0001,root)
    if index%7==0:
        ribbon=box('Silk bookmark',(w*.19,.032,-.008),(.005,.06,.0006),mats[3],.0001,root)
        ribbon.rotation_euler.z=.18
    if horizontal:
        root.rotation_euler.y=math.pi/2
        root.location.z=shelf_z+w/2+.005
        return h,w
    angle=R.choice([0,0,0,-.055,.045,-.035,.025])
    root.rotation_euler.y=angle
    root.location.z+=abs(math.sin(angle))*w/2
    return w+abs(math.sin(angle))*h+.006,h


def build():
    global SCENE,R
    R=random.Random(7319)
    for previous in list(bpy.data.scenes):
        if previous.name.startswith('WALNUT ATELIER') and not previous.objects:
            bpy.data.scenes.remove(previous)
    SCENE=bpy.data.scenes.new('WALNUT ATELIER | Product photograph')
    bpy.context.window.scene=SCENE
    SCENE.unit_settings.system='METRIC'
    SCENE.render.engine='CYCLES';SCENE.view_settings.view_transform='AgX'
    try:SCENE.view_settings.look='AgX - Medium High Contrast'
    except TypeError:pass
    for kind,paths in {'serif':['C:/Windows/Fonts/georgia.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'],
                       'sans':['C:/Windows/Fonts/bahnschrift.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']}.items():
        path=next((p for p in paths if Path(p).is_file()),None)
        FONT[kind]=bpy.data.fonts.load(path) if path else bpy.data.fonts.get('Bfont')
        if path:FONT[kind].pack()
    woods={axis:[walnut(axis,i) for i in range(3)] for axis in ['X','Z']}
    brass,_=material('Brushed champagne brass',(.48,.31,.115),.29,.78)
    dark,_=material('Recessed shadow gap',(.018,.012,.009),.5)
    foil,_=material('Stamped pale gold foil',(.62,.46,.23),.30,.75)
    inks=[material('Charcoal print',(.018,.024,.025),.67)[0],material('Warm ivory print',(.76,.70,.57),.65)[0]]
    palette=[(.035,.065,.071),(.17,.038,.029),(.13,.16,.078),(.50,.39,.25),(.065,.078,.12),(.35,.24,.14),(.32,.30,.25),(.085,.055,.035),(.55,.50,.39),(.13,.19,.19),(.24,.10,.065),(.26,.28,.23)]
    covers=[textile('Book cloth / '+str(i),rgb,i%4==1) for i,rgb in enumerate(palette)]
    paper,p=material('Uncoated ivory paper / individual page edges',(.72,.665,.54),.82)
    tc=node(paper,'ShaderNodeTexCoord');sep=node(paper,'ShaderNodeSeparateXYZ');link(paper,tc,'Generated',sep,'Vector')
    wave=node(paper,'ShaderNodeTexWave',Scale=260,Distortion=1.7,Detail=2);wave.bands_direction='Z'
    link(paper,tc,'Generated',wave,'Vector')
    col=ramp(paper,wave,[(.0,(.59,.54,.43)),(.19,(.82,.76,.64)),(.84,(.78,.72,.60)),(.98,(.61,.56,.45))])
    link(paper,col,'Color',p,'Base Color')
    bump=node(paper,'ShaderNodeBump',Strength=.25,Distance=.00012);link(paper,wave,'Fac',bump,'Height');link(paper,bump,'Normal',p,'Normal')
    # 2.48 m wide, 1.89 m high cabinet, 42 mm machined frame and inset back.
    W=2.48;D=.40
    box('Recessed floating plinth',(0,.025,.057),(W-.20,D-.12,.114),dark,.006)
    box('Walnut plinth cap',(0,0,.123),(W-.07,D-.025,.045),woods['X'][0],.004)
    for sign in [-1,1]:
        box('Solid walnut outer stile',(sign*(W/2-.023),0,1.009),(.046,D,1.758),woods['Z'][1 if sign>0 else 2],.006)
    levels=[.19,.595,1.00,1.405,1.81]
    for i,z in enumerate(levels):
        box('Radiused walnut shelf '+str(i),(0,0,z-.018),(W-.075,D-.012,.036),woods['X'][i%3],.004)
        # Subtle 0.7 mm furniture inlay along the lower arris.
        box('Fine brass shelf inlay',(0,-.1945,z-.028),(W-.13,.0012,.0007),brass,.0002)
    box('Thick crown board',(0,0,1.855),(W,D,.046),woods['X'][1],.006)
    for plank in range(8):
        width=(W-.087)/8
        box('Continuous matched walnut back plank '+str(plank),
            (-(W-.087)/2+width*(plank+.5),.196,1.003),
            (width-.0006,.014,1.626),woods['Z'][plank%3],.0006)
    for row in range(4):
        lower=levels[row];upper=levels[row+1]-.036
        mid=-.10 if row%2==0 else .10
        box('Staggered vertical divider '+str(row),(mid,.008,(lower+upper)/2),(.032,.365,upper-lower),woods['Z'][row%3],.003)
        for left,right in [(-1.19,mid-.025),(mid+.025,1.19)]:
            # Books are composed in uneven editorial groups, with breathing room and stacks.
            idx=row*20+(0 if left<-.5 else 10)
            x=left+.025
            if (row,left<-.5) in [(0,False),(2,True),(3,False)]:
                z=lower
                for j in range(3):
                    length,thickness=book(idx+j,x,z,covers,paper,foil,inks,True,y=R.uniform(-.017,.015))
                    z+=thickness+.003
                x+=.40
                idx+=3
            count=0
            while x<right-.10 and count<11:
                advance,h=book(idx+count,x+.033,lower,covers,paper,foil,inks,y=R.uniform(-.034,.029))
                x+=advance+R.uniform(.003,.014);count+=1
                if count==4 and row%2==0:x+=.055
        # Concealed warm LED channels wash the back and book shoulders.
        led_z=levels[row+1]-.039
        box('Recessed aluminium LED channel',(0,-.115,led_z),(W-.12,.018,.006),brass,.001)
        glow,g=material('2700 K opal diffuser '+str(row),(.93,.73,.40),.3)
        g.inputs['Emission Color'].default_value=(1,.68,.32,1);g.inputs['Emission Strength'].default_value=2.5
        box('Continuous frosted light diffuser',(0,-.115,led_z-.0036),(W-.15,.012,.002),glow,.0007)
        area('Concealed warm shelf light '+str(row),(0,-.108,led_z-.010),(0,.15,lower+.08),8,(1,.69,.39),W-.18,.035)
    box('Maker plaque',(.985,-.201,.133),(.13,.0015,.019),brass,.001)
    text('Maker engraving','A T E L I E R',(.985,-.202,.133),.006,inks[0],serif=False)
    # A neutral photographic sweep, not a furnished room.
    plaster,p=material('Warm mineral plaster',(.38,.35,.30),.9)
    noise=node(plaster,'ShaderNodeTexNoise',Scale=120,Detail=2)
    b=node(plaster,'ShaderNodeBump',Strength=.16,Distance=.0007);link(plaster,noise,'Fac',b,'Height');link(plaster,b,'Normal',p,'Normal')
    floor,p=material('Warm limestone studio floor',(.29,.27,.235),.67)
    n=node(floor,'ShaderNodeTexNoise',Scale=95,Detail=2);b=node(floor,'ShaderNodeBump',Strength=.16,Distance=.0006)
    link(floor,n,'Fac',b,'Height');link(floor,b,'Normal',p,'Normal')
    box('Studio floor',(0,0,-.04),(200,200,.08),floor,.003)
    box('Neutral plaster backdrop',(0,.65,4),(200,.10,8),plaster,.002)
    world=bpy.data.worlds.new('Soft ambient studio');world.use_nodes=True;SCENE.world=world
    bg=next(n for n in world.node_tree.nodes if n.type=='BACKGROUND');bg.inputs['Color'].default_value=(.50,.57,.67,1);bg.inputs['Strength'].default_value=.16
    area('Large softbox / camera left',(-3.2,-4,4.6),(0,0,.95),760,(1,.87,.71),3.0,3.6)
    area('Cool broad fill',(3.7,-2.4,3),(0,0,1),280,(.77,.86,1),3.3,3.0)
    area('Top edge softbox',(1,.15,4.3),(0,0,.8),320,(1,.89,.74),2.2,.85)
    camera_data=bpy.data.cameras.new('Product portrait 58mm');camera=bpy.data.objects.new('Hero camera',camera_data);SCENE.collection.objects.link(camera)
    camera.location=(3.05,-6.5,2.85);target=Vector((0,0,.97))
    camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
    camera_data.lens=57;camera_data.dof.use_dof=True;camera_data.dof.focus_distance=(target-camera.location).length;camera_data.dof.aperture_fstop=10
    SCENE.camera=camera
    SCENE.cycles.max_bounces=10;SCENE.cycles.diffuse_bounces=5;SCENE.cycles.glossy_bounces=5
    SCENE.cycles.use_denoising=True;SCENE.cycles.adaptive_threshold=.018
    SCENE.render.image_settings.file_format='PNG';SCENE.render.image_settings.color_mode='RGB';SCENE.render.image_settings.color_depth='8'
    SCENE.render.film_transparent=False
    SCENE['asset']='Walnut Atelier / one bookcase';SCENE['procedural_materials']=True;SCENE['seed']=7319
    for area_ui in bpy.context.screen.areas if bpy.context.screen else []:
        if area_ui.type=='VIEW_3D':area_ui.spaces.active.region_3d.view_perspective='CAMERA'
    return SCENE


def choose_device(scene):
    # Capability detection, never an assumed GPU model; plain CPU is always a valid default.
    scene.cycles.device='CPU'
    try:
        prefs=bpy.context.preferences.addons['cycles'].preferences
        for backend in ['OPTIX','CUDA','HIP','ONEAPI','METAL']:
            try:
                prefs.compute_device_type=backend;prefs.get_devices()
                devices=[d for d in prefs.devices if d.type==backend]
                if devices:
                    for d in prefs.devices:d.use=d.type==backend
                    scene.cycles.device='GPU';return backend
            except (TypeError,RuntimeError):continue
    except (KeyError,AttributeError):pass
    return 'CPU'


def render(phase='final'):
    scene=bpy.context.scene
    scene.render.resolution_x=1280 if phase=='preview' else 1920
    scene.render.resolution_y=720 if phase=='preview' else 1080
    scene.render.resolution_percentage=100
    scene.cycles.samples=80 if phase=='preview' else 256
    scene.render.filepath=str(OUT/('walnut_'+phase+'.png'))
    backend=choose_device(scene)
    status=OUT/('status_'+phase+'.json')
    status.write_text(json.dumps({'status':'rendering','backend':backend}),encoding='utf-8')
    try:
        try:bpy.ops.render.render(write_still=True)
        except RuntimeError:
            if scene.cycles.device=='CPU':raise
            scene.cycles.device='CPU';backend='CPU fallback';bpy.ops.render.render(write_still=True)
        # Save with a portable CPU default; choose_device() selects any local accelerator on reproduction.
        scene.cycles.device='CPU'
        bpy.data.libraries.write(str(BLEND), {scene}, fake_user=True, compress=True)
        status.write_text(json.dumps({'status':'complete','backend_used':backend,'image':scene.render.filepath,'blend':str(BLEND),'objects':len(scene.objects),'resolution':[scene.render.resolution_x,scene.render.resolution_y]}),encoding='utf-8')
    except Exception as e:
        status.write_text(json.dumps({'status':'failed','error':str(e)}),encoding='utf-8');raise


def start_render(phase='preview'):
    def callback():
        render(phase)
        return None
    bpy.app.timers.register(callback,first_interval=1)


if __name__=='__main__':
    build();render('preview' if '--preview' in sys.argv else 'final')
