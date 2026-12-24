"""Pixel sketches: 2 = graphics card with a C fan, 5 = neon sign over the water. Drawn on a small grid, enlarged without smoothing."""
import numpy as np, math
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_cdt
def hx(h): h=h.lstrip('#'); return np.array([int(h[i:i+2],16) for i in (0,2,4)],float)
def mix(a,b,t): return a+(b-a)*t
def save(a,name,k):
    im=Image.fromarray(np.clip(a,0,255).astype('uint8')); im.resize((im.width*k,im.height*k),0).save(name); return im

# ------------------------------------------------ pixel letters, cap height 30, stroke 7
def letter(ch):
    H=30; W=23 if ch=="Y" else 22; m=np.zeros((H,W),bool)
    def r(x0,y0,x1,y1): m[y0:y1,x0:x1]=True
    if ch=="C":
        r(0,0,7,30); r(0,0,22,7); r(0,23,22,30); r(15,7,22,10); r(15,20,22,23)
        cor=[("tl",0,0),("bl",0,29),("tr",21,0),("br",21,29)]
    if ch in"PR":
        r(0,0,7,30); r(0,0,22,7); r(15,0,22,18); r(0,11,22,18); cor=[("tr",21,0),("br",21,17)]
        if ch=="R":
            m[17,19:]=False
            for y in range(18,30):
                x=9+int((y-18)*6/11+.5); m[y,x:min(x+8,22)]=True
            cor=[("tr",21,0),("br",21,17)]
    if ch=="Y":
        for y in range(30):
            x=0 if y<6 else min(8,y-6); e=7 if y<6 or x==8 else 8
            m[y,x:x+e]=True; m[y,W-x-e:W-x]=True
        cor=[]
    for t,x,y in cor:
        for i,n in enumerate((3,2,1)):
            yy=y+i if t[0]=="t" else y-i
            for j in range(n): m[yy, x+j if t[1]=="l" else x-j]=False
    return m
def bigC(W=30,H=37,s=9,t=4):
    m=np.zeros((H,W),bool); m[:,:s]=True; m[:s]=True; m[H-s:]=True; m[s:s+t,W-s:]=True; m[H-s-t:H-s,W-s:]=True
    for i,n in enumerate((4,3,2,1)):
        for y in (i,H-1-i): m[y,:n]=False; m[y,W-n:]=False
    return m
def word(s,gap=5,pad=0):
    L=[letter(c) for c in s]; W=sum(l.shape[1] for l in L)+gap*(len(L)-1)
    m=np.zeros((30,W),bool); x=0
    for l in L: m[:,x:x+l.shape[1]]|=l; x+=l.shape[1]+gap
    return m

# ------------------------------------------------ 5. neon
TUBE=[hx("#b8237a"),hx("#ff4fa8"),hx("#ff9ccb"),hx("#fff1f8")]
TUBE5=[TUBE[0],TUBE[1],hx("#ff74b8"),hx("#ffb9da"),TUBE[3]]
def neon(bg,m,ox,oy,hor=None,refl=.62,tube=TUBE,squash=1.12):
    H,W,_=bg.shape; M=np.zeros((H,W),bool); M[oy:oy+m.shape[0],ox:ox+m.shape[1]]=m
    F=M.astype(float)
    g=np.clip(gaussian_filter(F,1.6)*.55+gaussian_filter(F,5)*.75+gaussian_filter(F,12)*.55,0,1)
    if hor: g[hor:]*=0
    out=bg+(hx("#ff3f9f")-bg)*(g*.72)[...,None]
    P=np.pad(M,1); d=distance_transform_cdt(P,metric='chessboard')[1:-1,1:-1]
    lay=np.zeros((H,W,3)); 
    for i,c in enumerate(tube): lay[d==i+1]=c
    lay[d>len(tube)]=tube[-1]
    out[M]=lay[M]
    if hor:
        rng=np.random.default_rng(4)
        src=out.copy()
        for y in range(hor+1,H):
            t=(y-hor)/(H-hor); sy=int(hor-(y-hor)*squash)
            if sy<0: continue
            sh=int(round(math.sin(y*1.15)*(.6+2.2*t)+rng.integers(-1,2)*(.4+t)))
            row=np.roll(src[sy],sh,axis=0)
            a=refl*(1-t*.75)*(0.55 if y%3==0 else 1)
            out[y]=mix(out[y],row*np.array([.92,.72,1.05]),a)
    return out
