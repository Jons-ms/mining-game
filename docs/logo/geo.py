"""Vector geometry of the CRYP logo sketches. Units: cap height = 200, y down, origin = mark centre."""
import math
from shapely.geometry import Polygon, Point, box, LineString
from shapely.ops import unary_union
from shapely import affinity

def path(g, nd=2):
    out=[]
    geoms=[g] if g.geom_type=="Polygon" else [x for x in g.geoms if x.geom_type=="Polygon"]
    for p in geoms:
        for r in [p.exterior,*p.interiors]:
            c=list(r.coords)[:-1]
            out.append("M"+"L".join(f"{x:.{nd}f} {y:.{nd}f}" for x,y in c)+"Z")
    return "".join(out)

def rnd(g, r):            # round convex and concave corners
    return g.buffer(-r,quad_segs=24).buffer(2*r,quad_segs=24).buffer(-r,quad_segs=24)

# ---------- 1. turbine C ----------
def turbine(R=100, r=44, slots=7, gap=7, sweep=34, rot=0, round_=3.2, missing=1):
    step=360/slots; blades=[]
    def edge(a, n=60):
        pts=[]
        for i in range(n+1):
            t=i/n; rho=(r-12)+(R+12-(r-12))*t
            th=math.radians(a+sweep*(t-.5)*1.0)
            pts.append((rho*math.cos(th), rho*math.sin(th)))
        return pts
    ring=Point(0,0).buffer(R,quad_segs=90).difference(Point(0,0).buffer(r,quad_segs=90))
    for i in range(missing,slots):
        a0=rot+missing*step/2+(i-missing)*step
        a1=a0+step
        e0,e1=edge(a0),edge(a1)
        arc=[((R+12)*math.cos(math.radians(a0+sweep*.5+(a1-a0)*k/30)),(R+12)*math.sin(math.radians(a0+sweep*.5+(a1-a0)*k/30))) for k in range(31)]
        arc2=[((r-12)*math.cos(math.radians(a1-sweep*.5-(a1-a0)*k/30)),(r-12)*math.sin(math.radians(a1-sweep*.5-(a1-a0)*k/30))) for k in range(31)]
        w=Polygon(e0+arc+e1[::-1]+arc2).buffer(0)
        w=w.buffer(-gap/2).intersection(ring)
        blades.append(rnd(w,round_))
    return blades
