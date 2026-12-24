"""Small Blender (bpy) studio for the CRYP letter C: flat outlines from shapely become bevelled solids on a dark floor."""
import bpy, bmesh, math, os, sys, time, warnings
import numpy as np
from mathutils import Vector, Matrix
from shapely.geometry import Polygon, box
warnings.filterwarnings("ignore")
def lin(h): 
    h=h.lstrip("#"); return tuple(((c/12.92) if c<=.04045 else ((c+.055)/1.055)**2.4) for c in (int(h[i:i+2],16)/255 for i in (0,2,4)))+(1,)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; s.render.engine="CYCLES"
    s.world=bpy.data.worlds.new("w"); s.world.use_nodes=True; bg=s.world.node_tree.nodes["Background"]; bg.inputs[0].default_value=lin("#8fa0c0"); bg.inputs[1].default_value=.02
    return s
def mat(name,color,rough=.5,metal=0,coat=0,spec=.5,sss=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; p=m.node_tree.nodes["Principled BSDF"].inputs
    p["Base Color"].default_value=lin(color); p["Roughness"].default_value=rough; p["Metallic"].default_value=metal; p["Coat Weight"].default_value=coat; p["Coat Roughness"].default_value=.12; p["Specular IOR Level"].default_value=spec
    if sss: p["Subsurface Weight"].default_value=sss; p["Subsurface Scale"].default_value=.05
    return m
def glow(name,edge,core,cast=9,half=.25,flat=False):
    """Glowing plastic lit from inside: light in the middle of a face, saturated at the edges; casts coloured light around."""
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); N=nt.nodes.new; K=nt.links.new
    o,e,r,lp,mx,cm,tc,ln,mr=[N("ShaderNode"+x) for x in ("OutputMaterial","Emission","ValToRGB","LightPath","MapRange","Mix","TexCoord","VectorMath","MapRange")]
    c=r.color_ramp.elements; c[0].color=lin(core); c[0].position=0; c[1].color=lin(edge); c[1].position=.8; r.color_ramp.interpolation="EASE"
    ln.operation="LENGTH"; K(tc.outputs["Object"],ln.inputs[0]); K(ln.outputs["Value"],mr.inputs[0]); mr.inputs[1].default_value=half*(1.0 if not flat else 9); mr.inputs[2].default_value=half*(1.62 if not flat else 10); K(mr.outputs[0],r.inputs[0])
    mx.inputs[3].default_value=cast; mx.inputs[4].default_value=1; K(lp.outputs["Is Camera Ray"],mx.inputs[0]); K(mx.outputs[0],e.inputs["Strength"])
    cm.data_type="RGBA"; cm.inputs[6].default_value=lin(edge); K(lp.outputs["Is Camera Ray"],cm.inputs[0]); K(r.outputs[0],cm.inputs[7]); K(cm.outputs[2],e.inputs[0]); K(e.outputs[0],o.inputs[0]); m["glow"]=1; return m
def finish(ob,m,angle=40):
    me=ob.data; me.materials.clear(); me.materials.append(m)
    for p in me.polygons: p.use_smooth=True
    me.set_sharp_from_angle(angle=math.radians(angle)); return ob
