"""Social and store sizes of the owner's cube banner. The banner itself is untouched; only the dark studio floor is continued around it.
   python3 social.py banner.webp out-folder [part of a file name]"""
import sys,os,numpy as np
from PIL import Image
from scipy.optimize import least_squares
from scipy.ndimage import binary_dilation,gaussian_filter
SRC,OUT=sys.argv[1],sys.argv[2]; os.makedirs(OUT,exist_ok=True)
im=np.asarray(Image.open(SRC).convert("RGB"),"f4")[:842]; H0,W0=im.shape[:2]
WX0,WX1,WY0,WY1=150,1855,150,690                       # where the word stands in the 2000 x 850 banner
# light on the empty floor: one soft lamp above plus a constant, fitted to the pixels without letters and their glow
s=gaussian_filter(im,(4,4,0))[::8,::8]; yy,xx=np.mgrid[0:H0:8,0:W0:8]; sat=s.max(2)-s.min(2)
line=lambda x: 330-.115*(x-150)                        # the word climbs to the right
free=~binary_dilation(sat>26,iterations=9)&((yy<line(xx)-95)|(yy>line(xx)+430)|(xx<60)|(xx>1930))
def lamp(p,x,y): return np.exp(-np.abs((x-p[0])/p[1])**p[4]-np.abs((y-p[2])/p[3])**p[5])
def solve(p,ret=False):
    A=np.c_[lamp(p,xx[free],yy[free]),np.ones(free.sum())]; k=np.linalg.lstsq(A,s[free],rcond=None)[0]; return k if ret else (A@k-s[free]).ravel()/4
P=least_squares(solve,[1000,900,-60,420,2,2],bounds=([600,300,-250,150,1.2,1.2],[1400,2500,80,1500,3,3])).x; K=solve(P,True)
print("lamp",P.round(2),"error",np.abs(solve(P)*4).mean().round(2),"of 255"); K[1]=np.maximum(K[1],[4,5,9])
def cover(name,W,H,word,cx=None,cy=None):
    if len(sys.argv)>3 and sys.argv[3] not in name: return
    """word: width of the word in the result; cx, cy: its centre."""
    k=word/(WX1-WX0); cx=W/2 if cx is None else cx; cy=H/2 if cy is None else cy; x0=cx-(WX0+WX1)/2*k; y0=cy-(WY0+WY1)/2*k
    X=(np.arange(W)-x0)/k; Y=(np.arange(H)-y0)/k; floor=lamp(P,X[None],Y[:,None])[...,None]*K[0]+K[1]
    w,h=round(W0*k),round(H0*k); a=np.asarray(Image.fromarray(im.astype("uint8")).resize((w,h),Image.LANCZOS),"f4")
    xi=np.arange(W)-round(x0); yi=np.arange(H)-round(y0); f=lambda v,n: (lambda t:t*t*(3-2*t))(np.clip(v/n,0,1))
    m=(f(np.minimum(xi,w-1-xi),110*k)[None]*f(np.minimum(yi,h-1-yi),110*k)[:,None])[...,None]
    r=floor+m*(a[np.clip(yi,0,h-1)][:,np.clip(xi,0,w-1)]-floor)+np.random.default_rng(1).normal(0,.7,(H,W,1))
    Image.fromarray(np.clip(r+.5,0,255).astype("uint8")).save(f"{OUT}/{name}",**(dict(quality=90,method=6) if name.endswith("webp") else dict(quality=93,subsampling=0)))
cover("youtube-2560x1440.jpg",2560,1440,1300)          # everything important inside 1546 x 423
cover("x-1500x500.jpg",1500,500,1030,cx=905,cy=245)    # the avatar covers the lower left corner
cover("facebook-1640x624.jpg",1640,624,1080)           # phones show the middle 1110 px
cover("google-play-1024x500.jpg",1024,500,850)
cover("link-1200x630.jpg",1200,630,1010)
cover("login-1600x2000.webp",1600,2000,1300)           # login screen of the game (assets/login): one tall scene for phones and computers
cover("login-900x1125.webp",900,1125,731)
