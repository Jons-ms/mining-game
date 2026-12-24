"""The word CRYP in the style of mark 3 "Facets": cut-corner steel letters, one glowing cube in each. Also mark 3 lit like the owner's cube banner."""
from studio import *
import solid as S
from solid import L,unary_union,box
from shapely.geometry import Polygon as G
COL=dict(C=("#2beea3","#b8ffe6"),R=("#3f6dff","#c9dcff"),Y=("#ff8a2e","#ffe2bd"),P=("#ff3f83","#ffd0e0"))
def oct_(x0,y0,x1,y1,c): return G([(x0+c,y0),(x1-c,y0),(x1,y0+c),(x1,y1-c),(x1-c,y1),(x0+c,y1),(x0,y1-c),(x0,y0+c)])
hole=oct_(-38,-54,43,8,17)
W=dict(
 C=(L.cham(98,38).difference(unary_union([L.cham(47,19),box(0,-22,200,22)])),(0,0),.44),
 R=(G([(-88,-98),(52,-98),(90,-60),(90,16),(66,40),(90,64),(90,98),(38,98),(38,74),(18,54),(-37,54),(-37,98),(-88,98)]).difference(hole),(.02,.23),.34),
 Y=(G([(-94,-98),(-44,-98),(-44,-40),(-24,-20),(24,-20),(44,-40),(44,-98),(94,-98),(94,-14),(54,26),(26,26),(26,98),(-26,98),(-26,26),(-54,26),(-94,-14)]),(0,.66),.44),
 P=(G([(-88,-98),(52,-98),(90,-60),(90,16),(52,54),(-37,54),(-37,98),(-88,98)]).difference(hole),(.02,.23),.34))
def studio(wide):
    s=reset(); floor(mat("floor","#0c0e15",.45,spec=.15 if wide else .13)); s.world.node_tree.nodes["Background"].inputs[0].default_value=lin("#7f95c8")
    k=3.2 if wide else 1
    area((.9 if wide else -1.6*k*.6,6.2*(1.5 if wide else 1),7*(1.25 if wide else 1)),(0,.2,0),4.2*k*.8,700*(k*2.0 if wide else 1),"#eef2ff"); area((-5*k*.6,-3.5*k*.6,5*k*.6),(0,0,.3),2.6*k*.7,170*(k*1.2 if wide else 1),"#eef2ff"); area((6*k*.6,-1.5,3*k*.7 if wide else 3),(1 if wide else 0,0,.3),2.4*(k*.7 if wide else 1),110*(k*1.3 if wide else 1),"#a9bcff")
def letter(k,x,steel):
    g,(cx,cy),size=W[k]; solid(g,.6,.10,steel,.05,at=(x,0)); cube(size,(x+cx,cy,.10+size/2+(.02 if size>.4 else .22)),glow("g"+k,*COL[k],half=size/2,cast=9 if size>.4 else 12),.07*size/.44)
def word(path,w,sm):
    studio(True); st=mat("b","#d3d9e6",.3,.9)
    for i,k in enumerate("CRYP"): letter(k,(i-1.5)*2.36,st)
    camera(-9,69,24,(0,-.10,.2),85,.5); render(path,w,int(w*.425),sm,bloom=.8,exposure=0)
def icon(path,n,sm,dist=7.9):          # dist: 7.9 store icon, 9.8 room for Android masks, 6.5 close-up for tiny sizes
    studio(False); letter("C",0,mat("b","#d3d9e6",.3,.9)); camera(-13,66,dist,(.03,-.08,.25),85,7); render(path,n,n,sm,bloom=.95,exposure=.1)
def core(path,n,sm):
    studio(False); S.core(); camera(-13,66,7.9,(.03,-.08,.25),85,7); render(path,n,n,sm,bloom=.8,exposure=.35)
if __name__=="__main__":
    a,w,sm,p=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),os.path.abspath(sys.argv[4]); dict(word=word,icon=icon,core=core)[a](p,w,sm,*map(float,sys.argv[5:]))
