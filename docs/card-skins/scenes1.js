// Shader backgrounds
S.mount=`
float ridge(float x){float d=max(0.,abs(x-.67)-.018);return .125+.34*(1.-exp(-d*2.7))+.010*(fbm(vec2(x*26.,3.))-.5);}
void main(){vec2 u=gl_FragCoord.xy/R.x;u.y=R.y/R.x-u.y;
 vec3 sky=ramp5(u.y/.43,hex(0x2c1c50),hex(0x6a2f74),hex(0xc74d82),hex(0xff8f78),hex(0xffd09a));
 float st=fbm(vec2(u.x*3.2+2.,u.y*24.))*fbm(vec2(u.x*1.4,u.y*9.+4.));sky=mix(sky,hex(0xffb0a0),smoothstep(.22,.46,st)*.55*smoothstep(.02,.2,u.y));
 sky+=hex(0xffc890)*.55*exp(-length((u-vec2(.93,.36))*vec2(1.,1.5))*4.6);
 float st2=h1(floor(u*430.));sky+=step(.9975,st2)*smoothstep(.17,.0,u.y)*.75;
 vec3 c=sky;float r=ridge(u.x);
 float ma=smoothstep(r-.0012,r+.0012,u.y);
 float ang=(u.x-.67)/(u.y-.03);float g=fbm(vec2(ang*13.,u.y*9.));float g2=fbm(vec2(ang*30.+7.,u.y*16.));
 float side=smoothstep(-.35,.45,ang+(g-.5)*1.5);
 vec3 rock=mix(hex(0x37305f),hex(0x9a5a86),side);rock*=.72+.62*g2;
 vec3 snow=mix(hex(0x8d86c4),hex(0xffe0d2),smoothstep(-.12,.35,ang+(g-.48)*1.7));
 float sl=.255+.10*(g-.5)*2.+.05*(g2-.5);float sn=smoothstep(sl+.012,sl-.012,u.y);float cut=smoothstep(.62,.50,g2+ .9*(u.y-.16));
 vec3 m=mix(rock,snow,sn*cut);m=mix(m,hex(0xf08d8a),smoothstep(.25,.43,u.y)*.72);
 c=mix(c,m,ma);
 float h2=.385+.03*fbm(vec2(u.x*5.,1.))-.012*sin(u.x*9.);c=mix(c,mix(hex(0x6c3a72),hex(0xc4647e),smoothstep(.36,.43,u.y)),smoothstep(h2,h2+.002,u.y));
 c+=(h1(gl_FragCoord.xy)-.5)*.014;o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1);}`;
S.storm=`
void main(){vec2 u=gl_FragCoord.xy/R.x;u.y=R.y/R.x-u.y;vec2 e=vec2(.73,.165);vec2 d=(u-e)*vec2(1.,2.05);float r=length(d),a=atan(d.y,d.x);
 float sw=a+1.35*log(r+.05);vec2 q=vec2(cos(sw),sin(sw))*(1.1+r*4.2);
 float f=fbm(q*1.7+3.),f2=fbm(q*3.9+vec2(f*2.2,1.)),f3=fbm(vec2(sw*2.4,r*16.)+f);
 float dens=f*.55+f2*.35+f3*.2;
 float core=exp(-r*7.2),mid=exp(-r*2.5);
 vec3 c=ramp5(dens*1.05-.16+core*.8,hex(0x0a0308),hex(0x3a0610),hex(0xa3141a),hex(0xff5b24),hex(0xffdf9a));
 c*=.30+1.15*mid+.25*smoothstep(.1,.5,u.x);
 c+=hex(0xffb35a)*core*1.25*(.6+.6*f2);
 c=mix(c,hex(0x0b1230)*(.5+1.2*f2),smoothstep(.45,.0,u.x)*.55);
 float hz=smoothstep(.27,.405,u.y);c=mix(c,mix(hex(0xb7301a),hex(0xffa84a),smoothstep(.33,.405,u.y))*(.55+.5*mid+.5*f2),hz*.78);
 c+=(h1(gl_FragCoord.xy)-.5)*.014;o=vec4(pow(clamp(c*1.12,0.,1.),vec3(1./2.2)),1);}`;
