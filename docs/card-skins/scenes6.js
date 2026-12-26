// Northern lights over a mountain lake, one tent on the shore.
S.aurora=D3+`
vec3 sky(vec3 d){float y=max(d.y,0.);vec3 c=mix(hex(0x0c3a4a)*.75,hex(0x040818),smoothstep(0.,.55,y));c+=stars(d,.030)*.75*smoothstep(.02,.2,y);
 vec3 a=vec3(0);float av=0.;for(int i=0;i<56;i++){float k=float(i);float h=(.82+pow(k,1.35)*.0032)/(d.y*1.9+.36);vec2 p=d.xz*h*1.55+vec2(.9,.35);p+=.55*vec2(n2(p*1.3+3.)-.5,n2(p*1.3+8.)-.5);
  float r=n2(p*vec2(1.15,2.1)+2.)*.62+n2(p*vec2(3.,4.6)+7.)*.38;float den=pow(max(0.,1.-abs(r*2.-1.)*2.9),2.2)*(.25+1.25*n2(vec2(atan(d.x,d.z)*64.,1.+k*.01)))*(.45+.9*n2(p*vec2(9.,2.)+1.));av=mix(av,den,.42);
  vec3 cc=mix(hex(0x20ff9a),hex(0x28d8d0),smoothstep(3.,20.,k));cc=mix(cc,hex(0x8a4cff),smoothstep(14.,40.,k));cc=mix(cc,hex(0xff4fae),smoothstep(34.,56.,k)*.7);a+=cc*av*exp(-k*.050)*smoothstep(0.,3.,k);}
 return c+a*.150*smoothstep(-.02,.16,d.y);}
float peak(float x,float k){float y=.055+.06*k;y+=.135*exp(-pow((x-.40-.1*k)*3.8,2.))+.085*exp(-pow((x+.28)*3.6,2.))*(1.-k)+.06*exp(-pow((x-.86)*4.,2.));
 float f=fbm(vec2(x*4.2+k*9.,k*5.));y+=(f-.45)*.12+(fbm(vec2(x*17.,k))-.5)*.022;return y*(1.-.45*k);}
vec3 land(vec2 p,vec3 d){vec3 c=sky(d);for(int i=0;i<2;i++){float k=float(i);float y=peak(p.x,k);float m=smoothstep(.0012,-.0012,p.y-y);if(m<=0.)continue;
  float e=.006;float sl=(peak(p.x+e,k)-peak(p.x-e,k))/(2.*e);float dep=y-p.y;float bend=fbm(vec2(p.x*6.,p.y*6.+k*3.));float rg=fbm(vec2(p.x*15.+bend*3.4+k*4.,p.y*7.));float rg2=1.-abs(2.*fbm(vec2(p.x*24.+bend*5.,p.y*13.+k*7.))-1.);
  float snow=smoothstep(.40,.60,rg*.45+rg2*.42+.12*smoothstep(.10,.0,dep)-dep*.75);float side=smoothstep(.9,-.9,sl*.7+(rg-.48)*5.);
  vec3 g=mix(hex(0x06111c),mix(hex(0x143a52),hex(0xa4f0dc),side),snow)*(.55-.16*k);g=mix(g,hex(0x1a6a66)*.42,smoothstep(.16,.0,p.y)*.65*(1.-k*.4));c=mix(c,g,m);}
 float t=.012+.018*n2(vec2(p.x*7.,2.));float tr=0.;{float w=95.;float id=floor(p.x*w);for(int j=-1;j<=1;j++){float q=id+float(j);float hh=(.018+.030*h1(vec2(q,3.)))*(.55+.9*n2(vec2(q*.08,1.)));float xx=(p.x*w-q-.5-(h1(vec2(q,9.))-.5)*.5)/w;float py=p.y;float ww=(hh-py)*.20*(.6+.4*fract(py*150.+h1(vec2(q,4.))));tr=max(tr,smoothstep(.0008,-.0004,abs(xx)-max(ww,0.))*step(py,hh));}}
 c=mix(c,hex(0x02070c),max(tr,smoothstep(t*.55+.001,t*.55-.001,p.y)));return c;}
void main(){UV float hz=.468;vec2 p=vec2(u.x-.5,hz-u.y);vec3 c;
 if(p.y>0.){c=land(p,normalize(vec3(p.x*1.15,p.y*1.10,1.)));}
 else{float z=.05/(-p.y+.004);vec2 rp=vec2(n2(vec2(p.x*z*26.,z*30.))-.5,n2(vec2(p.x*z*17.+5.,z*44.))-.5)*(-p.y);vec2 q=vec2(p.x+rp.x*.10,-p.y*1.05+rp.y*.36);q.y=max(q.y,.0005);
  c=vec3(0);for(int j=0;j<4;j++){vec2 w=q+vec2(0.,(float(j)-1.5)*.012*(-p.y)*8.);w.y=max(w.y,.0005);c+=land(w,normalize(vec3(w.x*1.15,w.y*1.10,1.)))*.25;}c*=mix(.80,.42,smoothstep(0.,.17,-p.y));c+=hex(0x0a3038)*.10;}
 // the shore and the tent
 float sh=.600-.050*smoothstep(.42,1.05,u.x)-.012*fbm(vec2(u.x*14.,1.));float m=smoothstep(sh-.0012,sh+.0012,u.y);float sn=fbm(u*vec2(26.,60.));vec3 g=mix(hex(0x04121a),hex(0x3f9a94)*.42,smoothstep(.38,.75,sn+.16*smoothstep(.03,.0,u.y-sh)));c=mix(c,g,m);
 vec2 t=u-vec2(.800,.5585);t.y=-t.y;float in_=min((.046-t.y)-abs(t.x)*1.12,t.y+.002);float tm=smoothstep(-.0008,.0008,in_);float lit=exp(-length((t-vec2(.004,.008))*vec2(1.,1.))*26.);
 vec3 tc=mix(hex(0xd8480c),hex(0xffd070),lit)*(.35+1.9*lit);tc*=1.-.55*smoothstep(.0016,.0004,abs(t.x-.0015*t.y*20.));tc*=1.-.35*smoothstep(.0014,.0,in_);c+=hex(0xff8a30)*(.85*exp(-length(t*vec2(.55,1.6)-vec2(0.,-.010))*42.));c=mix(c,tc,tm);
 OUT(c*1.12);}`;

