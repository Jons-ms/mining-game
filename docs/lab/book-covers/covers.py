# Pixel covers for the two books: every variant is a pair. Logical pixels; the page shows them 1.5 and about 3.3 times bigger.
import json, os, re, random, base64, io
from PIL import Image, ImageDraw, ImageFont
D=os.path.dirname(os.path.abspath(__file__))+'/'; R=D+'../../../'; sheet=Image.open(R+'assets/lab/sprites.png').convert('RGBA')
S={m[0]:list(map(int,m[1].split(','))) for m in re.findall(r'(\w+): \[([\d, ]+)\]',open(R+'lab-numbers.js').read().split('const SPRITES')[1].split('};')[0])}
def spr(n): x,y,w,h=S[n]; return sheet.crop((x,y,x+w,y+h))
def hx(c): c=c.lstrip('#'); return tuple(int(c[i:i+2],16) for i in (0,2,4))
def mix(a,b,t): a,b=hx(a) if isinstance(a,str) else a,hx(b) if isinstance(b,str) else b; return tuple(round(p+(q-p)*t) for p,q in zip(a,b))
lum=lambda p:(.3*p[0]+.59*p[1]+.11*p[2])/255
def duo(im,ramp,lo=.05,hi=.85):
    im=im.copy(); px=im.load(); r=[hx(c) for c in ramp]
    for y in range(im.height):
        for x in range(im.width):
            p=px[x,y]
            if p[3]>90: t=max(0,min(.999,(lum(p)-lo)/(hi-lo))); px[x,y]=r[int(t*len(r))]+(255,)
            else: px[x,y]=(0,0,0,0)
    return im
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
def paste(im,s,cx,cy): im.alpha_composite(s,(int(cx-s.width/2),int(cy-s.height/2)))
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
def neon(k,H):
    base='#15141b'; c,g=(('#ff5fae','#7a1f50') if k=='start' else ('#ffc53d','#7a4c08')); im,d=frame(H,base,3,.08)
    for y in range(6,H-6,6):
        for x in range(16,W-6,6): d.point((x,y),fill=hx('#23222d'))
    d.rectangle((14,5,W-7,H-6),outline=mix(base,c,.32)); [d.rectangle((x,y,x+3,y+3),fill=hx(c)) for x in(13,W-9) for y in(4,H-8)]
    s=edges(card if k=='start' else spr('mem'),c,.13); halo(im,s,CX,mid(H,34,H-16)+2,c,base); glowtext(d,im,CX,17,T[k],'#fff1f8' if k=='start' else '#fff6da',hx(g)); return finish(im,base)
def passport(k,H):
    base='#ead9b0'; ink='#2a211c'; c='#d8452a' if k=='start' else '#2f5fa8'; im,d=frame(H,base,5,.12); y0=int(H*.30); y1=H-26
    d.rectangle((10,y0,W,y1),fill=hx(c)); d.rectangle((10,y0-3,W,y0-3),fill=hx(ink)); d.rectangle((10,y1+3,W,y1+3),fill=hx(ink))
    text(d,CX,11,T[k],hx(ink)); d.line((22,22,94,22),fill=hx(ink)); text(d,CX,25,'№ 1' if k=='start' else '№ 2',hx(c))
    r=[ink,mix(c,ink,.55),c,'#f0c7a0' if k=='start' else '#b9cbe6','#fff6df']; r=['#%02x%02x%02x'%v if isinstance(v,tuple) else v for v in r]
    paste(im,duo(card if k=='start' else spr('mem'),r),CX,mid(H,y0,y1)); text(d,CX,H-18,'CRYP LAB',hx(ink)); return finish(im,base)
def gold(k,H):
    base='#8a1c24' if k=='start' else '#26201d'; g='#efbf55'; g2='#a8742a'; im,d=frame(H,base,7,.10)
    d.rectangle((12,4,W-5,H-5),outline=hx(g)); d.line((14,H-8,W-7,H-8),fill=hx(g2)); d.line((14,7,W-7,7),fill=hx(g2))
    for x,sx in((12,1),(W-5,-1)):
        for y,sy in((4,1),(H-5,-1)):
            for i in range(9): d.line((x,y+sy*i,x+sx*(8-i),y+sy*i),fill=hx(g if i%3 else g2))
    s=duo(spr('ch_cryp' if k=='start' else 'ch_bitc').resize((66,64),0),['#3a1a10',g2,'#c8913a',g,'#ffe9ae']); cy=mid(H,40,H-20); paste(im,s,CX,cy)
    text(d,CX+1,20,T[k],hx('#3a0d10' if k=='start' else '#000000')); text(d,CX,19,T[k],hx('#ffe08a')); d.line((26,32,90,32),fill=hx(g)); d.rectangle((56,31,60,33),fill=hx('#ffe08a')); return finish(im,base)
def blueprint(k,H):
    base='#1f5fbf' if k=='start' else '#173a73'; w='#eaf4ff'; im,d=frame(H,base,9,.03)
    for x in range(10,W,5): d.line((x,0,x,H),fill=mix(base,'#ffffff',.10 if (x-10)%20 else .2))
    for y in range(0,H,5): d.line((10,y,W,y),fill=mix(base,'#ffffff',.10 if y%20 else .2))
    d.rectangle((15,6,W-8,H-7),outline=hx(w)); s=edges(card if k=='start' else spr('firm'),w,.13); s=s.crop(s.getbbox()); cy=mid(H,38,H-24); paste(im,s,CX,cy); hw,hh=s.width//2,s.height//2
    dy=cy+hh+5; d.line((CX-hw,dy,CX+hw,dy),fill=hx('#9cc4f5')); [d.line((x,dy-2,x,dy+2),fill=hx('#9cc4f5')) for x in(CX-hw,CX+hw-1)]
    d.rectangle((15,13,W-8,29),fill=hx(base),outline=hx(w)); text(d,CX,18,T[k],hx(w)); return finish(im,base)