S.mask=`
float el(vec3 p,vec3 r){float k=length(p/r);return k*(k-1.)/length(p/(r*r));}
float sm(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float cyl(vec3 p,vec3 c,vec3 ax,float r,float h,float rr){vec3 q=p-c;float y=dot(q,ax);float x=length(q-ax*y);vec2 d=vec2(x-r+rr,abs(y)-h+rr);return min(max(d.x,d.y),0.)+length(max(d,0.))-rr;}
float tor(vec3 p,vec3 c,vec3 ax,float r,float w){vec3 q=p-c;float y=dot(q,ax);float x=length(q-ax*y)-r;return length(vec2(x,y))-w;}
vec2 mn(vec2 a,vec2 b){return a.x<b.x?a:b;}
vec2 map(vec3 p){vec3 s=vec3(abs(p.x),p.yz);
 float head=el(p-vec3(0,.02,0),vec3(.74,.96,.80));
 float cheek=el(s-vec3(.30,-.36,.44),vec3(.34,.36,.36));
 vec3 fa=normalize(vec3(0,-.34,1.));
 float sn=cyl(p,vec3(0,-.42,.80),fa,.27,.26,.09);
 float body=sm(sm(head,cheek,.22),sn,.20);
 vec3 en=normalize(vec3(.40,.07,1.));vec3 ec=vec3(.325,.17,.685);
 body=sm(body,cyl(s,ec-en*.06,en,.285,.10,.05),.09);
 body=min(body,tor(p,vec3(0,.42,.60),normalize(vec3(0,1.,.55)),.02,.03));
 vec2 res=vec2(body,1.);
 res=mn(res,vec2(tor(s,ec+en*.055,en,.245,.036),2.));
 res=mn(res,vec2(max(el(s-(ec-en*.10),vec3(.31)),-.0),3.));
 vec3 fc=vec3(0,-.42,.80)+fa*.36;float can=cyl(p,fc,fa,.34,.135,.03);vec3 q=p-fc;float y=dot(q,fa);can-=.009*cos(y*92.)*smoothstep(.30,.34,length(q-fa*y));
 res=mn(res,vec2(can,2.));
 float x=length(q-fa*y);float grill=max(cyl(p,fc+fa*.14,fa,.255,.02,.01),-(abs(mod(x,.062)-.031)-.013));res=mn(res,vec2(grill,4.));
 float st=max(abs(el(p-vec3(0,.02,0),vec3(.76,.98,.82)))-.014,abs(p.y-.10-.10*p.z)-.055);res=mn(res,vec2(max(st,p.z-.62),4.));
 float w=.030*sin(p.y*9.+p.x*5.+2.*n2(p.xy*3.))+.05*(fbm(p.xy*2.2+p.z)-.5);
 float hood=abs(el(p-vec3(0,.10,-.22),vec3(1.10,1.34,1.12))+w)-.035;hood=max(hood,-el(p-vec3(0,-.10,1.05),vec3(.90,1.16,1.05)));
 float sh=el(p-vec3(0,-1.95,-.25),vec3(2.0,.95,1.05))+w*1.3;hood=sm(hood,sh,.35);
 res=mn(res,vec2(hood*.8,5.));return res;}
vec3 nor(vec3 p){vec2 e=vec2(.0012,0);return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));}
float shd(vec3 p,vec3 l){float r=1.,t=.03;for(int i=0;i<36;i++){float h=map(p+l*t).x;r=min(r,9.*h/t);t+=clamp(h,.02,.2);if(r<.01||t>4.)break;}return clamp(r,0.,1.);}
vec3 env(vec3 d){float h=d.y;vec3 c=mix(hex(0xff7a22)*1.7,hex(0x0a2a33),smoothstep(-.10,.50,h));c*=.16+.84*smoothstep(-.62,-.02,h);float b=step(h,.10+.16*step(.45,h1(vec2(floor(atan(d.x,d.z)*9.),2.)))*1.);c=mix(c,hex(0x140805),b*step(-.12,h)*.92);c+=hex(0xffd08a)*2.6*exp(-pow(length(d-normalize(vec3(.55,-.05,.8)))*4.2,2.));return c;}
void main(){vec3 acc=vec3(0);vec2 uu=gl_FragCoord.xy/R.x;uu.y=R.y/R.x-uu.y;
 for(int a=0;a<4;a++){vec2 j=vec2(float(a%2),float(a/2))*.5-.25;vec2 p=(gl_FragCoord.xy+j)/R.x-vec2(.735,.315);
 vec3 ro=vec3(-1.55,.12,4.3),ta=vec3(0,-.10,0);vec3 f=normalize(ta-ro),r=normalize(cross(f,vec3(0,1,0))),up=cross(r,f);vec3 rd=normalize(f*1.10+r*p.x+up*p.y);
 float t=2.4;vec2 h;bool hit=false;for(int i=0;i<110;i++){h=map(ro+rd*t);if(h.x<.0009*t){hit=true;break;}t+=h.x*.8;if(t>9.)break;}
 float sm1=fbm(uu*vec2(4.,6.)+vec2(0.,1.)),sm2=fbm(uu*vec2(9.,12.)+sm1*2.);
 vec3 c=mix(hex(0x03080b),hex(0x12323a),smoothstep(.25,.8,sm1*.6+sm2*.4))*.75;c+=hex(0xff6a1c)*.55*exp(-length((uu-vec2(1.0,.60))*vec2(1.,1.3))*3.0)*(.35+1.3*sm2);
 if(hit){vec3 P=ro+rd*t,n=nor(P);float m=h.y;
  vec3 L1=normalize(vec3(1.9,-.35,1.1)),L2=normalize(vec3(-1.6,1.1,.35)),L3=normalize(vec3(-.4,.7,1.));
  vec3 al=m<1.5?hex(0x23282a):m<2.5?hex(0x4a5152):m<3.5?vec3(.004):m<4.5?hex(0x121414):hex(0x23302c);
  if(m>4.5)al*=.7+.6*n2(P.xy*60.)*n2(P.yx*47.);if(m<1.5)al*=.85+.3*n2(P.xy*40.);
  float rough=m<1.5?26.:m<2.5?48.:m<3.5?220.:14.;
  float ao=clamp(map(P+n*.12).x/.12,0.,1.)*.6+.4*clamp(map(P+n*.3).x/.3,0.,1.);
  vec3 lc1=hex(0xff7a28)*3.6,lc2=hex(0x5fd8e6)*1.7,lc3=hex(0x9fb8c0)*.62;
  float s1=shd(P+n*.01,L1),s2=shd(P+n*.01,L2);
  c=al*(lc1*max(0.,dot(n,L1))*s1+lc2*max(0.,dot(n,L2))*s2+lc3*max(0.,dot(n,L3))*ao+.05*ao);
  float ks=m<1.5?.10:m<2.5?.34:m<3.5?.5:.025;
  c+=ks*(lc1*pow(max(0.,dot(reflect(rd,n),L1)),rough)*s1+lc2*pow(max(0.,dot(reflect(rd,n),L2)),rough)*s2+lc3*pow(max(0.,dot(reflect(rd,n),L3)),rough)*.8);
  float fr=pow(1.-max(0.,dot(-rd,n)),4.);c+=fr*(m>4.5?.10:.22)*mix(lc2,lc1,smoothstep(-.3,.5,n.x))*ao*.5;
  if(m>2.5&&m<3.5){vec3 rf=reflect(rd,n);c=env(rf)*(.55+.9*fr)+vec3(.8)*pow(max(0.,dot(rf,normalize(vec3(-.7,.8,.6)))),90.);}
 }acc+=c;}
 vec3 c=acc/4.;c*=1.-.35*smoothstep(.5,.0,uu.x);c+=(h1(gl_FragCoord.xy)-.5)*.010;o=vec4(pow(aces(c*1.5),vec3(1./2.2)),1);}`;