def ringpts(g,step=2.2,scale=.01):
    """Outline with corners kept and long edges split, counter-clockwise, y up."""
    c=np.array(g.exterior.coords)[:-1]; c=c[np.r_[True,np.hypot(*(c[1:]-c[:-1]).T)>.05]]; out=[]
    for a,b in zip(c,np.roll(c,-1,0)):
        n=max(1,int(np.hypot(*(b-a))//step)); out+=[a+(b-a)*k/n for k in range(n)]
    p=np.array(out)*[scale,-scale]; x,y=p.T
    return p if (x*np.roll(y,-1)-np.roll(x,-1)*y).sum()>0 else p[::-1]
def solid(shape,depth,z,m,bevel=.035,res=7,at=(0,0)):
    """Extrude a shapely outline (y down, 100 = 1 unit, holes allowed) to a solid with rounded edges, bottom at z."""
    from shapely import constrained_delaunay_triangles as cdt; from scipy.spatial import cKDTree
    prof=[(bevel*(1-math.sin(t)),bevel*(1-math.cos(t))) for t in np.linspace(0,math.pi/2,res+1)]          # inset, height from the edge plane
    rows=prof+[(o,depth-h) for o,h in prof[::-1]]; last=len(rows)-1
    TT=[(math.cos(t),-math.sin(t)) for t in np.linspace(0,math.pi/2,res+1)][::-1]+[(math.cos(t),math.sin(t)) for t in np.linspace(0,math.pi/2,res+1)]   # horizontal and vertical part of the normal per row
    V,F,N,tops,bots,caps=[],[],[],[],[],[]
    for q,ring in enumerate([shape.exterior,*shape.interiors]):
        p=ringpts(Polygon(ring)); p=p[::-1] if q else p; n=len(p); base=len(V)
        d=np.roll(p,-1,0)-p; d/=np.hypot(*d.T)[:,None]; nr=np.c_[d[:,1],-d[:,0]]; a=np.roll(nr,1,0); v=a+nr; v/=(1+(a*nr).sum(1))[:,None]   # mitre normals
        V+=[(x,y,h) for o,h in rows for x,y in p-v*o]; soft=(a*nr).sum(1)>math.cos(math.radians(35)); av=(a+nr)/np.hypot(*(a+nr).T)[:,None]
        for r in range(last):
            for k in range(n):
                f=[(r,k),(r,(k+1)%n),(r+1,(k+1)%n),(r+1,k)]; F.append(tuple(base+R*n+K for R,K in f))
                for R,K in f: h=av[K] if soft[K] else nr[k]; c,w=TT[R]; N.append((h[0]*c,h[1]*c,w))
        caps.append(p-v*rows[-1][0]); tops+=range(base+last*n,base+(last+1)*n); bots+=range(base,base+n)
    P=np.vstack(caps); tree=cKDTree(P)
    for t in cdt(Polygon(caps[0],caps[1:]).buffer(0)).geoms:
        q=[int(x) for x in tree.query(np.array(t.exterior.coords)[:3])[1]]
        if len(set(q))<3: continue
        A,B,C=P[q]; q=q if (B[0]-A[0])*(C[1]-A[1])-(B[1]-A[1])*(C[0]-A[0])>0 else q[::-1]
        F+=[tuple(tops[x] for x in q),tuple(bots[x] for x in q[::-1])]; N+=[(0,0,1)]*3+[(0,0,-1)]*3
    me=bpy.data.meshes.new("solid"); me.from_pydata(V,[],F); ob=bpy.data.objects.new("solid",me); bpy.context.collection.objects.link(ob); ob.location=(at[0],at[1],z); finish(ob,m)
    me.normals_split_custom_set(N); return ob
def cube(size,loc,m,bevel=.05,seg=6):
    sx,sy,sz=(size,)*3 if not hasattr(size,"__len__") else size
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=(sx,sy,sz),verts=bm.verts)
    bmesh.ops.bevel(bm,geom=bm.edges[:]+bm.verts[:],offset=bevel,segments=seg,profile=.5,affect="EDGES")
    me=bpy.data.meshes.new("cube"); bm.to_mesh(me); bm.free(); ob=bpy.data.objects.new("cube",me); bpy.context.collection.objects.link(ob); ob.location=loc; finish(ob,m,60); w=ob.modifiers.new("w","WEIGHTED_NORMAL"); w.keep_sharp=True; return ob
def floor(m,z=0,size=60):
    me=bpy.data.meshes.new("f"); s=size; me.from_pydata([(-s,-s,z),(s,-s,z),(s,s,z),(-s,s,z)],[],[(0,1,2,3)]); ob=bpy.data.objects.new("floor",me); bpy.context.collection.objects.link(ob); me.materials.append(m); return ob
def area(loc,target,size,power,color="#ffffff",sy=None):
    l=bpy.data.lights.new("a","AREA"); l.energy=power; l.color=lin(color)[:3]; l.size=size
    if sy: l.shape="RECTANGLE"; l.size_y=sy
    o=bpy.data.objects.new("a",l); o.location=loc; o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat("-Z","Y").to_euler(); bpy.context.collection.objects.link(o); return o
def camera(az,el,dist,target=(0,0,.2),lens=85,roll=0,ortho=None):
    c=bpy.data.cameras.new("cam"); c.lens=lens
    if ortho: c.type="ORTHO"; c.ortho_scale=ortho
    a,e=math.radians(az),math.radians(el); t=Vector(target); loc=t+dist*Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))
    o=bpy.data.objects.new("cam",c); q=(t-loc).to_track_quat("-Z","Y"); o.matrix_world=Matrix.Translation(loc)@q.to_matrix().to_4x4()@Matrix.Rotation(math.radians(roll),4,"Z"); bpy.context.collection.objects.link(o); bpy.context.scene.camera=o; return o