// Glowing jellyfish in deep water.
S.jelly=D3+`
vec3 one(vec3 ro,vec3 rd,vec3 pos,float sc,vec3 ca,vec3 cb,float ph,float tilt){
 ro=(ro-pos)/sc;ro.xy=rot(tilt)*ro.xy;rd.xy=rot(tilt)*rd.xy;vec3 acc=vec3(0);float b=dot(ro,rd);float t0=-b-4.6,dt=9.2/150.;t0+=dt*h1(gl_FragCoord.xy+ph);
 for(int i=0;i<150;i++){vec3 p=ro+rd*(t0+dt*float(i));float r=length(p.xz),a=atan(p.z,p.x);
  if(p.y>-.55&&r<1.35){float rib=.5+.5*cos(a*16.);vec3 q=p;q.y-=.0;float sc_=1.+.025*rib*smoothstep(.6,-.4,p.y);float e=length(q/vec3(1.05*sc_,.86,1.05*sc_))-1.;float cut=smoothstep(-.42-.05*rib,-.30,p.y);
   float shell=exp(-abs(e)*26.)*cut;float in2=exp(-abs(length((p-vec3(0,-.05,0))/vec3(.72,.58,.72))-1.)*13.)*smoothstep(-.35,-.1,p.y);
   float edge=exp(-pow((p.y+.36+.05*rib)*13.,2.))*exp(-abs(e)*16.);acc+=dt*(ca*shell*(.30+1.05*pow(rib,8.))+cb*in2*.34*(.3+1.1*n3(p*7.))+mix(ca,vec3(1.),.35)*edge*1.05);
   float hrt=exp(-pow(length((p-vec3(0,.06,0))/vec3(.40,.26,.40)),2.)*2.4);acc+=dt*mix(cb,vec3(1.,.9,.8),.25)*hrt*.85;}
  if(p.y<-.15){float dn=-p.y-.25;// arms in the middle
   vec2 c0=vec2(.16*sin(dn*1.5+ph),.10*cos(dn*1.2+ph));float rr=length(p.xz-c0);float wd=.34*exp(-dn*.30);float fr=n3(vec3(p.x*7.,p.y*3.2+ph,p.z*7.));float arm=smoothstep(wd,wd*.25,rr)*pow(max(0.,1.-abs(fr*2.-1.)*2.4),2.)*smoothstep(3.6,1.,dn);acc+=dt*mix(cb,vec3(1),.10)*arm*3.4;
   for(int k=0;k<14;k++){float f=float(k)+.5;float an=f*.4488+ph;float R0=.86+.06*sin(f*5.);float len=2.4+1.5*h1(vec2(f,ph));vec2 c1=vec2(cos(an),sin(an))*R0*(1.-.10*dn)+vec2(sin(dn*2.1+f*1.7+ph),cos(dn*1.7+f*2.3))*.055*dn+vec2(.20,.0)*sin(dn*.8+ph)*dn*.5;float d=length(p.xz-c1);acc+=dt*mix(ca,vec3(1.),.25)*(2.3*exp(-d*d*1500.)+.10*exp(-d*d*90.))*smoothstep(len,len*.35,dn)*smoothstep(-.1,.1,dn);}}}
 return acc;}
void main(){UV vec2 p=(u-vec2(.5,.315))*vec2(1,-1);vec3 ro=vec3(0,0,-9.),rd=normalize(vec3(p,.95));
 vec3 c=mix(hex(0x01030c),hex(0x031c4a),smoothstep(-.42,.42,p.y+.18*p.x));c+=hex(0x0a6ab0)*.18*exp(-pow(length((p-vec2(.30,.42))*vec2(1.,.8))*2.3,2.));
 vec2 q=p-vec2(.36,.62);float an=atan(q.x,-q.y);float ray=fbm(vec2(an*7.,1.))*fbm(vec2(an*19.,4.))*4.;c+=hex(0x2a90e0)*.085*ray*ray*exp(-length(q)*2.4);
 c+=one(ro,rd,vec3(-1.05,1.75,5.5),1.0,hex(0x2a66ff),hex(0x6a3cff),4.1,.30)*.34;c+=one(ro,rd,vec3(5.2,-1.6,6.5),1.05,hex(0x18a0ff),hex(0x7a50ff),2.2,-.35)*.30;
 c+=one(ro,rd,vec3(1.95,1.0,0.),1.28,hex(0x35d8ff),hex(0xff4fb8),.7,.26)*.92;
 for(int i=0;i<4;i++){float z=16.+15.*float(i);vec2 g=u*z+3.7*float(i);vec2 gi=floor(g);if(h1(gi+float(i)*5.)>.90){vec2 dd=fract(g)-vec2(h1(gi+2.),h1(gi+4.))*.6-.2;float bl=float(i)<1.?26.:170.;c+=hex(0x60e0ff)*(float(i)<1.?.05:.50*h1(gi+6.))*exp(-dot(dd,dd)*bl);}}
 OUT(c*1.12);}`;

