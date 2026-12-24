"""Second round: six CRYP wordmarks in the language of the Jons LAB logo (flat colours, heavy letters, stencil cuts)."""
import os, io, sys, tarfile
from sten import *
OUT=sys.argv[1] if len(sys.argv)>1 else "brand"; os.makedirs(OUT,exist_ok=True)
BLACK="#000000"; T=affinity.translate; K={2:-12,3:-8}
class Mark(list):                                    # list of (shape, colour role)
    def add(self,g,c): self.append((soft(g) if self.soft else g,c)); return self
    soft=True
    def b(self): return unary_union([g for g,_ in self]).bounds
def save(m,name,colors,bg=None,icon=False,fill=.62,h=None):
    x0,y0,x1,y1=m.b(); W,Hh=x1-x0,y1-y0
    paths="".join(f'<path d="{path(g)}" fill="{colors[c]}"/>' for g,c in m)
    if icon:
        k=1024*fill/max(W,Hh); tx=512-k*(x0+x1)/2; ty=512-k*(y0+y1)/2
        s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><rect width="1024" height="1024" fill="{bg}"/><g transform="translate({tx:.2f} {ty:.2f}) scale({k:.4f})">{paths}</g></svg>'
    else: s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.2f} {y0:.2f} {W:.2f} {Hh:.2f}" width="{W*4:.0f}" height="{Hh*4:.0f}">{paths}</svg>'
    open(f"{OUT}/{name}.svg","w").write(s)
R_open=lambda W=163,h=139,rx=68,x2=None: Rfull(W,h,rx,x2).difference(box(-9,h,w+14,999))
P_top=lambda W=163,h=139,rx=68: bowlR(0,0,W,h,rx,42).union(box(0,0,w,h))
foot=lambda: box(0,H-w,w,H)

# 1 block: R loses the lower stem like the B of LAB, the foot of the P is a blue block
def m1():
    g,_=row([Cfull(),R_open(),Yfull(),unary_union([P_top(),foot()])],16,0,K); m=Mark()
    for l in g[:3]: m.add(l,"a")
    t,b=split(g[3],165); return m.add(t,"a").add(b,"b")
# 2 cut: one straight cut through the word, everything under it is blue
def m2(gap=24):
    y0,y1=139,139+gap; g,_=row([Cfull(),Rfull(),Yfull(),Pfull()],16,0,K); m=Mark()
    tops=[g[0],T(P_top(),g[1].bounds[0],0),g[2],g[3]]
    for l in tops: m.add(l.intersection(box(-9,-9,9999,y0)),"a")
    for l in g: m.add(l.intersection(box(-9,y1,9999,999)),"b")
    return m
def c2(gap=30):
    c=Cbig(); m=Mark(); y0=139
    return m.add(c.intersection(box(-9,-9,999,y0)),"a").add(c.intersection(box(-9,y0+gap,999,999)),"b")
# 3 two lines, as in the brand logo
def m3(a="b",b="a",f=None,gap=42):
    C,R,Y,Q=Cfull(226,112,47),R_open(220,139,70,226),Yfull(230,132),unary_union([P_top(226,139,70),foot()])
    g1,x1=row([C,R],20); g2=[T(Y,0,H+gap),T(Q,x1-226,H+gap)]; m=Mark()
    for l in g1: m.add(l,a)
    m.add(g2[0],b); t,bt=split(g2[1],H+gap+165); return m.add(t,b).add(bt,f or b)
# 4 letter C: its lower terminal is a separate blue block
def Cbig(W=236,s=52): return affinity.scale(bowlR(0,0,W,H,117,s,s+3),-1,1,origin=(W/2,0))
def c4():
    W,s=236,52; c=Cbig(W,s); m=Mark()
    return m.add(c.difference(box(W-2*s+4,H/2,999,999)),"a").add(box(W-s,H-s,W,H),"b")
