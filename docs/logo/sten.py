"""CRYP letters in the language of the Jons LAB logo: cap height 234, stroke 45, cuts as wide as the stroke, flat colours."""
import math
from shapely.geometry import Polygon, Point, box
from shapely.ops import unary_union
from shapely import affinity
H=234; w=45; BLUE="#38b6ff"; WHITE="#ffffff"
def path(g,nd=2):
    out=[]
    for p in ([g] if g.geom_type=="Polygon" else [x for x in g.geoms if x.geom_type=="Polygon"]):
        for r in [p.exterior,*p.interiors]:
            out.append("M"+"L".join(f"{x:.{nd}f} {y:.{nd}f}" for x,y in list(r.coords)[:-1])+"Z")
    return "".join(out)
def ell(cx,cy,rx,ry): return affinity.scale(Point(cx,cy).buffer(1,quad_segs=64),rx,ry,origin=(cx,cy))
def soft(g,r=2.5): return g.buffer(-r,quad_segs=12).buffer(r,quad_segs=12)
def bowlR(x0,y0,x1,y1,rx,W=w,Wx=None):
    """Bar-bowl-bar open to the left, like the bowls of the B."""
    Wx=Wx or W*1.04; ry=(y1-y0)/2; cy=(y0+y1)/2
    c=x1-rx; half=box(c,y0-1,x1+1,y1+1)
    o=unary_union([box(x0,y0,c,y1),ell(c,cy,rx,ry).intersection(half)])
    i=unary_union([box(x0-1,y0+W,c,y1-W),ell(c,cy,rx-Wx,ry-W).intersection(half)])
    return o.difference(i)
def Cfull(W=170,rx=104,Wx=None): return affinity.scale(bowlR(0,0,W,H,rx,43,Wx or 47),-1,1,origin=(W/2,0))
def Pfull(W=163,h=139,rx=68): return unary_union([bowlR(0,0,W,h,rx,42),box(0,0,w,H)])
def Rfull(W=163,h=139,rx=68,x2=None):
    x2=x2 or W+8; lw=50
    leg=Polygon([(70,h-20),(70+lw,h-20),(x2,H),(x2-lw,H)])
    return unary_union([Pfull(W,h,rx),leg])
def Yfull(W=184,j=132):
    m=W/2; d=48
    return unary_union([Polygon([(0,0),(d,0),(m,j-30),(W-d,0),(W,0),(m+w/2,j+6),(m-w/2,j+6)]),box(m-w/2,j,m+w/2,H)])
def cut(g,y0,y1): return g.difference(box(-50,y0,999,y1))
def split(g,y): return g.intersection(box(-50,-50,999,y)), g.intersection(box(-50,y,999,999))
def row(gs,sp,x=0,kern=None):
    out=[]
    for i,g in enumerate(gs):
        x+= (kern or {}).get(i,0); g=affinity.translate(g,x-g.bounds[0],0); out.append(g); x=g.bounds[2]+sp
    return out,x-sp
def P(g,f): return f'<path d="{path(g)}" fill="{f}"/>'
