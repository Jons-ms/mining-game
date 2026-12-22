import sys
from mat import *
W,H=900,1290
def M(d): return mask(W,H,d)
def tr(c,x,y,rot=0,s=1): c.translate(x,y); c.rotate(math.radians(rot)); c.scale(s,s)
def stroke(pts,w,curve=True):
    def d(c):
        c.set_line_width(w); c.move_to(*pts[0])
        if curve and len(pts)==4: c.curve_to(*pts[1],*pts[2],*pts[3])
        else:
            for p in pts[1:]: c.line_to(*p)
        c.stroke()
    return M(d)
def bez(p,t): a=(1-t); return tuple(a**3*p[0][i]+3*a*a*t*p[1][i]+3*a*t*t*p[2][i]+t**3*p[3][i] for i in (0,1))
def stripes(period,ang,seed=0):
    X,Y=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32)); a=math.radians(ang)
    return .5+.5*np.sin((X*math.cos(a)+Y*math.sin(a))*2*math.pi/period+noise(W,H,60,2,seed)*2)
def cord(A,p,w,color,twist=9,seed=1,sh=(4,7,5,.5)):
    m=stroke(p,w); st=stripes(twist,38,seed); piece(A,m,color,r=w*.5,amp=w*.55,tex=st,tamp=2.2,spec=.25,sp=18,ink=1.4,sh=sh,seed=seed)
def wire(A,p,w,color,seed=1,sh=(4,7,5,.5)):
    m=stroke(p,w); piece(A,m,color,r=w*.5,amp=w*.8,spec=.55,sp=40,ink=1.4,sh=sh,seed=seed)
def bead(A,p,t,color='#cbb089',bands=('#7a2f24','#2b2320','#b07a28'),L_=44,R_=10):   # a resistor on a cord
    x,y=bez(p,t); x2,y2=bez(p,min(1,t+.02)); ang=math.degrees(math.atan2(y2-y,x2-x))
    def body(c): tr(c,x,y,ang); rrect(c,-L_/2,-R_,L_*.3,2*R_,R_*.8); c.fill(); rrect(c,L_*.2,-R_,L_*.3,2*R_,R_*.8); c.fill(); rrect(c,-L_*.4,-R_*.78,L_*.8,1.56*R_,4); c.fill()
    m=M(body); col=np.broadcast_to(hexc(color),(H,W,3)).copy()
    for i,b in enumerate(bands):
        bm=M(lambda c:(tr(c,x,y,ang),c.rectangle(-L_*.24+i*L_*.17,-R_*1.2,L_*.09,R_*2.4),c.fill())); col=col*(1-bm[...,None])+hexc(b)*bm[...,None]
    piece(A,m,col,r=R_*.9,amp=R_,spec=.3,sp=30,ink=1.4,sh=(3,6,5,.5))
def sprig(c,x,y,rot,s,n=4):      # a plant made of circuit tracks
    c.save(); tr(c,x,y,rot,s); c.set_line_width(5); c.move_to(0,0); c.line_to(0,-60*n-20); c.stroke()
    for i in range(n):
        for k in (-1,1):
            y0=-28-i*58-(12 if k>0 else 0); r=1-.11*i; c.set_line_width(4); c.move_to(0,y0); c.line_to(k*24*r,y0-24*r); c.stroke()
            c.save(); c.translate(k*24*r,y0-24*r); c.rotate(math.radians(45*k)); c.scale(r,r); c.move_to(0,0); c.curve_to(-15,-16,-13,-42,0,-60); c.curve_to(13,-42,15,-16,0,0); c.set_line_width(3.6); c.stroke(); c.move_to(0,-8); c.line_to(0,-34); c.set_line_width(2.6); c.stroke(); c.arc(0,-38,4,0,7); c.fill(); c.restore()
    c.arc(0,-60*n-30,8,0,7); c.set_line_width(4); c.stroke(); c.restore()
