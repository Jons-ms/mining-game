# Draws the covers of the two books of the laboratory guide into assets/lab: python3 docs/lab/book-covers/covers.py (needs Pillow).
# Every pixel here is one pixel of the drawing; the game shows them 1.5 to 3.3 times bigger.
import math, os, re, random
from PIL import Image, ImageDraw, ImageFont
D=os.path.dirname(os.path.abspath(__file__))+'/'; R=D+'../../../'; sheet=Image.open(R+'assets/lab/sprites.png').convert('RGBA')
S={m[0]:list(map(int,m[1].split(','))) for m in re.findall(r'(\w+): \[([\d, ]+)\]',open(R+'lab-numbers.js').read().split('const SPRITES')[1].split('};')[0])}
def spr(n): x,y,w,h=S[n]; return sheet.crop((x,y,x+w,y+h))
def hx(c): c=c.lstrip('#'); return tuple(int(c[i:i+2],16) for i in (0,2,4))
def mix(a,b,t): a,b=hx(a) if isinstance(a,str) else a,hx(b) if isinstance(b,str) else b; return tuple(round(p+(q-p)*t) for p,q in zip(a,b))
lum=lambda p:(.3*p[0]+.59*p[1]+.11*p[2])/255
def edges(im,color,thr=.10):
    px=im.load(); out=Image.new('RGBA',(im.width+2,im.height+2)); o=out.load(); c=hx(color)+(255,)
    g=lambda x,y:px[x,y] if 0<=x<im.width and 0<=y<im.height else (0,0,0,0)
    for y in range(-1,im.height+1):
        for x in range(-1,im.width+1):
            p=g(x,y); a=p[3]>90
            for q in (g(x+1,y),g(x,y+1)):
                b=q[3]>90
                if a!=b or (a and b and abs(lum(p)-lum(q))>thr): o[x+1,y+1]=c; break
    return out
F={8:(ImageFont.truetype(D+'ps-cyrillic.ttf',8),ImageFont.truetype(D+'ps-latin.ttf',8))}
def text(d,cx,y,t,color,anchor='m',scale=1,im=None):   # Press Start 2P, one font pixel = one pixel
    w=len(t)*8*scale; x=cx-w//2 if anchor=='m' else cx; tmp=Image.new('1',(len(t)*8+2,10),0); td=ImageDraw.Draw(tmp); td.fontmode='1'
    for i,ch in enumerate(t):
        td.text((i*8,1),'И' if ch=='Й' else ch,font=F[8][1 if ord(ch)<0x250 else 0],fill=1)
        if ch=='Й': breve=[(i*8+q,-3) for q in(1,5)]+[(i*8+q,-2) for q in(2,3,4)]; [d.point((x+a*scale,y+b*scale),fill=color) for a,b in breve]
    if scale>1: tmp=tmp.resize((tmp.width*scale,tmp.height*scale),0)
    px=tmp.load()
    for yy in range(tmp.height):
        for xx in range(tmp.width):
            if px[xx,yy]: d.point((x+xx,y+yy),fill=color)
W=108
def frame(H,base,seed=1,wear=.05):
    im=Image.new('RGBA',(W,H),hx(base)+(255,)); d=ImageDraw.Draw(im); r=random.Random(seed)
    for _ in range(int(W*H*wear)): x,y=r.randrange(W),r.randrange(H); d.point((x,y),fill=mix(base,'#000000' if r.random()<.6 else '#ffffff',.06))
    return im,d
def finish(im,base,dark='#0d0a14'):
    d=ImageDraw.Draw(im); H=im.height; px=im.load()
    for y in range(H):          # the spine
        for x in range(0,9): px[x,y]=mix(px[x,y][:3],'#000000',.42 if x in(0,1,8) else .28 if x<7 else .34)+(255,)
        px[3,y]=mix(px[3,y][:3],'#ffffff',.12)+(255,); px[9,y]=mix(px[9,y][:3],'#ffffff',.18)+(255,)
    for x in range(10,W-1): px[x,1]=mix(px[x,1][:3],'#ffffff',.22)+(255,); px[x,H-2]=mix(px[x,H-2][:3],'#000000',.28)+(255,)
    for y in range(1,H-1): px[W-2,y]=mix(px[W-2,y][:3],'#000000',.22)+(255,)
    d.rectangle((0,0,W-1,H-1),outline=hx(dark)); [px.__setitem__(p,(0,0,0,0)) for p in((W-1,0),(W-1,H-1))]; return im
CX=58
def glowtext(d,im,cx,y,t,c,g):
    for dx,dy in((-1,0),(1,0),(0,-1),(0,1)): text(d,cx+dx,y+dy,t,g)
    text(d,cx,y,t,c)
def halo(im,s,cx,cy,color,base):
    x0,y0=int(cx-s.width/2),int(cy-s.height/2); p=im.load(); q=s.load(); near=set()
    for y in range(s.height):
        for x in range(s.width):
            if q[x,y][3]:
                for dx in(-1,0,1):
                    for dy in(-1,0,1): near.add((x0+x+dx,y0+y+dy))
    for x,y in near:
        if 0<=x<im.width and 0<=y<im.height: p[x,y]=mix(p[x,y][:3],color,.26)+(255,)
    im.alpha_composite(s,(x0,y0))
