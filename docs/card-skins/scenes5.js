// Scenes of light and matter: every one is a small 3D world drawn ray by ray. D3: what they share.
const D3=`
float h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb3(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n3(p);p=p*2.03+17.;a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float box(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float caps(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r;}
vec3 stars(vec3 d,float k){vec3 c=vec3(0);for(int i=0;i<3;i++){float s=70.+60.*float(i);vec3 q=d*s,g=floor(q);float r=h3(g+float(i)*7.);if(r>1.-k){vec3 o=vec3(h3(g+1.3),h3(g+2.7),h3(g+4.1))*.6+.2;float l=length(q-g-o);float b=pow(h3(g+9.),3.);c+=mix(vec3(.7,.82,1.),vec3(1.,.85,.65),h3(g+5.))*(.25+2.6*b)*exp(-l*l*(36.-14.*b));}}return c;}
#define UV vec2 u=gl_FragCoord.xy/R.x;u.y=R.y/R.x-u.y;
#define OUT(c) o=vec4(pow(aces(max(c,0.)),vec3(1./2.2))+(h1(gl_FragCoord.xy)-.5)*.010,1)
`;

// A black hole: the light bends around it, so the far side of the glowing disk is seen above and below.
S.blackhole=D3+`
vec4 disk(vec3 q,vec3 v){float r=length(q.xz);if(r<2.5||r>10.5)return vec4(0);
 float a=atan(q.z,q.x)+7.5/sqrt(r)+r*.10;vec2 w=vec2(cos(a),sin(a));
 float s=n3(vec3(r*3.2,w*2.1))*.5+n3(vec3(r*8.,w*3.6+4.))*.32+n3(vec3(r*19.,w*6.+9.))*.18;
 float band=smoothstep(2.5,3.1,r)*smoothstep(10.5,5.,r);float dens=band*smoothstep(.22,.74,s+.16*band);
 float t=pow(3.0/r,1.15);vec3 c=mix(hex(0xa82a08),hex(0xff8a2a),smoothstep(.22,.62,t));c=mix(c,hex(0xffe2b0),smoothstep(.55,1.,t));
 vec3 tan_=normalize(vec3(-q.z,0.,q.x));float b=1./(1.-.46*dot(tan_,-v));
 return vec4(c*(.35+2.3*s*s)*pow(t,1.3)*pow(b,3.2)*4.2,dens);}
void main(){UV vec2 p=(u-vec2(.735,.292))*vec2(1,-1);p=rot(-.30)*p;
 vec3 ro=vec3(0,2.55,-24.);vec3 F=normalize(-ro),X=normalize(cross(vec3(0,1,0),F)),Y=cross(F,X);
 vec3 v=normalize(p.x*X+p.y*Y+.80*F),q=ro;float h2=dot(cross(q,v),cross(q,v));
 vec3 c=vec3(0);float T=1.,gl=0.;bool in_=false;
 for(int i=0;i<520;i++){float r=length(q);if(r<1.02){in_=true;break;}if(r>40.&&dot(q,v)>0.)break;
  float dt=clamp(.045*r,.03,1.);vec3 pq=q;v+=-1.5*h2*q/pow(r,5.)*dt;q+=v*dt;
  gl+=dt*exp(-abs(q.y)*2.6)*smoothstep(11.,3.,length(q.xz))*smoothstep(1.4,2.8,length(q.xz))*T;
  if(pq.y*q.y<0.){vec3 hit=mix(pq,q,pq.y/(pq.y-q.y));vec4 d=disk(hit,normalize(v));c+=T*d.rgb*d.a;T*=1.-.90*d.a;}}
 c+=gl*hex(0xff8a3a)*.055;
 if(!in_){vec3 d=normalize(v);float n=fb3(d*3.2+3.);vec3 bg=stars(d,.032)*.8+hex(0x2a3a7a)*.22*smoothstep(.42,.8,n)+hex(0x7a3048)*.20*smoothstep(.45,.8,fb3(d*2.6+11.));c+=T*bg;}
 OUT(c*1.05);}`;

