"""The letter C as solids: six marks, rendered with studio.py. See README.md."""
from studio import *
import letter as L
from shapely.ops import unary_union
from shapely.geometry import Point
MINT=("#12d98a","#c4ffe8"); SKY=("#1c94ff","#c8eaff"); GOLD=("#ff9d1c","#ffecb8")
def base(floorc="#17191f",rough=.4,key=750,back=500,fill=170,spec=.35):
    s=reset(); floor(mat("floor",floorc,rough,spec=spec))
    area((-1.6,6.2,7),(0,.2,0),4.2,key,"#fbfcff")                  # large softbox behind the letter: light on the top faces, glow on the floor
    area((-5,-3.5,5),(0,0,.3),2.6,fill,"#f2f4ff"); area((6,-1.5,3),(0,0,.3),2.4,fill*.6,"#a9bcff"); return s
def rbox(x0,y0,x1,y1,r): return box(x0,y0,x1,y1).buffer(-r).buffer(r,quad_segs=24)
def sm(g,o,i=None): i=i or o; return g.buffer(i,quad_segs=20).buffer(-i-o,quad_segs=20).buffer(o,quad_segs=20)   # round inner corners by i, outer by o
STEP=unary_union([box(-90,-54,-46,54),box(-54,-90,90,-46),box(-54,46,90,90)])
def core():        # heavy block, glowing core, channel to the outside
    solid(sm(L.sq(98,6).difference(unary_union([box(-44,-44,44,44),box(20,-22,200,22)])),5,9),.62,.10,mat("b","#e4e8f2",.38),.05); cube(.5,(0,0,.37),glow("g",*MINT),.08)
def step():        # stepped letter of the earlier concept, cube in the opening
    solid(sm(STEP,6,16),.5,.10,mat("b","#e4e8f2",.38),.045); cube(.46,(.14,0,.35),glow("g",*MINT),.075)
def grid(lit=MINT):  # 4 x 4 keys, the C is lit
    dark=mat("d","#141823",.3,spec=.6); g=glow("g",*lit,5); C=["0111","1000","1000","0111"]
    for r in range(4):
        for c in range(4):
            on=C[r][c]=="1"; h=.5 if on else .34; cube((.455,.455,h),(-.72+c*.48,.72-r*.48,.08+h/2),g if on else dark,.06)
def dark():        # black metal letter, light sits under it and in its opening
    solid(sm(L.sq(98,5).difference(unary_union([L.sq(47,4),box(0,-22,200,22)])),4,7),.5,.22,mat("b","#1c2029",.27,.85),.045)
    solid(sm(L.sq(101.5,5).difference(unary_union([L.sq(43.5,4),box(0,-18.5,200,18.5)])),4,7),.09,.10,glow("g","#2fe6a0","#2fe6a0",11,flat=True),.02,3)
def cubes():       # a 3 x 3 block: seven metal cubes are the C, the middle one glows, one is missing
    a=mat("a","#cfd5e2",.27,.9)
    for r in range(3):
        for q in range(3):
            if r!=1 or q==0: cube((.625,.625,.6),((q-1)*.645,(1-r)*.645,.40),a,.06)
    cube(.5,(0,0,.35),glow("g",*MINT),.08)
def lock():        # "Safe" of the flat round: solid block, keyhole filled with light
    hole=lambda r,w: unary_union([Point(0,0).buffer(r,quad_segs=48),box(0,-w,200,w)])
    solid(sm(L.sq(98,7).difference(hole(37,16)),3.5,4),.62,.10,mat("b","#d3d9e6",.3,.9),.05)
    solid(hole(33,12).intersection(box(-50,-50,95,50)),.2,.12,glow("g",*MINT,half=.2),.03)
def facet():       # cut-corner letter in satin steel, glowing core
    solid(L.cham(98,38).difference(unary_union([L.cham(47,19),box(0,-22,200,22)])),.6,.10,mat("b","#d3d9e6",.3,.9),.05,2); cube(.44,(0,0,.34),glow("g",*MINT),.07)
ALL=dict(core=core,step=step,grid=grid,dark=dark,cubes=cubes,facet=facet,lock=lock)
def shot(k,path,n,sm_,**kw):
    kw.setdefault('bloom',.8); kw.setdefault('exposure',.55 if k in('core','step') else .2); base(**(dict(floorc="#1b1e26",key=900) if k=="dark" else dict(floorc="#0f1116",spec=.17) if k in("core","step") else dict(spec=.27))); ALL[k](); camera(-13,66,7.9,(.03,-.08,.25),85,7); render(path,n,n,sm_,**kw)
def flat(k,ink="#10131d",acc="#10c987"):
    """One-plane version of the same mark for light backgrounds, print and tiny sizes."""
    from sten import path
    r=lambda a,r_,x=0,y=0: box(x-a,y-a,x+a,y+a).buffer(-r_).buffer(r_,quad_segs=16)
    hole=unary_union([Point(0,0).buffer(37,quad_segs=48),box(0,-16,200,16)])
    P=dict(core=[(sm(L.sq(98,6).difference(unary_union([box(-44,-44,44,44),box(20,-22,200,22)])),5,9),ink),(r(24,7),acc)],
      lock=[(sm(L.sq(98,7).difference(hole),3.5,4),ink),(Point(0,0).buffer(20,quad_segs=48),acc)],
      facet=[(L.cham(98,38).difference(unary_union([L.cham(47,19),box(0,-22,200,22)])),ink),(r(22,6),acc)],
      cubes=[(unary_union([r(31,7,(q-1)*66,(y-1)*66) for y in range(3) for q in range(3) if y!=1 or q==0]),ink),(r(24,7),acc)],
      dark=[(sm(L.sq(100,5).difference(unary_union([L.sq(43,4),box(0,-17,200,17)])),4,7),acc),(sm(L.sq(91,5).difference(unary_union([L.sq(52,4),box(0,-26,200,26)])),4,7),ink)],
      step=[(sm(STEP,6,16),ink),(r(22,6,14,0),acc)])[k]
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/><g transform="translate(512 512) scale(3.2)">'+"".join(f'<path d="{path(g)}" fill="{f}"/>' for g,f in P)+"</g></svg>"
# final order and names
FINAL=[("1-core","core",None),("2-safe","lock",None),("3-facets","facet",None),("4-blocks","cubes",None),("5-night","dark",None),("6-steps","step",None),("1-core-blue","core","SKY"),("1-core-gold","core","GOLD")]
if __name__=="__main__":
    from PIL import Image
    if sys.argv[1]=="final":
        O=sys.argv[2]; os.makedirs(O,exist_ok=True)
        for f,k,c in [x for x in FINAL if len(sys.argv)<4 or x[0] in sys.argv[3:]]:
            if c: MINT=globals()[c]
            else: open(f"{O}/{f}-flat.svg","w").write(flat(k))
            p=os.path.abspath(f"{O}/{f}.png"); shot(k,p,1024,48); Image.open(p).save(p[:-3]+"webp",quality=93,method=6); os.remove(p)
    else:
        n,s=int(sys.argv[1]),int(sys.argv[2])
        for k in (sys.argv[3:] or ALL): shot(k,os.path.abspath(k+".png"),n,s)