def leaf(A,x,y,rot,ln,wd,green,seed):   # a feather cut from a circuit board
    def shape(c):
        tr(c,x,y,rot); c.move_to(0,0); c.curve_to(-wd*.7,ln*.22,-wd*.62,ln*.68,0,ln); c.curve_to(wd*.62,ln*.68,wd*.7,ln*.22,0,0); c.fill()
    def cuts(c):
        tr(c,x,y,rot); c.set_line_width(3.4)
        for i,(k,t) in enumerate([(-1,.42),(1,.55),(-1,.72)]): c.move_to(k*wd*.75,ln*(t-.02)); c.line_to(k*wd*.2,ln*(t-.1)); c.stroke()
    def veins(c):
        tr(c,x,y,rot); c.set_line_width(2.6); c.move_to(0,4); c.line_to(0,ln*.92); c.stroke(); c.set_line_width(1.8)
        for i in range(7):
            t=.16+i*.1
            for k in (-1,1):
                e=wd*.36*math.sin(math.pi*min(.98,t+.1)); c.move_to(0,ln*t); c.line_to(k*e*.55,ln*(t+.05)); c.line_to(k*e*.55,ln*(t+.085)); c.stroke(); c.arc(k*e*.55,ln*(t+.095),2.6,0,7); c.fill()
    m=wobble(np.clip(M(shape)-M(cuts),0,1),1.5,20,seed); n=noise(W,H,50,3,seed); col=hexc(green)[None,None]*(.72+.55*n[...,None])
    piece(A,m,col,r=9,amp=6,tex=n,tamp=3,spec=.12,ink=1.7,sh=(6,10,7,.55),seed=seed); v=M(veins)*m; paint(A,v,'#c79a45',.92)
def metal(A,m,color,r=7,amp=9,seed=2,sh=(4,7,6,.55),bump=None):
    n=noise(W,H,26,4,seed); col=hexc(color)[None,None]*(.62+.62*n[...,None]); piece(A,m,col,r=r,amp=amp,tex=n,tamp=2.5,spec=.55,sp=26,ink=1.8,sh=sh,bump=bump,seed=seed)
def chip(A,x,y,rot,s,core):
    def pins(c):
        tr(c,x,y,rot,s)
        for i in range(6):
            o=-42+i*16.8
            for a in range(4): c.save(); c.rotate(a*math.pi/2); rrect(c,o-4.5,-70,9,16,2); c.fill(); c.restore()
    metal(A,M(pins),'#d2a24c',r=3,amp=4,seed=11)
    body=M(lambda c:(tr(c,x,y,rot,s),rrect(c,-58,-58,116,116,9),c.fill())); n=noise(W,H,18,3,12)
    tracks=M(lambda c:(tr(c,x,y,rot,s),c.set_line_width(2.4),[ (c.move_to(k*52,o),c.line_to(k*40,o),c.line_to(k*31,o*.62),c.stroke()) for k in(-1,1) for o in(-40,-24,-8,8,24,40)]))
    piece(A,body,hexc('#2b2540')[None,None]*(.75+.5*n[...,None]),r=9,amp=10,tex=n,tamp=2,spec=.2,ink=1.8,sh=(6,10,8,.6)); paint(A,tracks,'#b98d42',.85)
    rim=M(lambda c:(tr(c,x,y,rot,s),rrect(c,-31,-31,62,62,5),c.fill())); metal(A,rim,'#b08a44',r=4,amp=6,seed=13,sh=(2,3,3,.5))
    cr=M(lambda c:(tr(c,x,y,rot,s),rrect(c,-23,-23,46,46,4),c.fill())); piece(A,cr,core,r=14,amp=9,spec=.6,sp=16,amb=.75,ink=1.3,sh=None); glow(A,cr,core,13,.34)