card=spr('card').rotate(90,expand=True); T={'start':'ЗНАЙОМСТВО','guide':'ДОВІДНИК'}
mid=lambda H,a,b:(a+b)//2
def robot(color):
    """The repair robots as clean neon lines: the same 1 px outline, double frames, fans and connector as the card of the other book."""
    W,H=76,100; on=set()
    def put(draw, hollow=True):      # a shape hides what is behind it and leaves its own outline
        m=Image.new('1',(W,H),0); draw(ImageDraw.Draw(m)); q=m.load(); inside={(x,y) for y in range(H) for x in range(W) if q[x,y]}
        on.difference_update(inside)
        on.update(p for p in inside if not hollow or any((p[0]+a,p[1]+b) not in inside for a,b in((1,0),(-1,0),(0,1),(0,-1))))
    def both(f):
        f(lambda x:x); f(lambda x:W-1-x)
    rect=lambda x0,y0,x1,y1,hollow=True: put(lambda d:d.rectangle((min(x0,x1),y0,max(x0,x1),y1),fill=1),hollow)
    disc=lambda x,y,r,hollow=True: put(lambda d:d.ellipse((x-r,y-r,x+r,y+r),fill=1),hollow)
    def limb(a,b,r):
        n=math.hypot(b[0]-a[0],b[1]-a[1]); dx,dy=(b[1]-a[1])/n*r,-(b[0]-a[0])/n*r
        put(lambda d:d.polygon([(a[0]+dx,a[1]+dy),(b[0]+dx,b[1]+dy),(b[0]-dx,b[1]-dy),(a[0]-dx,a[1]-dy)],fill=1))
    rect(36,18,39,52)                                                  # the pole and the screen
    rect(23,0,52,20); rect(26,3,49,17); rect(29,7,40,8,False); rect(29,11,45,12,False)
    rect(0,80,75,99); rect(3,83,72,96)                                 # the base with its stripes
    for i in range(8): put(lambda d,i=i:d.polygon([(7+i*8,93),(10+i*8,93),(13+i*8,86),(10+i*8,86)],fill=1),False)
    rect(19,74,56,80)
    for x in range(22,54,3): rect(x,71,x+1,74,False)                   # the card on it
    rect(14,47,61,71); rect(16,49,59,69)
    for cx in(27,48):
        disc(cx,59,9); disc(cx,59,7)
        for k in range(6):
            for s in range(0,11):
                r=2.2+s*.42; a=k*math.pi/3+s*.085; on.add((round(cx+r*math.cos(a)),round(59+r*math.sin(a))))
        disc(cx,59,1,False)
    def arm(f):
        X=lambda x:f(x); P=lambda x,y:(f(x),y)
        limb(P(9,72),P(7,37),4); limb(P(7,36),P(24,27),4); limb(P(25,28),P(26,44),3); rect(X(21),42,X(31),47)
        disc(X(25),27,4); disc(X(25),27,1,False); disc(X(7),36,6); disc(X(7),36,3); disc(X(7),36,1,False)
        rect(X(1),73,X(17),80); disc(X(9),72,5); disc(X(9),72,2)
    both(arm)
    im=Image.new('RGBA',(W+2,H+2)); p=im.load()
    for x,y in on:
        if 0<=x<W and 0<=y<H: p[x+1,y+1]=tuple(int(color[i:i+2],16) for i in(1,3,5))+(255,)
    return im
def neon(k,H):
    base='#15141b'; c,g=(('#ff5fae','#7a1f50') if k=='start' else ('#ffc53d','#7a4c08')); im,d=frame(H,base,3,.08)
    for y in range(6,H-6,6):
        for x in range(16,W-6,6): d.point((x,y),fill=hx('#23222d'))
    d.rectangle((14,5,W-7,H-6),outline=mix(base,c,.32)); [d.rectangle((x,y,x+3,y+3),fill=hx(c)) for x in(13,W-9) for y in(4,H-8)]
    s=edges(card,c,.13) if k=='start' else robot(c); halo(im,s,CX,mid(H,34,H-16)+2,c,base); glowtext(d,im,CX,17,T[k],'#fff1f8' if k=='start' else '#fff6da',hx(g)); return finish(im,base)
def shelf(front):       # the closed book with its pages
    h=front.height; im=Image.new('RGBA',(116,h+7)); d=ImageDraw.Draw(im); d.rectangle((3,4,115,h+6),fill=hx('#0d0a14')); b=front.getpixel((40,h-4))[:3]; d.rectangle((4,5,114,h+5),fill=mix(b,'#000000',.45))
    d.rectangle((9,3,111,h+3),fill=hx('#EFEBFA')); [d.line((x,3,x,h+3),fill=hx('#B9A9E4')) for x in(109,111)]; [d.line((9,y,111,y),fill=hx('#B9A9E4')) for y in(h+1,h+3)]; d.line((112,3,112,h+4),fill=hx('#0d0a14')); d.line((9,h+4,112,h+4),fill=hx('#0d0a14')); im.alpha_composite(front,(0,0)); return im
if __name__=='__main__':
    for k in('start','guide'):      # the front for a short and a tall page, and the closed book for the shelf
        a,b=neon(k,158),neon(k,213)
        for im,size in((a,''),(b,'-tall'),(shelf(a),'-shelf')): im.save(f'{R}assets/lab/book-{k}{size}.png',optimize=True)
