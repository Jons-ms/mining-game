from ink import *
from cover import leather, leaf, M, W, H
def page(seed,out):
    w,h=760,1500; n1=noise(w,h,420,5,seed); n2=noise(w,h,60,5,seed+1); n3=noise(w,h,5,2,seed+2); fib=noise(w,h,26,3,seed+3,ax=7)
    base=np.array([.95,.865,.69],np.float32)*(.86+.22*n1[...,None])*(.93+.13*n2[...,None])*(.965+.06*n3[...,None])*(.975+.05*fib[...,None])
    m=np.zeros((h,w),np.float32); m[10:h-10,0:w-12]=1; m=wobble(m,9,34,seed+4); m=wobble(m,3.5,9,seed+6); d=cv2.distanceTransform((m>.5).astype(np.uint8),cv2.DIST_L2,5)
    burn=np.exp(-d/26)*(.55+.7*n2)+np.exp(-d/90)*.35; base*=1-np.clip(burn,0,1)[...,None]*np.array([.38,.52,.68],np.float32)
    r=np.random.default_rng(seed); X,Y=np.meshgrid(np.arange(w,dtype=np.float32),np.arange(h,dtype=np.float32))
    for i in range(3):       # stains with a dark rim
        cx,cy,R_=r.uniform(80,w-60),r.uniform(80,h-80),r.uniform(60,170); q=np.hypot(X-cx,(Y-cy)*r.uniform(.8,1.3))+(n2-.5)*110; st=1/(1+np.exp((q-R_)/7)); rim=np.exp(-((q-R_)/9)**2); base*=1-(st*.07+rim*.13)[...,None]*np.array([.6,.9,1.2],np.float32)
    cx,cy=(w-150,h-250) if seed%2 else (170,210); q=np.hypot(X-cx,Y-cy)+(n2-.5)*9; ring=np.exp(-((q-108)/5.5)**2)*np.clip(n1*1.5-.05,0,1); base*=1-ring[...,None]*np.array([.22,.34,.44],np.float32)   # a cup stood here
    sp=mask(w,h,lambda c:[(c.new_sub_path(),c.arc(r.uniform(0,w),r.uniform(0,h),r.uniform(.6,2.6),0,7),c.fill()) for _ in range(150)]); base*=1-sp[...,None]*.42
    d2,_=light(n3*1.2+fib*2.4+n2*3,1.0); base*=(.86+.15*d2/L[2])[...,None]; gut=np.exp(-X/70)*.55; base*=1-gut[...,None]*np.array([.75,.85,.95],np.float32)
    A=Art(w,h); over(A,np.clip(base,0,1),m); save(A,out)
def tape(out,seed,w=230,h=74):
    A=Art(w,h); m=np.zeros((h,w),np.float32); m[8:h-8,10:w-10]=1; m=wobble(m,5,7,seed)*1; n=noise(w,h,30,4,seed); c=hexc('#cdb374')[None,None]*(.78+.4*n[...,None]); over(A,np.clip(c,0,1),m*(.66+.2*noise(w,h,12,2,seed+1))); edge(A,m,.9,'#8a6f3c',seed); save(A,out)
def back(out,color,seed):
    import cover; w0,h0=cover.W,cover.H; cover.W,cover.H=760,1500
    col,tex=leather(color,seed); d,s=light(tex*2.6); rgb=np.clip(col*(.5+.95*d[...,None]),0,1); st=mask(760,1500,lambda c:(c.set_line_width(5),c.set_dash([17,12]),rrect(c,15,15,730,1470,20),c.stroke())); sh=np.roll(st,(3,2),(0,1)); rgb=rgb*(1-sh[...,None]*.6); rgb=rgb*(1-st[...,None])+hexc('#c29a63')*st[...,None]; cv2.imwrite(out,(rgb[...,::-1]*255).astype(np.uint8)); cover.W,cover.H=w0,h0
def table(out):
    w,h=800,1500; n=noise(w,h,46,5,3,ax=.12); g=noise(w,h,9,3,5,ax=.05); X,Y=np.meshgrid(np.arange(w),np.arange(h)); k=(X//200); tone=np.array([.86,1.04,.92,1.0])[k%4].astype(np.float32); seam=np.exp(-((X%200)-1.5)**2/5.)
    c=np.array([.20,.115,.105],np.float32)*((.45+.7*n+.35*g)*tone)[...,None]; c*=1-seam[...,None]*.85; v=np.hypot((X-w/2)/w,(Y-h*.46)/h*1.1); c*=np.clip(1.35-v*1.7,.12,1.3)[...,None]; c+=np.exp(-((X-w*.5)**2/90000+(Y-h*.47)**2/160000))[...,None]*np.array([.075,.03,.085],np.float32); cv2.imwrite(out,(np.clip(c,0,1)[...,::-1]*255).astype(np.uint8))
page(11,'page_a.png'); page(24,'page_b.png'); tape('tape_a.png',3); tape('tape_b.png',8); back('back_start.png','#3a2438',20); back('back_guide.png','#1a3a37',24); table('table.png')
A=Art(W,H); leaf(A,200,60,0,420,150,'#3f7048',131); A.rgb=A.rgb[40:500,100:300]; A.a=A.a[40:500,100:300]; save(A,'leaf.png')