// A wet street of a big night city, one person under an umbrella.
S.neon=D3+`
const float L=4.4;
vec3 tint(float h){return h<.28?hex(0xff2a8a):h<.52?hex(0x18e0ff):h<.70?hex(0xffa02a):h<.86?hex(0xa24bff):hex(0x2affb0);}
vec2 id(vec3 p){return vec2(floor(p.z/L),p.x<0.?-1.:1.);}
float front(vec2 i){return 2.9+1.3*h1(i*3.7+2.);}
float tall(vec2 i){return 6.+17.*h1(i*5.1+8.);}
vec4 sign_(vec2 i,int k){float a=h1(i+float(k)*13.1+.5),b=h1(i*2.3+float(k)*7.7);if(a<.24)return vec4(0,-9.,0,0);return vec4(front(i)-.42,1.9+float(k)*2.5+1.0*b,(b-.5)*2.4,.62+.55*a);}
vec2 man(vec3 p){vec3 q=p-vec3(1.02,0,9.6);if(length(q-vec3(0,1,0))>2.2)return vec2(length(q-vec3(0,1,0))-1.6,9);
 float d=caps(q,vec3(-.09,.06,.05),vec3(-.07,.78,0),.085);d=min(d,caps(q,vec3(.13,.06,-.12),vec3(.07,.78,0),.085));
 d=smin(d,caps(q,vec3(0,.72,0),vec3(0,1.30,0),.17+.04*(1.3-q.y)),.10);d=smin(d,caps(q,vec3(.16,1.28,0),vec3(.24,1.02,-.16),.06),.06);d=min(d,length(q-vec3(0,1.60,0))-.115);
 d=min(d,caps(q,vec3(.20,1.05,-.18),vec3(.10,2.1,-.05),.013));
 vec3 e=q-vec3(.10,1.62,-.05);float a=atan(e.z,e.x);float s=abs(length(e/vec3(.80,.52,.80))-1.)*.5-.012;s=max(s,-(e.y-.13-.035*cos(a*8.)));d=min(d,s);return vec2(d,8);}
vec2 map(vec3 p){vec2 i=id(p);float s=i.y,z=mod(p.z,L)-L*.5;vec3 q=vec3(p.x*s,p.y,z);
 float f=front(i),t=tall(i);float d=box(q-vec3(f+3.,t*.5,0),vec3(3.,t*.5,L*.5-.14));
 d=min(d,box(q-vec3(f+.9,t*.72,0),vec3(1.2,.12,L*.5-.05)));
 float m=1.;for(int k=0;k<3;k++){vec4 g=sign_(i,k);if(g.y<0.)continue;float e=box(q-g.xyz,vec3(.34,g.w,.05));if(e<d){d=e;m=2.+float(k);}}
 float edge=L*.5-abs(z)+.10;d=min(d,edge+.02<d?edge:d);
 vec2 h=man(p);if(h.x<d&&h.y<9.)return h;return vec2(min(d,h.x),m);}
float glyph(vec2 g,float s){vec2 i=floor(g),f=fract(g);float r=0.;for(int k=0;k<5;k++){float a=h1(i+s+float(k)*3.3),b=h1(i+s+float(k)*5.9+1.);
  if(a<.5)r=max(r,step(abs(f.y-(.18+.16*floor(b*5.))),.055)*step(.14,f.x)*step(f.x,.86));else r=max(r,step(abs(f.x-(.18+.16*floor(b*5.))),.055)*step(.14,f.y)*step(f.y,.86));}return r;}
vec3 shade(vec3 p,vec3 rd,float m){vec2 i=id(p);float s=i.y,z=mod(p.z,L)-L*.5;vec3 q=vec3(p.x*s,p.y,z);
 if(m>7.5){vec3 n;vec2 e=vec2(.004,0);n=normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));
  float r=pow(1.-max(0.,dot(n,-rd)),2.);return vec3(.004,.005,.010)+r*(hex(0xff3a9a)*max(0.,.35+n.x)*.9+hex(0x30d8ff)*max(0.,.35-n.x)*.9)+hex(0xffd0a0)*.10*max(0.,n.y)*r;}
 if(m>1.5){int k=int(m-2.);vec4 g=sign_(i,k);vec3 e=q-g.xyz;vec3 t=tint(h1(i*1.9+float(k)*4.1));if(abs(e.z)<.045)return t*.25;
  float n=floor(g.w*2./.56);vec2 w=vec2(e.x*s/.56+.5,(e.y+g.w)/(2.*g.w)*n);float gl=w.x>0.&&w.x<1.?glyph(w,h1(i)*40.+float(k)):0.;
  float rim=step(.295,abs(e.x))+step(g.w-.045,abs(e.y));bool inv=h1(i*7.1+float(k))>.68;
  return inv?t*(1.-gl)*1.7:t*.10+mix(t,vec3(1.),.42)*max(gl,min(rim,1.)*.8)*3.0;}
 float side=abs(q.z)>L*.5-.16?1.:0.;vec2 w=side>.5?vec2(q.x*3.4,p.y*2.9):vec2(p.z*3.4,p.y*2.9);vec2 g=floor(w),f=fract(w);
 float r=h1(g*1.31+i*17.);float lit=step(.66,r)*step(.14,f.x)*step(f.x,.86)*step(.20,f.y)*step(f.y,.80);
 vec3 wc=h1(i*9.3)<.45?hex(0xffc27a):h1(i*9.3)<.75?hex(0x7ad8ff):hex(0xff8ac8);vec3 c=vec3(.010,.012,.022)*(1.+.8*h1(floor(w*vec2(3.,1.))));
 c+=wc*lit*(.06+.75*pow(h1(g+3.+i),4.))*(.45+.55*f.y)*(.6+.4*n2(w*6.));c*=1.-.5*step(.90,fract(p.y*2.9/3.));c+=wc*.012*step(.9,fract(p.y*2.9/3.));
 if(p.y<1.5&&side<.5){float sh=step(.12,fract(p.z*.9))*step(p.y,1.25)*step(.15,p.y);float sw=h1(vec2(floor(p.z*.9),s));float shelf=step(.16,fract(p.y*3.6))*(.35+.65*step(.45,h1(floor(vec2(p.z*9.,p.y*3.6)))));c+=mix(hex(0xffc890),tint(sw),step(.5,sw)*.8)*sh*shelf*(.05+.30*pow(h1(vec2(floor(p.z*.9)+7.,s)),2.))*(.4+.6*p.y);}
 for(int k=0;k<3;k++){vec4 e=sign_(i,k);if(e.y<0.)continue;float d=length(vec3(q.x-e.x,max(abs(q.y-e.y)-e.w,0.),q.z-e.z));c+=tint(h1(i*1.9+float(k)*4.1))*.050/(.10+d*d);}
 return c;}
vec3 sky(vec3 d){return mix(hex(0xc0307a)*.55,hex(0x141046)*.30,smoothstep(-.02,.42,d.y))+hex(0x30b0ff)*.25*exp(-abs(d.y)*9.);}
vec3 trace(vec3 ro,vec3 rd,int n,out float t){t=0.;vec3 gl=vec3(0);float m=0.;bool hit=false;
 for(int i=0;i<n;i++){vec3 p=ro+rd*t;vec2 h=map(p);if(h.x<.0025*(1.+t*.12)){m=h.y;hit=true;break;}
  vec2 c=id(p);for(int k=0;k<3;k++){vec4 e=sign_(c,k);if(e.y<0.)continue;vec3 q=vec3(p.x*c.y,p.y,mod(p.z,L)-L*.5);float d=length(vec3(q.x-e.x,max(abs(q.y-e.y)-e.w,0.),q.z-e.z));gl+=tint(h1(c*1.9+float(k)*4.1))*.0042/(.05+d*d)*min(h.x,1.)*exp(-t*.03);}
  t+=min(h.x*.92,1.6);if(t>95.)break;}
 vec3 s=sky(rd);vec3 c=hit?shade(ro+rd*t,rd,m):s;float f=1.-exp(-max(0.,t-6.)*.026);c=mix(c,sky(vec3(rd.x,max(rd.y,0.)*.6,rd.z)),hit?f:0.);return c+gl;}
void main(){UV vec2 p=(u-vec2(.660,.395))*vec2(1,-1);vec3 ro=vec3(.35,1.32,0.),rd=normalize(vec3(p,.62));rd.yz=rot(-.03)*rd.yz;
 float t;vec3 c=trace(ro,rd,190,t);
 float tg=-ro.y/rd.y;if(rd.y<0.&&tg<t){vec3 g=ro+rd*tg;float wet=smoothstep(.36,.62,fbm(g.xz*vec2(.8,.45)+4.));
  float k=.010+.05*(1.-wet);vec2 nn=vec2(n2(g.xz*vec2(9.,5.))-n2(g.xz*vec2(9.,5.)+3.7),n2(g.xz*vec2(7.,6.)+9.)-n2(g.xz*vec2(7.,6.)+15.));
  vec3 n=normalize(vec3(nn.x*k*2.2,1.,nn.y*k*2.));vec3 r=reflect(rd,n);float t2;vec3 rc=trace(g+vec3(0,.01,0),r,120,t2);
  float fr=.10+.90*pow(1.-max(0.,-rd.y),4.);vec3 a=vec3(.008,.009,.016)*(.6+.8*n2(g.xz*40.));
  a+=hex(0xffffff)*.03*step(abs(g.x),.06)*step(.5,fract(g.z*.35));c=a+rc*fr*(.35+.75*wet);float f=1.-exp(-max(0.,tg-6.)*.026);c=mix(c,sky(vec3(rd.x,0.,rd.z)),f*.8);}
 vec2 q=u*vec2(150.,9.)+vec2(u.y*14.,0.);float rn=h1(floor(q)+3.);c+=vec3(.5,.6,.9)*.050*step(.86,rn)*smoothstep(.5,.0,abs(fract(q.x)-.5))*smoothstep(0.,.6,fract(q.y+rn*7.))*smoothstep(1.,.6,fract(q.y+rn*7.));
 OUT(c*1.12);}`;

