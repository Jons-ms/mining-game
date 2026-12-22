# Ink sketches with watercolour washes on a transparent sheet.
from mat import *
INK='#2a1a10'
class Sheet:
    def __init__(s,w,h,seed=1): s.w,s.h=w,h; s.A=Art(w,h); s.r=np.random.default_rng(seed); s.n=seed*100
    def m(s,d): return mask(s.w,s.h,d)
    # ---- wash ----
    def wash(s,m,color,k=.62,amp=9,edge_=.5):
        s.n+=3; w,h=s.w,s.h; m=wobble(m if m.ndim else m,amp,46,s.n); m=blur(m,1.6); v=noise(w,h,70,4,s.n+1); g=noise(w,h,9,2,s.n+2)
        rim=np.clip(m-blur(m,9),0,1)*edge_*2.2; a=np.clip(m*(.42+.75*v)*(.86+.28*g)+rim*m,0,1)*k; paint(s.A,a,color)
    def washp(s,pts,color,k=.62,amp=9): s.wash(s.m(lambda c:(s.poly(c,pts),c.fill())),color,k,amp)
    def poly(s,c,pts): c.move_to(*pts[0]); [c.line_to(*p) for p in pts[1:]]; c.close_path()
    # ---- pen ----
    def pen(s,pts,w=3.2,amp=1.7,double=.35,color=INK,k=.93,taper=True):
        pts=np.array(pts,float); d=np.r_[0,np.cumsum(np.hypot(*np.diff(pts,axis=0).T))]
        if d[-1]<2: return
        def one(off,ww):
            n=max(3,int(d[-1]/5)); t=np.linspace(0,d[-1],n); x=np.interp(t,d,pts[:,0]); y=np.interp(t,d,pts[:,1])
            def sm(q): q=s.r.normal(size=max(4,n//7+3)); return np.interp(np.linspace(0,1,n),np.linspace(0,1,len(q)),q)
            x=x+sm(0)*amp+off[0]; y=y+sm(0)*amp+off[1]; pw=np.clip(.82+sm(0)*.24,.35,1.45)*ww
            if taper: e=np.minimum(np.arange(n),np.arange(n)[::-1])/3.; pw=pw*np.clip(.35+e*.3,0,1)
            def draw(c):
                for i in range(n-1): c.set_line_width(max(.7,pw[i])); c.move_to(x[i],y[i]); c.line_to(x[i+1],y[i+1]); c.stroke()
            paint(s.A,s.m(draw)*(.86+.14*s.r.random()),color,k)
        one((0,0),w)
        if s.r.random()<double: one(s.r.normal(size=2)*1.7,w*.5)
    def line(s,x1,y1,x2,y2,w=3.2,**k): s.pen([(x1,y1),(x2,y2)],w,**k)
    def shape(s,pts,w=3.2,close=True,over_=5,**k):     # every side is its own stroke and runs a little past the corner
        q=list(pts)+([pts[0]] if close else [])
        for a,b in zip(q,q[1:]):
            L_=math.hypot(b[0]-a[0],b[1]-a[1]) or 1; ux,uy=(b[0]-a[0])/L_,(b[1]-a[1])/L_; o=over_ if L_>40 else 0
            s.line(a[0]-ux*o,a[1]-uy*o,b[0]+ux*o,b[1]+uy*o,w,**k)
    def rect(s,x,y,w,h,lw=3.2,**k): s.shape([(x,y),(x+w,y),(x+w,y+h),(x,y+h)],lw,**k)
    def arc(s,x,y,rx,ry=None,a=0,b=360,w=3.2,rot=0,**k):
        ry=ry or rx; t=np.radians(np.linspace(a,b,max(8,int(abs(b-a)/360*max(rx,ry)*1.2)))); X,Y=rx*np.cos(t),ry*np.sin(t); q=math.radians(rot); s.pen(np.c_[x+X*math.cos(q)-Y*math.sin(q),y+X*math.sin(q)+Y*math.cos(q)],w,**k)
    def bez(s,p,w=3.2,**k): t=np.linspace(0,1,40)[:,None]; p=np.array(p,float); s.pen((1-t)**3*p[0]+3*(1-t)**2*t*p[1]+3*(1-t)*t*t*p[2]+t**3*p[3],w,**k)
    def hatch(s,m,ang=45,gap=11,w=1.7,k=.75,color=INK):
        a=math.radians(ang); R_=math.hypot(s.w,s.h)/2; cx,cy=s.w/2,s.h/2; ys,xs=np.where(m>.5)
        if len(xs)==0: return
        def draw(c):
            o=-R_
            while o<R_:
                j=s.r.normal()*1.6; x0=cx-math.sin(a)*(o+j)-math.cos(a)*R_; y0=cy+math.cos(a)*(o+j)-math.sin(a)*R_; x1=x0+2*R_*math.cos(a)+s.r.normal()*8; y1=y0+2*R_*math.sin(a)+s.r.normal()*8
                c.set_line_width(w*(.7+.6*s.r.random())); c.move_to(x0,y0); c.line_to(x1,y1); c.stroke(); o+=gap
        brk=np.clip(noise(s.w,s.h,40,2,s.n+7)*2.4-.35,0,1); s.n+=1; paint(s.A,wobble(s.m(draw),1.4,30,s.n)*m*brk,color,k)
    def hpoly(s,pts,*a,**k): s.hatch(s.m(lambda c:(s.poly(c,pts),c.fill())),*a,**k)
    def text(s,x,y,t,size=52,color=INK,font='ArtCaveatBold',anchor=0,rot=0,k=.95):
        def d(c):
            c.select_font_face(font); c.set_font_size(size); e=c.text_extents(t); c.translate(x,y); c.rotate(math.radians(rot)); c.move_to(-e[0]-e[2]*anchor,0); c.show_text(t)
        paint(s.A,wobble(s.m(d),.7,18,s.n+9),color,k)
    def arrow(s,p,w=2.8,color=INK,head=17):
        s.bez(p,w,color=color,double=0); (x2,y2),(x1,y1)=p[3],p[2]; a=math.atan2(y2-y1,x2-x1)
        for o in (2.55,-2.55): s.line(x2,y2,x2+head*math.cos(a+o),y2+head*math.sin(a+o),w,color=color,double=0)
    def specks(s,m,n,color=INK,r=(1,3)):
        ys,xs=np.where(m>.5); i=s.r.integers(0,len(xs),n); paint(s.A,s.m(lambda c:[(c.new_sub_path(),c.arc(xs[j],ys[j],s.r.uniform(*r),0,7),c.fill()) for j in i]),color,.6)
    def save(s,path,scale=1): save(s.A,path,scale)
