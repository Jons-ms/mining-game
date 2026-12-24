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
KEYS=dict(C="0111 1000 1000 0111",R="1110 1001 1110 1001",Y="1001 1001 0110 0110",P="1110 1001 1110 1000")
UNLIT=dict(C="#123a2b",R="#18244d",Y="#45250f",P="#481228")
LIT=dict(C=("#14cf86","#86ffd6"),R=("#3057ea","#8cb3ff"),Y=("#f0731c","#ffbd7c"),P=("#e6246a","#ff8ab6"))
def level(path,w,sm,el=66,dist=24,ratio=.425,az=0,roll=0,off=0,calm=0):
    """The owner's cube banner. Level word: az 0, roll 0; the original diagonal: el 69, az -9, roll .5. el: height of the camera, 90 looks straight down.
    calm=1: darker floor and softer light, for the login screen.
    off=1 renders the same scene with every cube switched off and writes the place of each cube in the picture to path.json."""
    from bpy_extras.object_utils import world_to_camera_view as view; import json
    s=reset(); floor(mat("floor","#0a0c12",.5,spec=.12) if calm else mat("floor","#0c0e15",.45,spec=.16)); s.world.node_tree.nodes["Background"].inputs[0].default_value=lin("#7f95c8")
    area((0,11.5,8.5),(0,1.5,0),9,1500 if calm else 3300,"#e6ecff",5); area((-7,-6,8),(0,0,.3),5,260,"#dfe6ff")
    dark=mat("key","#10141e",.42,spec=.3); step=.485; at=[]
    for i,k in enumerate("CRYP"):
        g=mat("u"+k,UNLIT[k],.38,spec=.35) if off else glow("g"+k,*LIT[k],half=.235,cast=3.2)
        for r,row in enumerate(KEYS[k].split()):
            for q,v in enumerate(row):
                on=v=="1"; h=.47 if on else .36; a=.458 if on else .44; p=((i-1.5)*2.28+(q-1.5)*step,(1.5-r)*step,.05+h/2); cube((a,a,h),p,g if on else dark,.065 if on else .045)
                if on: at.append((i,q,r,Vector((p[0],p[1],.45)),Vector((p[0]+step,p[1],.45))))
    c=camera(az,el,dist,(0,.0,.2),85,roll); render(path,w,int(w*ratio),sm,bloom=0 if off else .5 if calm else .7,exposure=.1)
    if off:
        f=lambda v:(lambda n:(n.x,1-n.y))(view(s,c,v)); json.dump([[i,q,r,round(f(a)[0],4),round(f(a)[1],4),round(math.hypot(f(b)[0]-f(a)[0],(f(b)[1]-f(a)[1])*ratio),4)] for i,q,r,a,b in at],open(path+".json","w"))
def icon(path,n,sm,dist=7.9):          # dist: 7.9 store icon, 9.8 room for Android masks, 6.5 close-up for tiny sizes
    studio(False); letter("C",0,mat("b","#d3d9e6",.3,.9)); camera(-13,66,dist,(.03,-.08,.25),85,7); render(path,n,n,sm,bloom=.95,exposure=.1)
def core(path,n,sm):
    studio(False); S.core(); camera(-13,66,7.9,(.03,-.08,.25),85,7); render(path,n,n,sm,bloom=.8,exposure=.35)
def quiet(path,w,sm,kind=0,el=66,dist=20,ratio=.5):
    """Calm scenes for the login screen: steel, a dark floor and one mint cube. kind 0: the letter C of the icon, 1: the whole word, level."""
    s=reset(); floor(mat("floor","#0a0c12",.5,spec=.12)); s.world.node_tree.nodes["Background"].inputs[0].default_value=lin("#7f95c8")
    st=mat("b","#c3cad8",.34,.9); area((0,9,8),(0,.4,0),6 if kind else 4.4,1500 if kind else 900,"#eaeeff",3.4); area((-7,-5,7),(0,0,.3),4,230 if kind else 150,"#e6ebff"); area((8,-2,4),(.5,0,.3),3,120 if kind else 70,"#a9bcff")
    for i,k in enumerate("CRYP" if kind else "C"):
        g,(cx,cy),size=W[k]; x=(i-1.5)*2.5 if kind else 0; solid(g,.6,.10,st,.05,at=(x,0))
        if k=="C": cube(size,(x+cx,cy,.10+size/2+.02),glow("gC","#1fd894","#a8ffe0",half=size/2,cast=6),.07)
    camera(0 if kind else -13,el,dist,(0,-.05,.2),85,0 if kind else 7); render(path,w,int(w*ratio),sm,bloom=.55,exposure=-.15)
if __name__=="__main__":
    a,w,sm,p=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),os.path.abspath(sys.argv[4]); dict(word=word,icon=icon,core=core,level=level,quiet=quiet)[a](p,w,sm,*map(float,sys.argv[5:]))