// Mercury: drops of liquid metal in a dark studio.
S.mercury=D3+`
float map(vec3 p){float d=1e5;p+=.035*sin(p.yzx*3.1+vec3(0.,1.,2.));
 vec4 b[9];b[0]=vec4(.10,.05,0.,1.02);b[1]=vec4(1.25,.75,-.1,.70);b[2]=vec4(-.95,-.72,.1,.56);b[3]=vec4(1.0,-.95,-.25,.62);b[4]=vec4(-.72,1.02,.2,.36);b[5]=vec4(-1.95,-.20,-.1,.27);b[6]=vec4(2.1,-.25,.3,.52);b[7]=vec4(-1.72,-1.35,.1,.22);b[8]=vec4(.25,1.55,-.2,.30);
 for(int i=0;i<9;i++)d=smin(d,length(p-b[i].xyz)-b[i].w,.62);
 d=min(d,length(p-vec3(-2.75,.72,.1))-.15);d=min(d,length(p-vec3(-1.35,1.62,-.1))-.12);d=min(d,length(p-vec3(-2.95,-1.05,0.))-.085);d=min(d,length(p-vec3(-3.75,-.35,.1))-.06);return d;}
vec3 nor(vec3 p){vec2 e=vec2(.0015,0);return normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));}
vec3 env(vec3 d){float a=d.y+.18*sin(d.x*2.4+.6);vec3 c=mix(hex(0x0b0d1c),hex(0x3a3f6c),smoothstep(-.8,.8,a));c+=hex(0x6a5cff)*.30*smoothstep(-.2,.9,d.x*.6+a*.5);
 c+=vec3(1.,.98,.95)*(2.6*smoothstep(.46,.66,a)*smoothstep(1.02,.74,a));c+=hex(0x4a7bff)*1.7*smoothstep(.08,.16,a)*smoothstep(.30,.22,a);
 c+=hex(0xff4a9e)*1.5*smoothstep(-.44,-.32,a)*smoothstep(-.10,-.22,a)*smoothstep(-.6,.4,d.x);c+=hex(0xffa050)*2.2*smoothstep(.72,.96,d.x)*smoothstep(-.7,.0,d.y);
 c+=hex(0x35e0ff)*1.3*smoothstep(.75,.98,-d.x)*smoothstep(-.5,.3,d.y);return c;}
void main(){UV vec2 p=(u-vec2(.715,.300))*vec2(1,-1);vec3 ro=vec3(0,0,-8.),rd=normalize(vec3(p,.80));
 vec3 bg=mix(hex(0x02030a),hex(0x161a3a),exp(-dot(p,p)*9.))+hex(0x5a2a80)*.16*exp(-pow(length(p-vec2(.12,-.18))*4.2,2.))+hex(0x2a5ac0)*.13*exp(-pow(length(p-vec2(-.2,.18))*4.,2.));
 vec3 c=bg,w=vec3(1);vec3 q=ro,d=rd;
 for(int b=0;b<3;b++){float t=b==0?0.:.05;bool hit=false;for(int i=0;i<260;i++){float h=map(q+d*t);if(h<.0008){hit=true;break;}t+=h*.55;if(t>14.)break;}
  if(!hit){c=b==0?bg:c+w*env(d);w=vec3(0);break;}if(b==0)c=vec3(0);
  q+=d*t;vec3 n=nor(q);float fr=pow(1.-max(0.,dot(n,-d)),4.);float ph=dot(n,-d)*1.5+q.y*.16+q.x*.10;vec3 ir=.5+.5*cos(6.28318*(ph+vec3(0.,.33,.67)));
  w*=mix(vec3(.88,.90,.96),.50+.70*ir,.42)*(1.-.10*fr);d=reflect(d,n);}
 c+=w*env(d)*.5;OUT(c*.92);}`;