def hazard(k,H):
    base='#f3b61f' if k=='start' else '#2b2a30'; dk='#1c1a1d'; ye='#f3b61f'; im,d=frame(H,base,11,.10)
    for y0 in(0,H-15):
        d.rectangle((10,y0,W,y0+14),fill=hx(ye if k=='start' else dk))
        for i in range(-20,W+20,16): d.polygon([(i,y0+14),(i+8,y0+14),(i+22,y0),(i+14,y0)],fill=hx(dk if k=='start' else ye))
        d.line((10,y0+(14 if y0==0 else 0),W,y0+(14 if y0==0 else 0)),fill=hx(dk if k=='start' else ye))
    d.rectangle((14,22,W-7,38),fill=hx(dk if k=='start' else ye)); text(d,CX,27,T[k],hx(ye if k=='start' else dk))
    s=duo(card if k=='start' else spr('multi'),[dk,'#4a3b1c','#8a6a1e','#d99a14','#fff0bf'] if k=='start' else ['#121114','#5a4614','#b98412',ye,'#fff0bf']); paste(im,s,CX+1,mid(H,40,H-16)); return finish(im,base)
def board(k,H):
    base='#0f6b47' if k=='start' else '#1b1f24'; tr=mix(base,'#ffffff',.16); g='#e9b949'; g2='#a87a24'; im,d=frame(H,base,13,.04); r=random.Random(21 if k=='start' else 8); cy=mid(H,34,H-14)
    for i in range(15):         # tracks run from the chip to the edges
        x=26+i*5
        for s_ in(-1,1):
            y=cy+s_*30; e=(39 if s_<0 else H-8); m=r.randrange(4,16); xx=x+(i-7)*r.choice((0,0,1)); d.line((x,y,x,y+s_*m),fill=tr); d.line((x,y+s_*m,xx,y+s_*(m+abs(xx-x))),fill=tr); y2=y+s_*(m+abs(xx-x)); ye_=y2+s_*r.randrange(4,max(5,abs(e-y2)+1)) if abs(e-y2)>4 else y2; ye_=max(39,min(H-8,ye_)); d.line((xx,y2,xx,ye_),fill=tr); d.rectangle((xx-1,ye_-1,xx+1,ye_+1),fill=hx(g2)); d.point((xx,ye_),fill=hx(base))
    for y in range(12,H-10,8): d.rectangle((W-5,y,W-2,y+4),fill=hx(g)); d.line((W-5,y+4,W-2,y+4),fill=hx(g2))
    chip=spr('ch_cryp' if k=='start' else 'ch_bitc').resize((66,64),0); q=duo(chip,['#0e0d12','#26242e','#6f5420',g,'#fff2c4']); paste(im,q,CX-2,cy)
    for x,y in((16,8),(W-14,8),(16,H-9),(W-14,H-9)): d.ellipse((x-3,y-3,x+3,y+3),fill=hx(g),outline=hx(g2)); d.rectangle((x-1,y-1,x+1,y+1),fill=hx('#0d0a14'))
    d.rectangle((14,17,W-9,30),fill=hx(base)); text(d,CX-1,20,T[k],hx('#f4fff0' if k=='start' else '#ffe08a')); return finish(im,base)
V=[('neon','Чорний неон',neon,('#15141b','#ff5fae'),('#15141b','#ffc53d')),('passport','Технічний паспорт',passport,('#ead9b0','#d8452a'),('#ead9b0','#2f5fa8')),('gold','Червоний і чорний із золотом',gold,('#8a1c24','#efbf55'),('#26201d','#efbf55')),
   ('blueprint','Креслення',blueprint,('#1f5fbf','#eaf4ff'),('#173a73','#eaf4ff')),('hazard','Жовта майстерня',hazard,('#f3b61f','#1c1a1d'),('#2b2a30','#f3b61f')),('board','Друкована плата',board,('#0f6b47','#e9b949'),('#1b1f24','#e9b949'))]
def shelf(front):       # the closed book with its pages
    h=front.height; im=Image.new('RGBA',(116,h+7)); d=ImageDraw.Draw(im); d.rectangle((3,4,115,h+6),fill=hx('#0d0a14')); b=front.getpixel((40,h-4))[:3]; d.rectangle((4,5,114,h+5),fill=mix(b,'#000000',.45))
    d.rectangle((9,3,111,h+3),fill=hx('#EFEBFA')); [d.line((x,3,x,h+3),fill=hx('#B9A9E4')) for x in(109,111)]; [d.line((9,y,111,y),fill=hx('#B9A9E4')) for y in(h+1,h+3)]; d.line((112,3,112,h+4),fill=hx('#0d0a14')); d.line((9,h+4,112,h+4),fill=hx('#0d0a14')); im.alpha_composite(front,(0,0)); return im
if __name__=='__main__':
    row=[]
    for vid,name,fn,*_ in V:
        for k in('start','guide'):
            a,b=fn(k,158),fn(k,213); a.save(f'{D}{vid}-{k}.png',optimize=True); b.save(f'{D}{vid}-{k}-tall.png',optimize=True); s=shelf(a); s.save(f'{D}{vid}-{k}-shelf.png',optimize=True); row.append((s,b))