// Amethyst: crystals that keep light inside.
S.crystal=D3+`
float prism(vec3 p,vec3 a,vec3 dir,float len,float r,float tw){vec3 q=p-a;vec3 X=normalize(cross(dir,vec3(.13,.31,.94))),Z=cross(X,dir);vec3 l=vec3(dot(q,X),dot(q,dir),dot(q,Z));l.xz=rot(tw)*l.xz;float d=-1e5;
 float tip=-1e5;for(int i=0;i<6;i++){float an=1.0472*float(i);vec2 n=vec2(cos(an),sin(an));float w=r*(1.+.16*sin(float(i)*2.3+tw*5.));float s=dot(l.xz,n);d=max(d,s-w);float sl=.62+.10*sin(float(i)*3.1+tw*7.);tip=max(tip,(s*.86+(l.y-len)*sl*.86)/length(vec2(.86,sl*.86)));}
 return max(max(d,tip),-l.y-.4)-.012;}
vec3 dirOf(float a,float b){return normalize(vec3(sin(a),cos(a)*cos(b),sin(b)));}
float map(vec3 p){vec3 o=vec3(1.55,-2.35,0.);float d=prism(p,o,dirOf(-.12,.06),4.10,.66,.2);
 d=min(d,prism(p,o+vec3(-.7,0,-.35),dirOf(-.60,-.12),3.15,.46,.9));d=min(d,prism(p,o+vec3(.8,0,-.25),dirOf(.42,-.10),3.35,.50,1.6));d=min(d,prism(p,o+vec3(-1.0,-.1,.3),dirOf(-1.02,.10),2.75,.36,2.3));d=min(d,prism(p,o+vec3(1.1,-.1,.3),dirOf(.86,.12),2.65,.38,.5));
 d=min(d,prism(p,o+vec3(-.35,0,-.95),dirOf(-.30,-.42),1.75,.32,1.1));d=min(d,prism(p,o+vec3(.45,0,-1.0),dirOf(.20,-.46),1.55,.28,.4));d=min(d,prism(p,o+vec3(-1.5,-.1,-.4),dirOf(-1.22,-.22),1.75,.23,1.9));d=min(d,prism(p,o+vec3(.3,0,.8),dirOf(.16,.30),3.6,.42,.7));
 d=min(d,prism(p,vec3(-3.5,-2.6,.6),dirOf(-.30,0.),1.25,.24,.3));d=min(d,prism(p,vec3(-3.1,-2.6,.4),dirOf(.35,-.1),.95,.19,1.3));d=min(d,prism(p,vec3(-3.9,-2.6,.4),dirOf(-.85,-.1),.80,.17,2.3));return d;}
float gnd(vec3 p){return (p.y+2.25+.30*sin(p.x*.6+1.)-.55*(fb3(p*1.1+3.)-.5)-.75*exp(-pow((p.x-1.5)*.55,2.))*.6)*.7;}
vec3 nor(vec3 p){vec2 e=vec2(.0012,0);return normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));}
vec3 nog(vec3 p){vec2 e=vec2(.01,0);return normalize(vec3(gnd(p+e.xyy)-gnd(p-e.xyy),gnd(p+e.yxy)-gnd(p-e.yxy),gnd(p+e.yyx)-gnd(p-e.yyx)));}
vec3 env(vec3 d){vec3 c=mix(hex(0x0a0418),hex(0x2a1460),smoothstep(-.7,.8,d.y));c+=vec3(1.,.93,1.)*3.4*smoothstep(.55,.85,dot(d,normalize(vec3(-.55,.75,-.45))));c+=hex(0x58a8ff)*2.2*smoothstep(.62,.92,dot(d,normalize(vec3(.9,.25,-.2))));c+=hex(0xff50c0)*1.7*smoothstep(.55,.95,dot(d,normalize(vec3(-.8,-.25,.35))));c+=hex(0xb070ff)*1.4*smoothstep(.5,1.,dot(d,vec3(0.,.25,.97)));return c;}
void main(){UV vec2 p=(u-vec2(.5,.315))*vec2(1,-1);vec3 ro=vec3(0,.15,-9.),rd=normalize(vec3(p,1.02));
 vec3 bg=mix(hex(0x07030f),hex(0x24104e),exp(-pow(length((p-vec2(.20,.06))*vec2(1.,1.2))*2.6,2.)));bg+=hex(0x9a4cff)*.20*exp(-pow(length(p-vec2(.21,.02))*4.6,2.));
 for(int i=0;i<16;i++){float f=float(i);vec2 o2=vec2(h1(vec2(f,1.)),h1(vec2(f,2.)))*vec2(1.1,.62)-vec2(.55,.30);float r=.010+.026*h1(vec2(f,3.));bg+=mix(hex(0xa060ff),hex(0xff60c8),h1(vec2(f,4.)))*.085*smoothstep(r,r*.86,length(p-o2))*(.4+.6*smoothstep(r*.5,r,length(p-o2)))*h1(vec2(f,7.));}
 float t=0.;int m=0;for(int i=0;i<170;i++){vec3 q=ro+rd*t;float a=map(q),b=gnd(q);float h=min(a,b);if(h<.0008){m=a<b?1:2;break;}t+=h*.85;if(t>17.)break;}
 vec3 c=bg;vec3 q=ro+rd*t;
 if(m==1){vec3 n=nor(q);float fr=.05+.95*pow(1.-max(0.,dot(n,-rd)),5.);vec3 rf=env(reflect(rd,n));vec3 th=vec3(0);
  for(int ch=0;ch<3;ch++){vec3 d=refract(rd,n,1./(1.50+.022*float(ch))),x=q-n*.006;vec3 w=vec3(1.);vec3 a=vec3(0);for(int b=0;b<4;b++){float s=.01;for(int i=0;i<46;i++){float h=-map(x+d*s);if(h<.0012)break;s+=h;if(s>7.)break;}
    w*=exp(-vec3(.62,1.75,.17)*s*.95);vec3 mid=x+d*s*.5;a+=w*hex(0xa050ff)*.10*s*(.35+1.3*smoothstep(.45,.75,fb3(mid*2.6)));x+=d*s;vec3 nn=nor(x);vec3 o2=refract(d,-nn,1.50+.022*float(ch));if(dot(o2,o2)>.01){a+=w*env(o2)*.60;w*=.35;}d=reflect(d,nn);x+=d*.004-nn*.004;}
   th[ch]=a[ch];}
  float ed=0.;{vec3 T=normalize(cross(n,vec3(.2,1.,.3)));vec3 B=cross(n,T);for(int i=0;i<4;i++){vec3 k=(i<2?T:B)*(i%2==0?1.:-1.)*.022;ed+=1.-max(0.,dot(n,nor(q+k-n*.004)));}}
  c=mix(th*.78,rf,fr)+rf*.035;c+=hex(0xd0a8ff)*.26*smoothstep(.08,.7,ed);c+=hex(0x9a40ff)*.42*exp(-(q.y+2.1)*1.9);}
 else if(m==2){vec3 n=nog(q);float k=fb3(q*5.);vec3 g=vec3(.020,.014,.034)*(.5+k);g+=hex(0x7a50d0)*.09*max(0.,dot(n,normalize(vec3(-.5,.8,-.4))));float gl=exp(-map(q)*1.7);g+=hex(0xa040ff)*.50*gl*(.3+.7*max(0.,n.y))*(.4+k);float sp=step(.982,h3(floor(q*46.)));g+=hex(0xe8c8ff)*sp*.7*(.15+gl);c=mix(g,bg,smoothstep(8.5,13.,t));}
 for(int i=0;i<3;i++){float z=26.+17.*float(i);vec2 g=u*z+3.7*float(i);vec2 gi=floor(g);if(h1(gi+float(i)*5.)>.95){vec2 dd=fract(g)-vec2(h1(gi+2.),h1(gi+4.))*.6-.2;c+=hex(0xe0b0ff)*.8*exp(-dot(dd,dd)*230.);}}
 OUT(c*1.08);}`;