// Plates of black volcanic glass on a river of fire.
S.lava=D3+`
vec2 h22(vec2 p){return vec2(h1(p),h1(p+37.7));}
vec4 vor(vec2 x){vec2 n=floor(x),f=fract(x),mg,mr;float md=8.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+.12+.76*h22(n+g)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}
 md=8.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j),r=g+.12+.76*h22(n+g)-f;if(dot(mr-r,mr-r)>1e-5)md=min(md,dot(.5*(mr+r),normalize(r-mr)));}return vec4(md,n+mg,0);}
vec2 warp(vec2 p){return p+.16*vec2(n2(p*2.3)-.5,n2(p*2.3+9.)-.5)+.05*vec2(n2(p*8.)-.5,n2(p*8.+5.)-.5);}
float hgt(vec2 p,out float e,out vec2 id){vec4 v=vor(warp(p));e=v.x;id=v.yz;float w=.020+.042*n2(p*1.1+3.);float k=smoothstep(w,w+.13,e);
 float top=.24+.16*h1(id+.3)+dot(fract(p)-.5,h22(id)-.5)*.10;float r=fbm(p*3.6)*.13+fbm(p*11.)*.022;return k*(top+r)+(1.-k)*.018*n2(p*9.);}
float H(vec2 p){float e;vec2 i;return hgt(p,e,i);}
void main(){UV vec2 p=(u-vec2(.60,.30))*vec2(1,-1);vec3 ro=vec3(0,4.4,-3.5);vec3 F=normalize(vec3(.15,0.,.35)-ro),X=normalize(cross(vec3(0,1,0),F)),Y=cross(F,X);
 vec3 rd=normalize(p.x*X+p.y*Y+.86*F);float t=(ro.y-.62)/-rd.y;float s=0.;for(int i=0;i<260;i++){vec3 q=ro+rd*t;float h=q.y-H(q.xz);if(h<.0006)break;t+=max(h*.24,.0006);}
 vec3 q=ro+rd*t;float e;vec2 id;float h=hgt(q.xz,e,id);vec2 k=vec2(.004,0);vec3 n=normalize(vec3(H(q.xz-k)-H(q.xz+k),2.*k.x,H(q.xz-k.yx)-H(q.xz+k.yx)));
 float hot=smoothstep(-2.4,1.6,q.x)*.75+.25;float melt=smoothstep(.10,.018,h);
 float fl=fbm(q.xz*3.+vec2(fbm(q.xz*2.),0.)*2.2);vec3 fire=mix(hex(0xd01c02),hex(0xff7a10),smoothstep(.28,.52,fl));fire=mix(fire,hex(0xffe08a),smoothstep(.50,.72,fl));fire*=1.4+3.4*fl;
 float crust=smoothstep(.58,.36,n2(q.xz*11.)+.3*fl);fire*=1.-.55*crust;
 vec3 L=normalize(vec3(-.5,.75,.35)),Vv=-rd;vec3 r=reflect(rd,n);
 vec3 rock=vec3(.012,.012,.016)+hex(0x8aa0d0)*.040*max(0.,dot(n,L))+hex(0xa8c0ff)*.20*pow(max(0.,dot(r,L)),14.)+hex(0x90a8e8)*.05*pow(1.-max(0.,dot(n,Vv)),3.);
 float nearby=exp(-e*13.);rock+=hex(0xff4a0c)*hot*(nearby*(.12+.75*max(0.,1.-n.y))*.62+.008);rock+=hex(0xff6a18)*hot*.62*max(0.,1.-n.y)*exp(-h*11.);
 float hair=smoothstep(.035,.0,abs(fbm(q.xz*3.7+id)-.5))*smoothstep(.55,.75,n2(q.xz*1.7+id*3.));rock+=hex(0xff5010)*hair*hot*1.5;
 vec3 c=mix(rock,fire*hot,melt);float f=smoothstep(4.5,9.5,t);c=mix(c,hex(0x5a1604)*.35,f);
 for(int i=0;i<3;i++){float z=34.+22.*float(i);vec2 g=u*z+vec2(3.*float(i),0.);vec2 gi=floor(g);float a=h1(gi+float(i)*5.);if(a>.955){vec2 o2=h22(gi)*.6+.2;vec2 dd=(fract(g)-o2)*vec2(1.,.75);c+=hex(0xff9a3a)*2.4*exp(-dot(dd,dd)*(230.-60.*float(i)))*smoothstep(.15,.75,u.x);}}
 OUT(c*1.1);}`;