def render(path,w=1024,h=1024,samples=96,look="AgX - Medium High Contrast",exposure=0,bloom=.9,transform="AgX"):
    from PIL import Image
    from scipy.ndimage import gaussian_filter
    s=bpy.context.scene; r=s.render; r.resolution_x,r.resolution_y=w,h; r.resolution_percentage=100; s.cycles.samples=samples; s.cycles.use_denoising=True; s.cycles.use_adaptive_sampling=True
    s.cycles.max_bounces=8; s.cycles.sample_clamp_indirect=6; s.view_settings.view_transform=transform; s.view_settings.look=look if transform=="AgX" else "None"; s.view_settings.exposure=exposure
    r.image_settings.file_format="PNG"; r.image_settings.color_mode="RGB"; r.image_settings.color_depth="16"; r.filepath=path; t=time.time(); bpy.ops.render.render(write_still=True)
    a=read(path)
    if bloom:
        blk=bpy.data.materials.new("blk"); blk.use_nodes=True; nt=blk.node_tree; nt.nodes.clear(); o=nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(nt.nodes.new("ShaderNodeHoldout").outputs[0],o.inputs[0])
        for ob in bpy.data.objects:
            if ob.type=="MESH":
                for i,m in enumerate(ob.data.materials):
                    if not m.get("glow"): ob.data.materials[i]=blk
            elif ob.type=="LIGHT": ob.hide_render=True
        s.view_settings.view_transform="Standard"; s.view_settings.look="None"; s.view_settings.exposure=0; r.film_transparent=True; r.image_settings.color_mode="RGBA"; s.cycles.use_denoising=False
        s.cycles.samples=32; r.filepath=path+".g.png"; bpy.ops.render.render(write_still=True); r.film_transparent=False
        g=read(path+".g.png",4); os.remove(path+".g.png"); al=g[...,3:]; g=g[...,:3]*al; k=w/1024; a=a*(1-al)+g
        b=sum(c*gaussian_filter(g,(sg*k,sg*k,0)) for c,sg in ((.22,5),(.26,20),(.26,64))); a=1-(1-a)*(1-np.clip(b*bloom,0,1))
    rng=np.random.default_rng(1); a=a+rng.normal(0,.0022,a.shape[:2])[...,None]       # a little grain against banding
    Image.fromarray((np.clip(a,0,1)*255+.5).astype("uint8")).save(path); print(os.path.basename(path),round(time.time()-t),"s",flush=True)
def read(p,ch=3):
    i=bpy.data.images.load(p,check_existing=False); i.colorspace_settings.name="Non-Color"; n=np.empty(i.size[0]*i.size[1]*4,"f4"); i.pixels.foreach_get(n); a=n.reshape(i.size[1],i.size[0],4)[::-1,:,:ch].copy(); bpy.data.images.remove(i); return a
