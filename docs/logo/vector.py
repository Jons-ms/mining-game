"""Vector sketches: 1 = turbine C, 3 = chip, 4 = block. Writes SVG icons (1024 x 1024, full square) and horizontal logos."""
from letters import *
import math, os
os.makedirs("out",exist_ok=True)
INK="#f1f4fb"
def icon(n,defs,bg,mark,s,dx=0,dy=0):
    open(f"out/{n}-icon.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><defs>{defs}</defs><rect width="1024" height="1024" fill="{bg}"/><g transform="translate({512+dx} {512+dy}) scale({s})">{mark}</g></svg>')
def logo(n,defs,mark,ws,x1,ink=INK,x0=-100,kind="logo"):
    pad=6; W=x1-x0+2*pad
    body=mark+"".join(pth(x,ink) for x in ws)
    open(f"out/{n}-{kind}.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0-pad} {-100-pad} {W:.1f} {200+2*pad}" width="{W*4:.0f}" height="{(200+2*pad)*4}"><defs>{defs}</defs>{body}</svg>')
def radial(i,c,a,b,r=.75): return f'<radialGradient id="{i}" cx="{c[0]}" cy="{c[1]}" r="{r}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></radialGradient>'
# 1
bl=turbine(slots=8,missing=2,sweep=48,r=43,gap=6.5,rot=-5)
d1="";m1=""
for i,x in enumerate(bl):
    a=-5+45+i*45+22.5; p=lambda t:(72*math.cos(math.radians(t)),72*math.sin(math.radians(t)))
    (xa,ya),(xb,yb)=p(a-24),p(a+24)
    d1+=f'<linearGradient id="b{i}" gradientUnits="userSpaceOnUse" x1="{xa:.1f}" y1="{ya:.1f}" x2="{xb:.1f}" y2="{yb:.1f}"><stop offset="0" stop-color="#b4ffdd"/><stop offset=".45" stop-color="#80f0bd"/><stop offset="1" stop-color="#4fcf98"/></linearGradient>'
    m1+=pth(x,f"url(#b{i})")
icon(1,d1+radial("bg",(.42,.36),"#2b1d68","#0c0822"),"url(#bg)",m1,3.65,18)
L=letters(42,"round"); L={k:(rnd(v,2.4) if v is not None else None) for k,v in L.items()}
w,x1=setword(L,"RYP",102,22,K); logo(1,d1,m1,w,x1)
DK="#17113a"
logo(1,d1.replace("#b4ffdd","#4fd79f").replace("#80f0bd","#27b27d").replace("#4fcf98","#137a55"),m1,w,x1,DK,kind="light")
# 3
V="#8b6cff"; body=cham(-78,-78,78,78,16,16); pins=[]; tr=[]
for c in (-45,-15,15,45):
    pins+=[box(c-7,-100,c+7,-84),box(c-7,84,c+7,100),box(-100,c-7,-84,c+7),box(84,c-7,100,c+7)]
    tr+=[box(c-2.5,-200,c+2.5,-106),box(c-2.5,106,c+2.5,200),box(-200,c-2.5,-106,c+2.5),box(106,c-2.5,200,c+2.5)]
cc=cham(-47,-47,47,47,13,13); cl=cc.difference(inset(cc,25)).difference(box(20,-13,60,13))
d3='<linearGradient id="v" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a48bff"/><stop offset="1" stop-color="#6a48e6"/></linearGradient>'
m3=pth(body,"url(#v)")+"".join(pth(p,"#c9c0ee") for p in pins)+pth(cl,"#ffffff")
icon(3,d3+radial("bg",(.5,.5),"#211a4e","#0c0822"),"url(#bg)","".join(pth(p,"#4b3a9a") for p in tr)+m3,3.15)
L=letters(38,"ch",20,20,h=118); w,x1=setword(L,"CRYP",134,24,K); logo(3,d3,m3,w,x1); logo(3,d3,m3.replace('#c9c0ee','#6a48e6'),w,x1,DK,kind='light')
# 4
def hp(r,k): a=math.radians(-90+60*k); return (r*math.cos(a),r*math.sin(a))
cols={0:"#c9ffe6",5:"#80f0bd",4:"#4bd09a",3:"#2fa87c",2:"#23896a"}
m4="".join(pth(Polygon([hp(100,k),hp(100,k+1),hp(54,k+1),hp(54,k)]),cols[k],f'stroke="{cols[k]}" stroke-width=".4"') for k in (5,4,3,2,0))
C=25; O=(0,0)
m4+=pth(Polygon([hp(C,5),hp(C,0),hp(C,1),O]),"#ffe9a8")+pth(Polygon([hp(C,5),O,hp(C,3),hp(C,4)]),"#fbbf24")+pth(Polygon([hp(C,1),hp(C,2),hp(C,3),O]),"#cf8f14")
icon(4,radial("bg",(.4,.3),"#11493c","#05130f",.85),"url(#bg)",m4,3.6)
L=letters(41,"ch",34,19.6,h=122); w,x1=setword(L,"RYP",110,22,K); logo(4,"",m4,w,x1,x0=-87)
for a,b in (("#23896a","#125240"),("#2fa87c","#1a7257"),("#4bd09a","#2a9a72"),("#80f0bd","#45c893"),("#c9ffe6","#80e6b8")): m4=m4.replace(a,b)
logo(4,"",m4,w,x1,"#0b2a22",x0=-87,kind="light")