def night(H,W,hor,seed=7,sky=True,clear=None):
    rng=np.random.default_rng(seed); a=np.zeros((H,W,3))
    stops=[hx("#0a0722"),hx("#150d38"),hx("#2a1458"),hx("#4a1c6e")]
    for y in range(hor):
        t=y/(hor-1)*(len(stops)-1)
        for x in range(W):
            tt=t*3+((x+y)%2)*.45; q=min(int(tt)/3,len(stops)-1.001); i=int(q); a[y,x]=mix(stops[i],stops[i+1],q-i)
    for _ in range(int(W*.45)): 
        y,x=rng.integers(0,int(hor*.55)),rng.integers(0,W); a[y,x]=mix(a[y,x],hx("#ffffff"),rng.choice([.35,.6,.9]))
    # two rows of towers
    for lay,(col,win,lo,hi) in enumerate([("#2c1760",.0,.24,.46),("#160e3c",.16,.10,.36)]):
        x=-2
        while x<W:
            w=int(rng.integers(5,10)); cx=(x+w/2)/W
            edge=abs(cx-.5)*2; h=int(hor*(lo+(hi-lo)*(rng.random()*.5+edge*.6)))
            x0,x1=max(x,0),min(x+w,W); a[hor-h:hor,x0:x1]=hx(col); a[hor-h,x0:x1]=mix(hx(col),hx("#8b6cff"),.45)
            if win:
                for yy in range(hor-h+2,hor-1,2):
                    for xx in range(x0+1,x1-1,2):
                        if rng.random()<.34: a[yy,xx]=hx(rng.choice(["#fbbf24","#3fe0ff","#ff4fa8","#8b6cff"]))*.85
            x+=w+(1 if lay else 0)
    for y in range(hor,H): a[y]=mix(hx("#1a0f45"),hx("#080519"),(y-hor)/(H-hor))
    return a
def neon_icon():
    H=W=64; hor=49; a=night(H,W,hor); a=neon(a,bigC(),17,7,hor,.75,TUBE5,2.6); a[hor]=mix(a[hor],hx("#ff9ccb"),.55); return a