// 2D helpers
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,rr=(a,b)=>a+(b-a)*rnd();
function sheet(bg){const c=document.createElement('canvas');c.width=W*SS;c.height=H*SS;const x=c.getContext('2d');if(bg)x.drawImage(gl(bg),0,0);x.scale(SS,SS);x.lineJoin='round';x.lineCap='round';return[c,x];}
const lin=(x,a,b,c,d,...s)=>{const g=x.createLinearGradient(a,b,c,d);s.forEach((k,i)=>Array.isArray(k)?g.addColorStop(k[0],k[1]):g.addColorStop(i/(s.length-1),k));return g;};
const rad=(x,a,b,r,...s)=>{const g=x.createRadialGradient(a,b,0,a,b,r);s.forEach((k,i)=>Array.isArray(k)?g.addColorStop(k[0],k[1]):g.addColorStop(i/(s.length-1),k));return g;};
const poly=(x,p,close=true)=>{x.beginPath();p.forEach(([a,b],i)=>i?x.lineTo(a,b):x.moveTo(a,b));if(close)x.closePath();};
const curve=(x,p,close=true)=>{const n=p.length;x.beginPath();x.moveTo(p[0][0],p[0][1]);const at=(i)=>close?p[(i+n)%n]:p[Math.max(0,Math.min(n-1,i))];for(let i=0;i<(close?n:n-1);i++){const a=at(i-1),b=at(i),c=at(i+1),d=at(i+2);x.bezierCurveTo(b[0]+(c[0]-a[0])/6,b[1]+(c[1]-a[1])/6,c[0]-(d[0]-b[0])/6,c[1]-(d[1]-b[1])/6,c[0],c[1]);}if(close)x.closePath();};
const disc=(x,a,b,r,f)=>{x.beginPath();x.arc(a,b,r,0,7);x.fillStyle=f;x.fill();};
const halo=(x,a,b,r,rgb,k=1)=>{x.save();x.globalCompositeOperation='screen';x.fillStyle=rad(x,a,b,r,`rgba(${rgb},${k})`,`rgba(${rgb},${k*.32})`,`rgba(${rgb},${k*.08})`,`rgba(${rgb},0)`);x.fillRect(a-r,b-r,2*r,2*r);x.restore();};
const soft=(x,px,f)=>{x.save();x.filter=`blur(${px*SS}px)`;f();x.restore();};
function finish(c,x,{bloom=.35,grain=.05,vig=.35}={}){const b=document.createElement('canvas');b.width=W/2;b.height=H/2|0;const y=b.getContext('2d');y.filter='blur(9px) brightness(.85) contrast(1.5)';y.drawImage(c,0,0,b.width,b.height);
 x.save();x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='screen';x.globalAlpha=bloom;x.drawImage(b,0,0,c.width,c.height);x.globalCompositeOperation='multiply';x.globalAlpha=1;const g=x.createRadialGradient(c.width*.58,c.height*.45,c.height*.35,c.width*.55,c.height*.5,c.width*.66);g.addColorStop(0,'#fff');g.addColorStop(1,`rgba(${255*(1-vig)|0},${255*(1-vig)|0},${265*(1-vig)|0},1)`);x.fillStyle=g;x.fillRect(0,0,c.width,c.height);x.restore();
 const d=x.getImageData(0,0,c.width,c.height),q=d.data;for(let i=0;i<q.length;i+=4){const n=(Math.random()-.5)*255*grain;q[i]+=n;q[i+1]+=n;q[i+2]+=n;}x.putImageData(d,0,0);return c;}
// the letter C with cut corners, the sign of the game
const Cpath=(x,cx,cy,s,t=.40,k=.36)=>{const w=s*t,c=s*k,q=c*.5;poly(x,[[s,-w*.62],[s,-s+c],[s-c,-s],[-s+c,-s],[-s,-s+c],[-s,s-c],[-s+c,s],[s-c,s],[s,s-c],[s,w*.62],[s-w,w*.62],[s-w,s-w-q],[s-w-q,s-w],[-s+w+q,s-w],[-s+w,s-w-q],[-s+w,-s+w+q],[-s+w+q,-s+w],[s-w-q,-s+w],[s-w,-s+w+q],[s-w,-w*.62]].map(([a,b])=>[cx+a,cy+b]));};
const DRAW={};