def m4():
    W=192; c=Cfull(W,104); cc=c.difference(box(W-w-32,H/2,999,999))
    g,_=row([c,Rfull(),Yfull(),Pfull()],16,0,{1:8,2:-12,3:-8}); m=Mark().add(cc,"a").add(box(W-w,H-43,W,H),"b")
    for l in g[1:]: m.add(l,"a")
    return m
# 5 lower case, as "Jons": Inter Tight (OFL), the foot of the p is a white block
def glyph(ch,font=[None]):
    from fontTools.ttLib import TTFont
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    if font[0] is None:
        t=tarfile.open(os.environ.get("INTER_TIGHT","fonts/inter-tight.tgz")); n=next(x for x in t.getnames() if x.endswith("-latin-700-normal.woff2")); font[0]=TTFont(io.BytesIO(t.extractfile(n).read()))
    f=font[0]; gs=f.getGlyphSet(); p=DecomposingRecordingPen(gs); gs[f.getBestCmap()[ord(ch)]].draw(p); k=224/f["OS/2"].sCapHeight
    cs=[];cur=[]
    for op,a in p.value:
        if op=="moveTo": cur=[a[0]]
        elif op=="lineTo": cur.append(a[0])
        elif op=="qCurveTo":
            pts=list(a); on=[]; p0=cur[-1]
            for i,q in enumerate(pts[:-1]):
                e=pts[-1] if i==len(pts)-2 else ((q[0]+pts[i+1][0])/2,(q[1]+pts[i+1][1])/2)
                for j in range(1,17): t_=j/16; cur.append(((1-t_)**2*p0[0]+2*t_*(1-t_)*q[0]+t_*t_*e[0],(1-t_)**2*p0[1]+2*t_*(1-t_)*q[1]+t_*t_*e[1]))
                p0=e
        elif op=="curveTo":
            p0=cur[-1]; q1,q2,e=a
            for j in range(1,25): t_=j/24; u=1-t_; cur.append(tuple(u**3*p0[i]+3*u*u*t_*q1[i]+3*u*t_*t_*q2[i]+t_**3*e[i] for i in (0,1)))
        elif op in("closePath","endPath"): cs.append(Polygon([(x*k,-y*k) for x,y in cur]).buffer(0))
    cs.sort(key=lambda g:-g.area); o=cs[0]
    for c in cs[1:]: o=o.difference(c) if o.contains(c.representative_point()) else o.union(c)
    return o
def m5():
    m=Mark(); m.soft=False; C,r,y,p=[glyph(c) for c in "Cryp"]
    x=0; pos=[]
    for g,sp in ((C,11),(r,3),(y,9),(p,0)): g=T(g,x-g.bounds[0],0); pos.append(g); x=g.bounds[2]+sp
    p=pos[3]; bot=p.bounds[3]; px=p.bounds[0]; sw=p.intersection(box(-9,bot-12,9999,bot-4)).bounds; s=sw[2]-sw[0]
    for g in pos[:3]: m.add(g,"b")
    return m.add(p.difference(box(px-1,8,sw[2]+1,999)),"b").add(box(px,8+22,px+s,8+22+s),"a")

DARK=dict(a=WHITE,b=BLUE); LIGHT=dict(a=BLACK,b="#0a95ea"); INV=dict(a=BLACK,b=WHITE)
if __name__=="__main__":
    for n,(word,ic,fill) in {1:(m1(),m1(),.74),2:(m2(),c2(),.56),3:(m3(),m3(),.58),4:(m4(),c4(),.56),5:(m5(),m5(),.72)}.items():
        save(word,f"{n}-logo",DARK); save(word,f"{n}-light",LIGHT); save(ic,f"{n}-icon",DARK,BLACK,True,fill)
    # 6 the blue field: two lines in black with one white block
    m=m3("a","a","b"); save(m,"6-icon",INV,BLUE,True,.58); save(m1(),"6-logo",INV); save(m1(),"6-light",LIGHT)