def vial(A,x,y,rot,s,liquid):
    T=lambda c:tr(c,x,y,rot,s)
    glass=M(lambda c:(T(c),rrect(c,-25,0,50,150,24),c.fill())); inner=M(lambda c:(T(c),rrect(c,-19,8,38,136,19),c.fill())); lq=M(lambda c:(T(c),rrect(c,-19,8,38,136,19),c.clip(),c.rectangle(-30,58,60,120),c.fill()))
    shadow(A,glass,6,10,8,.55); paint(A,glass,'#a9b9b4',.42); n=noise(W,H,22,3,31); piece(A,lq,hexc(liquid)[None,None]*(.6+.8*n[...,None]),r=16,amp=9,spec=.3,amb=.7,ink=0,sh=None)
    top=M(lambda c:(T(c),c.save(),c.translate(0,58),c.scale(19,5),c.arc(0,0,1,0,7),c.restore(),c.fill())); paint(A,top,'#e8fff8',.45)
    bub=M(lambda c:(T(c),[(c.new_sub_path(),c.arc(bx,by,br,0,7),c.fill()) for bx,by,br in((-6,84,4),(7,104,3),(-3,122,2.6),(9,76,2.4))])); paint(A,bub,'#ffffff',.5)
    hl=M(lambda c:(T(c),c.set_line_width(5),c.move_to(-15,24),c.line_to(-15,118),c.stroke())); paint(A,blur(hl,1.2),'#ffffff',.55); edge(A,glass,1.8); glow(A,lq,liquid,16,.32)
    neck=M(lambda c:(T(c),rrect(c,-17,-14,34,20,5),c.fill())); metal(A,neck,'#b08a44',r=5,amp=6,seed=33)
    cork=M(lambda c:(T(c),c.move_to(-13,-36),c.line_to(13,-36),c.line_to(15,-12),c.line_to(-15,-12),c.close_path(),c.fill())); piece(A,cork,'#a8794a',r=6,amp=6,tex=noise(W,H,7,2,34),tamp=3,ink=1.6,sh=(2,4,4,.4))
def medal(A,x,y,R_,glyph):
    disc=M(lambda c:(c.arc(x,y,R_,0,7),c.fill())); ring=M(lambda c:(c.set_line_width(5),c.arc(x,y,R_-9,0,7),c.stroke())); g=M(lambda c:(tr(c,x,y,0,R_/52),glyph(c)))
    metal(A,disc,'#a9773f',r=9,amp=11,seed=41,sh=(6,10,7,.6),bump=blur(ring,1)*5+blur(g,1)*7); paint(A,g,'#4a2c14',.55); paint(A,ring,'#4a2c14',.3)
    loop=M(lambda c:(c.set_line_width(5),c.arc(x,y-R_-8,9,0,7),c.stroke())); metal(A,loop,'#a9773f',r=3,amp=4,seed=42)
def g_chip(c):
    c.set_line_width(4.5); rrect(c,-15,-15,30,30,3); c.stroke(); c.rectangle(-6,-6,12,12); c.fill()
    for a in range(4):
        c.save(); c.rotate(a*math.pi/2)
        for o in(-8,0,8): c.move_to(o,-15); c.line_to(o,-25); c.stroke()
        c.restore()
def g_gear(c):
    c.set_line_width(5); c.arc(0,0,15,0,7); c.stroke(); c.arc(0,0,5,0,7); c.fill()
    for a in range(8): c.save(); c.rotate(a*math.pi/4); c.move_to(0,-17); c.line_to(0,-26); c.stroke(); c.restore()
def g_flask(c):
    c.set_line_width(3.4); c.move_to(-7,-34); c.line_to(-7,-12); c.curve_to(-10,-4,-28,6,-26,24); c.curve_to(-24,36,24,36,26,24); c.curve_to(28,6,10,-4,7,-12); c.line_to(7,-34); c.stroke(); c.move_to(-11,-35); c.line_to(11,-35); c.stroke()
    c.move_to(-24,14); c.curve_to(-10,8,8,20,24,13); c.stroke()
    for x,y,r in((-8,22,2.6),(4,24,2),(12,20,2.6)): c.new_sub_path(); c.arc(x,y,r,0,7); c.fill()
def leather(color,seed,wear=.5):
    g=cells(W,H,5,seed); n=noise(W,H,190,5,seed+1); f=noise(W,H,16,3,seed+2); big=noise(W,H,90,3,seed+3); c=hexc(color)[None,None]
    fold=np.abs(noise(W,H,210,3,seed+4)-.5); fold=np.clip(1-fold/.02,0,1)*np.clip(noise(W,H,150,2,seed+6)*2.6-1.15,0,1)   # thin old creases
    grey=c.mean(); aged=c*(1-.25*n[...,None])+grey*.25*n[...,None]
    col=aged*(.36+.92*n[...,None])*(.88+.24*f[...,None])*(1-.28*fold[...,None]); return col,g*.32+f*.5+big*2.6-fold*.9