// A gate in still water in front of a huge red moon.
S.gate=D3+`
float map(vec3 p){p.x=abs(p.x);vec3 q=p;q.x-=1.62-.045*p.y;float d=max(length(q.xz)-.17-.012*(4.-p.y),abs(p.y-1.8)-2.05);
 float cv=.085*pow(p.x/2.6,2.4)*2.4;d=min(d,box(p-vec3(0,4.08+cv,0),vec3(2.72,.13,.27))-.02);d=min(d,box(p-vec3(0,4.30+cv*1.15,0),vec3(3.00,.085,.40))-.02);
 d=min(d,box(p-vec3(0,3.18,0),vec3(2.22,.12,.13))-.01);d=min(d,box(p-vec3(0,3.63,0),vec3(.15,.36,.10)));d=min(d,max(length(q.xz)-.235,abs(p.y-.18)-.34));d=min(d,box(p-vec3(1.45,3.18,0.),vec3(.0,.0,.0)));return d*.9;}
vec3 nor(vec3 p){vec2 e=vec2(.002,0);return normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));}
const vec2 M=vec2(.250,.215);
vec3 back(vec3 d){vec2 p=d.xy/max(d.z,.05);vec3 c=mix(hex(0x5a1030)*.75,hex(0x070a1e),smoothstep(.0,.52,p.y));vec2 q=(p-M);float r=length(q);
 c+=hex(0xff3a20)*.50*exp(-r*5.2);c+=stars(d,.02)*.5*smoothstep(.2,.45,p.y);
 float disc=smoothstep(.1925,.1905,r);float cr=fbm(q*9.+3.)*.6+fbm(q*21.+8.)*.4;vec3 mc=mix(hex(0xff5a28),hex(0xc01c14),smoothstep(.35,.66,cr));mc=mix(mc,hex(0xffa058),smoothstep(-.05,.20,q.y)*.55);mc*=1.05-.35*smoothstep(.10,.192,r);c=mix(c,mc*1.35,disc);
 float cl=smoothstep(.50,.74,fbm(vec2(p.x*2.3+1.,p.y*17.+2.)))*smoothstep(.02,.12,p.y)*smoothstep(.42,.2,p.y);c=mix(c,hex(0x3a0c26)*.75,cl*.72);
 for(int i=0;i<3;i++){float k=float(i);float y=.110-.032*k+(.115-.018*k)*(fbm(vec2(p.x*(2.6+1.1*k)+k*7.+2.,k))-.42)*1.6;float m=smoothstep(.0012,-.0012,p.y-y);vec3 g=mix(hex(0x7a1c38),hex(0x120818),(k+.6)/3.)*.62;g=mix(g,hex(0xd84038)*.55,smoothstep(.085,.0,p.y)*(.75-.2*k));c=mix(c,g,m);}
 return c;}
vec3 scene(vec3 ro,vec3 rd,out bool hit){float t=0.;hit=false;for(int i=0;i<150;i++){float h=map(ro+rd*t);if(h<.0012){hit=true;break;}t+=h;if(t>26.)break;}if(!hit)return back(rd);
 vec3 q=ro+rd*t,n=nor(q);vec3 L=normalize(vec3(M,1.));float rim=pow(1.-max(0.,dot(n,-rd)),2.6);float gr=.7+.5*n3(q*vec3(9.,1.6,9.));vec3 base=q.y>4.24?hex(0x16121e):q.y<.42?hex(0x14101a):hex(0xc8200e);
 vec3 c=base*gr*(.055+.16*max(0.,dot(n,normalize(vec3(-.6,.5,-.7))))+.10*max(0.,-n.z)*.6);c+=hex(0xff7038)*rim*.95*smoothstep(-.5,.5,dot(n,L)+.35);c+=hex(0x5a78d8)*.10*max(0.,n.y)+hex(0x4060c0)*.05*max(0.,-n.x);return c;}
void main(){UV vec2 p=(u-vec2(.478,.452))*vec2(1,-1);vec3 ro=vec3(-3.35,1.05,-13.2);vec3 rd=normalize(vec3(p.x,p.y,1.));float cs=1.;bool h;vec3 c;
 vec3 r0=ro+vec3(0.);if(rd.y>=0.||true){c=scene(r0,rd,h);}
 float tg=rd.y<0.?-ro.y/rd.y:1e5;if(tg<1e4){bool up=h;vec3 g=ro+rd*tg;vec2 w=g.xz;float am=.030*exp(-tg*.010);float a=(n2(w*vec2(1.1,3.4))-.5)+(n2(w*vec2(3.1,8.)+4.)-.5)*.5,b=(n2(w*vec2(.9,3.)+9.)-.5)+(n2(w*vec2(2.7,9.)+14.)-.5)*.5;
  vec3 n=normalize(vec3(a*am,1.,b*am*1.7));vec3 r=reflect(rd,n);r.y=abs(r.y);bool h2;vec3 rc=scene(g+vec3(0,.002,0),r,h2);float fr=.30+.70*pow(1.-max(0.,-rd.y),5.);
  float t=0.;bool front=false;for(int i=0;i<120;i++){float d=map(ro+rd*t);if(d<.0012){front=t<tg;break;}t+=d;if(t>tg)break;}if(!front){c=rc*fr*mix(vec3(.80,.74,.92),vec3(1.),fr)+hex(0x0a0a24)*.10;c=mix(c,hex(0x9a2432)*.55,smoothstep(26.,150.,tg)*.8);}}
 float mist=exp(-pow((p.y-.012)*26.,2.))*(.35+.75*fbm(vec2(p.x*5.,p.y*13.)));c=mix(c,hex(0xd04840)*.50,mist*.42);
 for(int i=0;i<4;i++){float f=float(i);float z=7.+5.*f;vec2 g=rot(.5)*u*z+vec2(3.7*f,1.);vec2 gi=floor(g);if(h1(gi+f*5.)>.80){vec2 dd=fract(g)-vec2(h1(gi+2.),h1(gi+4.))*.5-.25;dd=rot(6.28*h1(gi+8.))*dd;dd.y*=1.7+1.6*h1(gi+1.);float s=.055+.03*h1(gi+3.);float e=length(dd+vec2(0.,.35*abs(dd.x)))-s;float sf=f<1.?.040:.012;vec3 pc=mix(hex(0xff8a9a),hex(0xffd0d0),h1(gi+6.))*(f<1.?.40:.75);c=mix(c,pc,smoothstep(sf,-sf*.3,e)*(f<1.?.55:.92));}}
 OUT(c*1.12);}`;
Object.assign(BLOOM,{aurora:.28,jelly:.42,crystal:.26,gate:.35});
