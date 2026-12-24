"""Third round: one letter C. All marks live in a 200 x 200 box around 0,0; flat shapes only."""
import math
from sten import path, ell
from shapely.geometry import Polygon, Point, box
from shapely.ops import unary_union
from shapely import affinity
rot=lambda g,a: affinity.rotate(g,a,origin=(0,0))
def disc(r,x=0,y=0): return Point(x,y).buffer(r,quad_segs=128)
def sq(a,n=5,m=720):                                    # superellipse
    f=lambda v: math.copysign(abs(v)**(2/n),v)
    return Polygon([(a*f(math.cos(2*math.pi*i/m)),a*f(math.sin(2*math.pi*i/m))) for i in range(m)])
def cham(a,c): return Polygon([(-a+c,-a),(a-c,-a),(a,-a+c),(a,a-c),(a-c,a),(-a+c,a),(-a,a-c),(-a,-a+c)])
def hexa(r,flat=False): return Polygon([(r*math.cos(math.radians(60*k+(0 if flat else 30))),r*math.sin(math.radians(60*k+(0 if flat else 30)))) for k in range(6)])
def wedge(a0,a1,R=400): return Polygon([(0,0)]+[(R*math.cos(math.radians(a0+(a1-a0)*i/20)),R*math.sin(math.radians(a0+(a1-a0)*i/20))) for i in range(21)])
ring=lambda R,r: disc(R).difference(disc(r))
def soft(g,r=1.5): return g.buffer(-r,quad_segs=8).buffer(r,quad_segs=8)
def marks():
    """name -> list of (shape, role); a = main colour, b = second colour."""
    m={}
    m["lock"]=[(sq(97,7).difference(unary_union([disc(36),box(0,-16,200,16)])),"a")]
    m["monolith"]=[(sq(98,4.4).difference(sq(50,3.4)).difference(box(0,-26,200,26)),"a")]
    m["facets"]=[(cham(96,40).difference(cham(48,20)).difference(box(0,-28,200,28)),"a")]
    m["double"]=[(ring(100,72).difference(wedge(-40,40)),"a"),(ring(58,30).difference(wedge(-40,40)),"b")]
    # half a ring, a quarter in the second colour, a quarter missing: every edge lies on one of the two diagonals
    c=ring(100,53); up=rot(box(-300,-300,300,-6.5),-45); m["diagonal"]=[(c.intersection(up),"a"),(c.intersection(rot(box(-300,6.5,300,300),-45)).intersection(rot(box(-300,6.5,300,300),45)),"b")]
    h=56*math.sin(math.radians(30)); m["hexagon"]=[(hexa(106).difference(hexa(56)).difference(box(20,-h,200,h)),"a")]
    return {k:[(soft(g),r) for g,r in m[k]] for k in ("lock","monolith","facets","hexagon","diagonal","double")}
BLUE,WHITE,BLACK="#38b6ff","#ffffff","#000000"
# file suffix -> background, a, b
SCHEMES={"icon":(BLACK,WHITE,BLUE),"blue":(BLACK,BLUE,WHITE),"light":(WHITE,BLACK,"#0a95ea"),"field":(BLUE,BLACK,WHITE)}
def svg(m,bg,a,b,fill=.60):
    x0,y0,x1,y1=unary_union([g for g,_ in m]).bounds; k=1024*fill/200
    cx=(x0+x1)/2; g="".join(f'<path d="{path(s)}" fill="{a if r=="a" else b}"/>' for s,r in m)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><rect width="1024" height="1024" fill="{bg}"/><g transform="translate({512-k*cx:.2f} 512) scale({k:.4f})">{g}</g></svg>'
if __name__=="__main__":
    import os,sys
    O=sys.argv[1] if len(sys.argv)>1 else "letter"; os.makedirs(O,exist_ok=True)
    for i,(k,m) in enumerate(marks().items(),1):
        for s,(bg,a,b) in SCHEMES.items(): open(f"{O}/{i}-{k}-{s}.svg","w").write(svg(m,bg,a,b))