def book(kind,flat=False):
    A=Art(W,H); g=kind=='guide'
    main,dark,strapc=('#412a40','#241627','#583623') if not g else ('#1d423f','#0f2624','#4c2f20')
    X0,Y0,X1,Y1=78,62,752,1126
    back=wobble(M(lambda c:(rrect(c,X0+8,Y0+16,X1-X0+62,Y1-Y0+46,20),c.fill())),2,60,1); col,tex=leather(dark,3); piece(A,back,col,r=12,amp=12,tex=tex,tamp=5,ink=2.4,sh=(10,18,16,.55),cast=True)
    # paper tabs
    tabs=[('#8f7a55',210,70),('#6d4334',330,54),('#a08d64',760,64),('#465f5a',860,50),('#80643a',980,60)] if not g else [('#a08d64',200,56),('#6d4334',282,56),('#465f5a',364,56),('#80643a',620,56),('#5d4d69',702,56),('#a08d64',900,56),('#6d4334',980,48)]
    for i,(tc,ty,th) in enumerate(tabs):
        ln=30+(i*37%23); m=wobble(M(lambda c:(rrect(c,X1-20,ty,82+ln,th,6),c.fill())),2,14,50+i); n=noise(W,H,30,3,60+i); piece(A,m,hexc(tc)[None,None]*(.72+.5*n[...,None]),r=3,amp=2,tex=n,tamp=2,spec=.03,ink=1.6,sh=(3,5,4,.45),seed=60+i)
    for i,(tx,tw,tc) in enumerate([(300,60,'#a08d64'),(560,46,'#6d4334')]):
        m=wobble(M(lambda c:(rrect(c,tx,Y1-10,tw,78+i*14,5),c.fill())),2,14,80+i); n=noise(W,H,30,3,81+i); piece(A,m,hexc(tc)[None,None]*(.72+.5*n[...,None]),r=3,amp=2,tex=n,tamp=2,spec=.03,ink=1.6,sh=(3,5,4,.45))
    # the block of pages
    Xg,Yg=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32))
    pages=wobble(M(lambda c:(rrect(c,X0+30,Y0+12,X1-X0+14,Y1-Y0+24,8),c.fill())),3.2,16,9); ln=np.where(Xg-X1>(Yg-Y1),Xg,Yg); s=.5+.5*np.sin(ln*1.5+noise(W,H,120,2,10)*9); n=noise(W,H,60,4,11)
    piece(A,pages,hexc('#c3a873')[None,None]*(.5+.42*s[...,None]+.26*n[...,None]),r=4,amp=3,tex=s,tamp=1.5,spec=.02,ink=1.8,sh=(4,8,8,.55))
    if flat: A=Art(W,H)
    # front cover
    front=wobble(M(lambda c:(rrect(c,X0,Y0,X1-X0,Y1-Y0,22),c.fill())),2,70,2); col,tex=leather(main,20)
    d=cv2.distanceTransform((front>.5).astype(np.uint8),cv2.DIST_L2,5); wear=np.clip(1-d/46,0,1)*np.clip(noise(W,H,26,4,21)*2.2-.9,0,1)+np.clip(noise(W,H,120,5,22)*2.6-1.95,0,1)*.7
    col=col*(1-wear[...,None]*.6)+hexc('#b08a63')*wear[...,None]*.6*(.6 if not g else .55)
    crease=-14*blur(M(lambda c:(c.set_line_width(12),c.move_to(168,Y0),c.line_to(168,Y1),c.stroke())),5)
    ribs=sum(blur(M(lambda c:(c.set_line_width(20),c.move_to(X0,yy),c.line_to(158,yy),c.stroke())),5)*16 for yy in (170,330,840,1000))
    stamp=M(lambda c:(sprig(c,630,1070,16,.95,4)) if not g else (sprig(c,470,470,0,.001,1),[(c.save(),tr(c,462,170,0,1.9),g_flask(c),c.restore())]))
    piece(A,front,col,r=16,amp=16,tex=tex,tamp=2.6,spec=.13,sp=14,ink=2.6,sh=(8,12,9,.6),bump=crease+ribs-blur(stamp,1.2)*6)
    A.rgb*=1-(blur(M(lambda c:(c.rectangle(164,Y0,9,Y1-Y0),c.fill())),4)*.55)[...,None]
    wearg=np.clip(noise(W,H,16,4,23)*1.7,0,1); paint(A,stamp*wearg*front,'#d9b36a',.9)
    # stitches
    def st(c):
        c.set_line_width(4.6); c.set_dash([15,11]); rrect(c,X0+20,Y0+20,X1-X0-40,Y1-Y0-40,12); c.stroke()
    stm=M(st); shadow(A,stm,2,3,2,.7); piece(A,stm,'#c8a26a',r=2.4,amp=3,spec=.1,ink=0,sh=None)
    if g:   # metal corners
        for cx,cy,rx,ry in ((X1,Y0,-1,1),(X1,Y1,-1,-1)):
            m=M(lambda c:(c.move_to(cx-rx*4,cy-ry*4),c.line_to(cx+rx*120,cy-ry*4),c.curve_to(cx+rx*92,cy+ry*30,cx+rx*30,cy+ry*92,cx-rx*4,cy+ry*120),c.close_path(),c.fill())); riv=sum(blur(M(lambda c:(c.arc(cx+rx*a,cy+ry*b,6,0,7),c.fill())),1.5)*9 for a,b in((22,22),(74,14),(14,74)))
            metal(A,m,'#a87f45',r=8,amp=9,seed=70,bump=riv)
    # title
    def title(c):
        c.select_font_face('ArtKurale'); size=104 if g else 92; c.set_font_size(size); t='Довідник' if g else 'Знайомство'; e=c.text_extents(t); c.move_to(462-e[2]/2-e[0],262 if not g else 352); c.show_text(t)
        c.select_font_face('ArtMarck'); c.set_font_size(46); t='книга друга' if g else 'книга перша'; e=c.text_extents(t); c.move_to(462-e[2]/2-e[0],(262 if not g else 352)+72); c.show_text(t)
    tm=M(title); sh=np.clip(cv2.warpAffine(tm,np.float32([[1,0,-1.6],[0,1,-2.2]]),(W,H))-tm,0,1); paint(A,sh,'#0a0508',.75); lo=np.clip(cv2.warpAffine(tm,np.float32([[1,0,1.6],[0,1,2]]),(W,H))-tm,0,1); paint(A,lo,'#b99bb4' if not g else '#8fb9b6',.35)
    gold=hexc('#e6bd6c')[None,None]*(.72+.5*noise(W,H,30,4,24)[...,None]); over(A,gold.astype(np.float32),tm*np.clip(noise(W,H,9,3,25)*2.6+.15,0,1))
    # straps
    def strap(y,h,tilt,seed,x0=X0-10,x1=X1+66):
        m=wobble(M(lambda c:(c.move_to(x0,y+tilt),c.line_to(x1,y-tilt),c.line_to(x1,y-tilt+h),c.line_to(x0,y+tilt+h),c.close_path(),c.fill())),2,40,seed); col,tex=leather(strapc,seed); piece(A,m,col,r=9,amp=11,tex=tex,tamp=2.2,spec=.12,ink=2.2,sh=(5,11,9,.65),seed=seed)
        def sts(c):
            c.set_line_width(3.6); c.set_dash([11,9])
            for o in (11,h-11): c.move_to(x0+12,y+tilt+o); c.line_to(x1-12,y-tilt+o); c.stroke()
        s=M(sts); shadow(A,s,1,2,1.5,.6); piece(A,s,'#b98f5c',r=2,amp=2.5,spec=.08,ink=0,sh=None)
        holes=M(lambda c:[(c.new_sub_path(),c.arc(x1-60-i*46,y-tilt+h/2+ (60+i*46)*2*tilt/(x1-x0),6.5,0,7),c.fill()) for i in range(4)]); paint(A,holes,'#120a08',.95)
    def ring(x,y,R_,w=13,color='#b98a4a'):
        m=M(lambda c:(c.set_line_width(w),c.arc(x,y,R_,0,7),c.stroke())); metal(A,m,color,r=w/2,amp=w*.8,seed=90,sh=(5,9,7,.65))
    if not g:
        cx,cy=330,560
        cord(A,[(70,430),(260,470),(520,640),(822,610)],15,'#8a5a34',10,2)
        wire(A,[(66,720),(240,620),(560,520),(826,470)],9,'#1f7f87',3); wire(A,[(66,738),(260,640),(540,548),(826,500)],8,'#8c2f5f',4)
        strap(520,84,9,30); ring(cx,cy,48)
        cord(A,[(66,520),(200,560),(300,585),(330,606)],12,'#a8713c',9,5)
        # what hangs from the ring
        for x,y,r,l,w,cc,s in ((318,640,24,300,86,'#24573f',101),(352,644,-20,330,92,'#2f6b4a',102),(330,650,4,380,96,'#1d4a39',103),(300,650,40,220,70,'#3a6f45',104),(372,650,-40,210,66,'#2a5a3c',105)): leaf(A,x,y,r,l,w,cc,s)
        a=[(322,604),(300,660),(262,700),(232,742)]; b=[(338,606),(350,680),(300,760),(318,850)]; d=[(346,602),(400,660),(430,700),(436,742)]; e=[(352,598),(470,650),(500,760),(508,880)]
        cord(A,a,8,'#c08a4c',7,6); cord(A,d,8,'#8c2f5f',7,8); wire(A,e,6,'#c77f3c',9); bead(A,e,.55); bead(A,e,.9,'#86a7a4',('#2b2320','#b07a28','#7a2f24'))
        medal(A,226,812,54,g_chip); vial(A,438,786,-7,1.18,'#22d3c5'); cord(A,b,9,'#a8713c',8,7); bead(A,b,.45); chip(A,322,938,-7,1.12,'#ff4fa8')
    else:
        strap(500,74,6,30); strap(800,74,-6,32)
        for sy,cc in ((537,1),(837,2)):
            fr=M(lambda c:(c.set_line_width(12),rrect(c,560,sy-56,92,112,14),c.stroke())); metal(A,fr,'#b98a4a',r=6,amp=9,seed=91+cc); pin=M(lambda c:(c.set_line_width(9),c.move_to(566,sy),c.line_to(650,sy+3),c.stroke())); metal(A,pin,'#c79a55',r=4,amp=6,seed=93+cc)
        wire(A,[(70,610),(260,700),(500,640),(822,740)],9,'#c77f3c',3); cord(A,[(70,700),(300,640),(540,720),(824,660)],12,'#6d4a33',9,2)
        ring(300,672,34,11); leaf(A,300,706,14,230,72,'#24573f',111); leaf(A,306,706,-14,250,74,'#2f6b4a',112)
        a=[(292,704),(280,760),(262,800),(256,836)]; b=[(306,706),(330,770),(350,800),(352,838)]; cord(A,a,8,'#c08a4c',7,6); cord(A,b,8,'#1f7f87',7,7); bead(A,a,.5); medal(A,254,902,50,g_gear); chip(A,362,920,8,.86,'#3fe0ff')
    return A
if __name__=='__main__':
    for k in sys.argv[1:] or ('start','guide'):
        F=book(k,True); F.rgb=F.rgb[66:1122,82:748]; F.a=F.a[66:1122,82:748]; save(F,f'flat_{k}.png')
        A=book(k); save(A,f'out_{k}.png')
        bg=np.full((H,W,3),(.055,.03,.1),np.float32); a=np.clip(A.a,0,1)[...,None]; cv2.imwrite(f'prev_{k}.png',(np.clip(A.rgb+bg*(1-a),0,1)[...,::-1]*255).astype(np.uint8))
