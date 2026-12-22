# Small painter: masks from cairo, height maps, light from the top left, ink outlines.
import numpy as np, cv2, cairocffi as cairo, math
rng=np.random.default_rng(7)
class Art:
    def __init__(s,w,h): s.w,s.h=w,h; s.rgb=np.zeros((h,w,3),np.float32); s.a=np.zeros((h,w),np.float32)
def mask(w,h,draw):
    surf=cairo.ImageSurface(cairo.FORMAT_A8,w,h); c=cairo.Context(surf); c.set_source_rgba(0,0,0,1); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND)
    draw(c); surf.flush(); st=surf.get_stride()
    return np.frombuffer(surf.get_data(),np.uint8).reshape(h,st)[:,:w].astype(np.float32)/255
def noise(w,h,scale,oct=4,seed=0,ax=1.0):
    r=np.random.default_rng(seed); out=np.zeros((h,w),np.float32); amp=1; tot=0
    for o in range(oct):
        s=max(1.0,scale/2**o); gw,gh=int(w/(s*ax))+3,int(h/s)+3
        out+=amp*cv2.resize(r.random((gh,gw)).astype(np.float32),(w,h),interpolation=cv2.INTER_CUBIC); tot+=amp; amp*=.55
    out/=tot; return np.clip((out-out.mean())/(out.std()*2+1e-6)*.5+.5,0,1)
def cells(w,h,size,seed=1):   # leather grain: distance to the nearest random point
    r=np.random.default_rng(seed); pts=np.ones((h,w),np.uint8)*255
    n=int(w*h/size**2); ys=r.integers(0,h,n); xs=r.integers(0,w,n); pts[ys,xs]=0
    d=cv2.distanceTransform(pts,cv2.DIST_L2,3); return np.clip(d/size,0,1)
def blur(a,s): return cv2.GaussianBlur(a,(0,0),s) if s>0 else a
def bevel(m,r):
    d=cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,5); t=np.clip(d/r,0,1); return np.sqrt(1-(1-t)**2)
def hexc(c): c=c.lstrip('#'); return np.array([int(c[i:i+2],16)/255 for i in (0,2,4)],np.float32)
def wobble(m,amp=1.6,scale=26,seed=3):  # hand-made edges
    h,w=m.shape; dx=(noise(w,h,scale,2,seed)-.5)*2*amp; dy=(noise(w,h,scale,2,seed+1)-.5)*2*amp
    X,Y=np.meshgrid(np.arange(w,dtype=np.float32),np.arange(h,dtype=np.float32)); return cv2.remap(m,X+dx,Y+dy,cv2.INTER_LINEAR)
L=np.array([-.5,-.62,.62]); L=L/np.linalg.norm(L)
def light(hm,amp=1.0):
    gx=cv2.Sobel(hm,cv2.CV_32F,1,0,ksize=3)/8*amp; gy=cv2.Sobel(hm,cv2.CV_32F,0,1,ksize=3)/8*amp
    n=np.dstack([-gx,-gy,np.ones_like(gx)]); n/=np.linalg.norm(n,axis=2,keepdims=True)
    d=np.clip(n@L.astype(np.float32),0,1); hv=(L+np.array([0,0,1])); hv/=np.linalg.norm(hv); sp=np.clip(n@hv.astype(np.float32),0,1)
    return d,sp
def over(A,rgb,a):
    a3=a[...,None]; A.rgb=rgb*a3+A.rgb*(1-a3); A.a=a+A.a*(1-a)   # premultiplied
def shadow(A,m,dx=6,dy=9,s=8,k=.55,only=True):
    sh=blur(cv2.warpAffine(m,np.float32([[1,0,dx],[0,1,dy]]),(A.w,A.h)),s)*k
    if only: A.rgb=A.rgb*(1-sh[...,None])
    else: over(A,np.zeros_like(A.rgb),sh)
def piece(A,m,color,r=8,amp=10,tex=None,tamp=0,spec=.15,sp=30,amb=.5,ink=1.6,inkc='#1c1210',sh=(5,8,7,.55),cast=False,bump=None,seed=5):
    """one thing: mask, colour (hex or image), rounded edge r, texture, highlight, ink line, shadow"""
    if sh: shadow(A,m,*sh,only=not cast)
    hm=bevel(m,r)*amp
    if tex is not None: hm=hm+tex*tamp
    if bump is not None: hm=hm+bump
    d,s=light(hm); base=hexc(color)[None,None] if isinstance(color,str) else color
    rgb=base*(amb+(1.28-amb)*d[...,None]/L[2]*.82)+spec*(s**sp)[...,None]
    over(A,np.clip(rgb,0,1)*1.0,m)
    if ink: edge(A,m,ink,inkc,seed)
def edge(A,m,w=1.6,color='#1c1210',seed=5):
    b=(m>.5).astype(np.uint8); k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3)); e=(cv2.dilate(b,k)-cv2.erode(b,k)).astype(np.float32)
    v=noise(A.w,A.h,40,2,seed); e=blur(e,w*.55)*(1.1+v*1.5); over(A,np.broadcast_to(hexc(color),A.rgb.shape),np.clip(e,0,1)*.92)
def paint(A,m,color,k=1.0): over(A,np.broadcast_to(hexc(color),A.rgb.shape) if isinstance(color,str) else color,m*k)
def glow(A,m,color,s=16,k=1.0):
    g=blur(m,s)*k+blur(m,s*2.6)*k*.6; vis=np.maximum(A.a,np.clip(g*.55,0,1)); A.rgb=A.rgb+g[...,None]*hexc(color); A.a=vis
def save(A,path,scale=1.0):
    a=np.clip(A.a,0,1); rgb=np.where(a[...,None]>1e-4,A.rgb/np.maximum(a[...,None],1e-4),0); im=np.dstack([np.clip(rgb[...,::-1],0,1),a]); im=(im*255+.5).astype(np.uint8)
    if scale!=1: im=cv2.resize(im,None,fx=scale,fy=scale,interpolation=cv2.INTER_AREA)
    cv2.imwrite(path,im)
def rrect(c,x,y,w,h,r):
    c.new_sub_path(); c.arc(x+w-r,y+r,r,-math.pi/2,0); c.arc(x+w-r,y+h-r,r,0,math.pi/2); c.arc(x+r,y+h-r,r,math.pi/2,math.pi); c.arc(x+r,y+r,r,math.pi,1.5*math.pi); c.close_path()