// The eye of a dragon among its scales; the fire is inside.
S.dragon=D3+`
const float N=46.;
vec2 h22(vec2 p){p.x=mod(p.x,N);return vec2(h1(p+.5),h1(p+37.7));}
vec2 lid(vec2 p){float x=clamp(p.x/.178,-1.,1.);float k=pow(max(0.,1.-x*x),.72);return vec2(.098*k*(1.-.22*x),.074*k*(1.+.18*x));}
vec4 vor(vec2 x){vec2 n=floor(x),f=fract(x),mg,mr;float md=8.;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j);vec2 c=n+g;vec2 r=g+vec2(.5+.5*mod(c.y,2.)-.25,.5)+.30*(h22(c)-.5)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}
 float d1=md;md=8.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j);vec2 c=n+g;vec2 r=g+vec2(.5+.5*mod(c.y,2.)-.25,.5)+.30*(h22(c)-.5)-f;if(dot(mr-r,mr-r)>1e-5)md=min(md,dot(.5*(mr+r),normalize(r-mr)));}
 vec2 id=n+mg;id.x=mod(id.x,N);return vec4(md,mr.y,id);}
vec2 toS(vec2 p){vec2 q=p/vec2(.178,.092);q.y*=1.+.10*q.x;float e=length(q);return vec2(atan(q.y,q.x)/6.28318*N,log(e)*N/6.28318*.92);}
float H(vec2 p){vec2 s=toS(p);vec4 v=vor(s);float g=exp(s.y/N*6.28318/.92);float k=smoothstep(0.,.30,v.x);float dome=pow(k,.55)*(.72+.5*(-v.y));float keel=.12*smoothstep(.10,0.,abs(fract(s.x)-.5)*.0+abs(v.y)*.0);
 float ridge=.55*exp(-pow((g-1.32)*4.2,2.))+.35*exp(-pow((g-2.35-.4*p.x)*2.2,2.))*smoothstep(.02,-.10,p.y);
 return (dome*(.34+.30*h1(v.zw+2.))+.05*fbm(p*70.)+keel)*.034*g+ridge*.050;}
void main(){UV vec2 p=u-vec2(.735,.305);p=rot(.20)*p;vec2 l=lid(p);float in_=p.y<0.?-p.y-l.x:p.y-l.y;if(abs(p.x)>.178)in_=max(in_,abs(p.x)-.178);
 vec3 c;
 float ex=length(p/vec2(.178,.092));
 {vec2 k=vec2(.0012,0);vec2 g=vec2(H(p+k)-H(p-k),H(p+k.yx)-H(p-k.yx))/(2.*k.x);vec3 n=normalize(vec3(-g,1.));vec2 s=toS(p);vec4 v=vor(s);float r=h1(v.zw+7.);
  vec3 base=mix(hex(0x0c1a22),hex(0x173a3a),r)*.55;base=mix(base,hex(0x3a1210)*.7,smoothstep(.72,1.,r));
  vec3 E=normalize(vec3(-p*2.6,.10));float fall=1./(1.+pow(max(0.,ex-1.)*1.35,2.)*2.2);
  float key=max(0.,dot(n,normalize(vec3(.55,-.72,.42))));float rim=max(0.,dot(n,normalize(vec3(-.75,-.30,.30))));
  vec3 h=normalize(normalize(vec3(.55,-.72,.42))+vec3(0,0,1)),h2=normalize(normalize(vec3(-.75,-.30,.30))+vec3(0,0,1));
  c=base*(.05+.9*key)+hex(0xffc890)*.38*pow(max(0.,dot(n,h)),26.)*key;c+=base*hex(0x60b0ff)*1.0*rim+hex(0x70b8ff)*.30*pow(max(0.,dot(n,h2)),30.);
  c+=hex(0xff6a18)*fall*(.05+.95*pow(max(0.,dot(n,E)),1.4))*.62*(.4+r*.6);
  float gr=smoothstep(.0,.16,v.x);c*=.18+.82*gr;c*=.25+.75*smoothstep(.0,.05,in_);c*=mix(1.,.45,smoothstep(1.9,4.4,ex)); }
 float a=smoothstep(.0016,-.0016,in_);
 if(a>0.){float r=length(p);float an=atan(p.y,p.x);float R0=.105;float f=0.;for(int i=0;i<4;i++){float k=float(i);f+=n2(vec2(an*(9.+13.*k)+sin(r*60.+k)*.35,r*(16.+10.*k)+k*7.))/(1.5+k);}
  f/=1.55;float t=r/R0;vec3 ir=mix(hex(0xfff0a0),hex(0xffb020),smoothstep(.12,.45,t));ir=mix(ir,hex(0xe04a08),smoothstep(.38,.80,t));ir=mix(ir,hex(0x3a0802),smoothstep(.76,1.02,t));
  ir*=.35+1.9*pow(f,1.6)*1.5;ir+=hex(0xffe070)*.5*smoothstep(.62,.85,f)*(1.-t);vec3 scl=mix(hex(0x401004),hex(0x120402),smoothstep(1.,1.7,t))*(.5+.9*fbm(p*60.));
  vec3 e=mix(ir*1.9,scl,smoothstep(.98,1.06,t));float w=.0175*pow(max(0.,1.-pow(abs(p.y)/.098,2.)),.8);float sl=smoothstep(w+.0045,w-.0008,abs(p.x+.002*sin(p.y*60.)));e+=hex(0xffc040)*1.1*exp(-abs(abs(p.x)-w)*170.)*(1.-t)*1.2;e=mix(e,vec3(.0015,.001,.001),sl);
  float sh=smoothstep(0.,.048,l.x+p.y);e*=.10+.90*sh;e*=.45+.55*smoothstep(0.,.018,l.y-p.y);
  vec2 q=p-vec2(.034,-.036);q=rot(-.5)*q;float hl=smoothstep(.0165,.0125,length(q*vec2(1.,1.55)));e+=vec3(.95,.98,1.)*2.6*hl*(.65+.35*smoothstep(-.01,.012,q.y));e+=hex(0xa0c8ff)*.42*smoothstep(.0085,.004,length(p-vec2(-.040,.034)));
  float tear=exp(-pow((l.y-p.y-.0045)*330.,2.));e+=hex(0xffd8a0)*.9*tear*smoothstep(.16,.02,abs(p.x-.02));c=mix(c,e,a);}
 for(int i=0;i<3;i++){float z=30.+18.*float(i);vec2 g=u*z+3.*float(i);vec2 gi=floor(g);if(h1(gi+float(i)*5.)>.955){vec2 dd=fract(g)-vec2(h1(gi+2.),h1(gi+4.))*.6-.2;c+=hex(0xff9038)*1.7*exp(-dot(dd,dd)*200.)*smoothstep(.25,.7,u.x);}}
 OUT(c*1.15);}`;

// Light that spills over its edges: a blurred copy of the bright parts is laid over the picture.
const BLOOM={blackhole:.55,neon:.60,mercury:.22,lava:.50,dragon:.38};
const plain=window.make;
window.make=(name)=>{if(!BLOOM[name])return plain(name);
 const s=gl(name),c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(s,0,0,W,H);
 const base=document.createElement('canvas');base.width=W;base.height=H;base.getContext('2d').drawImage(c,0,0);
 x.globalCompositeOperation='screen';for(const [blur,part] of [[7,.45],[24,.40],[70,.35]]){x.globalAlpha=BLOOM[name]*part*1.6;x.filter=`brightness(.82) contrast(1.9) blur(${blur}px)`;x.drawImage(base,0,0);}
 return c.toDataURL('image/webp',.88);};