def neon_wide(W=176,H=70,hor=48):
    m=word("CRYP",6); a=night(H,W,hor,11); a=neon(a,m,(W-m.shape[1])//2,11,hor,.7,TUBE,1.9); a[hor]=mix(a[hor],hx("#ff9ccb"),.55); return a

# ------------------------------------------------ 2. card
def card(S=64,bg=True):
    c={k:hx(v) for k,v in dict(d0="#0c0822",sh0="#171039",sh1="#251b58",sh2="#372a7c",sh3="#5544ad",sh4="#8b78e6",
       m0="#0f4a38",m1="#1f9468",m2="#4fd79f",m3="#80f0bd",m4="#d8ffee",g0="#8a5206",g1="#fbbf24",g2="#fde68a",
       k0="#5d5490",k1="#a79bd6",k2="#f1eeff").items()}
    a=np.zeros((S,S,3)); yy,xx=np.mgrid[0:S,0:S]
    r=np.hypot(xx-31.5,yy-31.5)
    for lim,col in [(99,"#0c0822"),(34,"#100b2c"),(28,"#150e38"),(22,"#1b1246")]: a[r<lim]=hx(col)
    def R(x0,y0,x1,y1,col): a[y0:y1,x0:x1]=c[col]
    # contacts
    R(16,49,48,53,"sh0")
    for x in range(17,47,3): R(x,49,x+2,53,"g1"); R(x,49,x+2,50,"g0"); R(x,52,x+2,53,"g2")
    R(26,49,28,53,"sh0")
    # body
    R(10,11,58,50,"sh0"); R(11,12,57,49,"sh2"); R(11,12,57,13,"sh4"); R(11,13,57,14,"sh3"); R(11,47,57,49,"sh1"); R(56,12,57,49,"sh1"); R(11,12,12,48,"sh3")
    # fins on the top edge
    R(14,9,54,11,"sh0")
    for x in range(15,53,2): R(x,9,x+1,11,"sh3")
    # angular panels
    for i in range(10): R(12,14+i,12+(10-i),15+i,"sh3"); R(56-(10-i),46-i,56,47-i,"sh1")
    # bracket
    R(6,13,10,51,"sh0"); R(7,14,9,50,"k0"); R(7,14,8,50,"k1"); R(7,14,9,15,"k2"); R(7,19,9,25,"sh0"); R(7,28,9,34,"sh0")
    # screws
    for x,y in [(14,44),(52,15)]: R(x,y,x+2,y+2,"k0"); R(x,y,x+1,y+1,"k1")
    # fan
    fx,fy=34,30.5; X=xx+.5-fx; Y=yy+.5-fy-.0; rho=np.hypot(X,Y); th=np.degrees(np.arctan2(Y,X))
    a[rho<17.6]=c["sh1"]; a[rho<16.6]=c["d0"]
    ring=(rho<16.3)&(rho>=11.2)&(np.abs(th)>35)
    li=-(X+Y)/np.maximum(rho,1)/1.414
    for lo,k in [(-9,"m2"),(-.45,"m3")]: a[ring&(li>lo)]=c[k]
    a[ring&(rho>15.3)&(li<.25)]=c["m1"]; a[ring&(rho<12.2)&(li>-.45)]=c["m2"]; a[ring&(rho<12.2)&(li<=-.45)]=c["m1"]; a[ring&(rho>14.2)&(li>.35)]=c["m4"]
    n=7; ph=((th+rho*6.5+8)%(360/n))/(360/n); bl=(rho<10.2)&(rho>=3)
    a[bl&(ph<.62)]=c["sh3"]; a[bl&(ph<.24)]=c["sh4"]; a[bl&(ph>=.62)]=c["sh0"]
    a[rho<3.2]=c["m2"]; a[rho<2.3]=c["m3"]; a[(rho<2)&(X+Y<-.8)]=c["m4"]
    # mint light around the ring
    M=ring.astype(float); g=gaussian_filter(M,2.2)*.30; g[ring]=0
    a=a+(c["m3"]-a)*g[...,None]
    return a

def card_word(ink="#f1f4fb",shade="#a79bd6"):
    """Card + solid pixel word, transparent background."""
    a=card(); m=word("CRYP",5); W=64+4+m.shape[1]+4; o=np.zeros((64,W,4))
    yy,xx=np.mgrid[0:64,0:64]
    o[:,:64,:3]=a; box_=np.zeros((64,64),bool); box_[9:54,6:58]=True; box_[9:13,6:10]=False; box_[51:54,6:10]=False; box_[9:11,10:14]=False; box_[9:11,54:]=False; box_[50:54,10:16]=False; box_[50:54,48:]=False
    o[:,:64,3]=box_*255
    y0=16; x0=65; M=np.zeros((64,W),bool); M[y0:y0+30,x0:x0+m.shape[1]]=m
    o[M]=[*hx(ink),255]
    low=M&~np.roll(M,-1,0); o[low]=[*hx(shade),255]
    return o[7:56,4:x0+m.shape[1]+2]
def sign_flat():
    """Neon letters without glow, transparent background: for light surfaces."""
    m=np.pad(word("CRYP",6),1); d=distance_transform_cdt(m,metric="chessboard"); o=np.zeros((*m.shape,4))
    for i,c in enumerate(["#7d1452","#e0317f","#ff4fa8","#ffd3e8"]): o[d==i+1]=[*hx(c),255]
    o[d>4]=[*hx("#ffd3e8"),255]; return o
def save4(o,name,k):
    im=Image.fromarray(o.astype("uint8"),"RGBA"); im.resize((im.width*k,im.height*k),0).save(name)
if __name__=="__main__":
    import os; os.makedirs("out",exist_ok=True)
    save(card(),"out/2-icon.png",16); save(neon_icon(),"out/5-icon.png",16)
    save(neon_wide(),"out/5-logo.png",12); save4(card_word(),"out/2-logo.png",12)
    save4(card_word("#17113a","#5544ad"),"out/2-light.png",12); save4(sign_flat(),"out/5-light.png",12)
