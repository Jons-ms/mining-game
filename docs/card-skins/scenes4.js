S.ridge=`
float line0(int i,float x){float k=float(i);
 float b=.262+.036*k+.0035*k*k;float a=.075-.004*k;
 float y=b-a*(fbm(vec2(x*(2.6+.35*k)+k*7.3,k*3.1))-.32)*1.5;
 if(i==1)y-=.150*exp(-pow(abs(x-.795)*4.6,1.25));
 if(i==2)y-=.075*exp(-pow(abs(x-1.02)*3.4,1.3));
 if(i==0)y+=.018;
 return y;}
float line(int i,float x){float k=float(i);return line0(i,x)-(.0010+.0022*k)*(fbm(vec2(x*(90.+20.*k),k))-.5);}
void main(){vec2 u=gl_FragCoord.xy/R.x;u.y=R.y/R.x-u.y;vec2 sun=vec2(.572,.158);
 vec3 c=ramp5(u.y/.30,hex(0x35406f),hex(0x7f78a4),hex(0xe59c8e),hex(0xffb873),hex(0xffd994));
 float st=fbm(vec2(u.x*2.6+3.,u.y*26.))*fbm(vec2(u.x*1.3+1.,u.y*9.));c=mix(c,hex(0xffc9a0),smoothstep(.20,.46,st)*.6*smoothstep(.02,.16,u.y));
 c+=hex(0xffd48a)*1.0*exp(-length((u-sun)*vec2(1.,1.35))*7.5);
 c=mix(c,hex(0xfff3cf)*1.35,smoothstep(.0315,.0295,length(u-sun)));
 for(int i=0;i<8;i++){float k=float(i)/7.;float y=line(i,u.x);float m=smoothstep(y-.0009,y+.0009,u.y);if(m<=0.)continue;
  vec3 far=mix(hex(0xa06a86),hex(0x46588f),clamp(abs(u.x-.6)*1.9,0.,1.));
  vec3 g=mix(far,hex(0x0a1530),pow(k,.50));float d=u.y-y;
  float dg=u.x+(u.y-y)*(.9*sin(u.x*21.+k*8.))*.6;float e=.020;float sl=(line0(i,dg+e)-line0(i,dg-e))/(2.*e);float face=clamp(.5+sl*clamp((sun.x-u.x)*5.,-1.,1.)*-1.5,0.,1.);
  g*=.78+.5*face+.35*(fbm(vec2(u.x*34.,(u.y-y)*60.+k*9.))-.5);
  g+=hex(0xffb070)*.5*exp(-d*170.)*exp(-abs(u.x-sun.x)*3.2)*(1.-k*.7);
  vec3 fg=mix(mix(hex(0xffd0a0),hex(0xe8b7c0),clamp(abs(u.x-.6)*1.7,0.,1.)),hex(0x7f8cc6),k*.70);
  float w=fbm(vec2(u.x*5.+k*11.,u.y*34.-k*5.)+.8*fbm(vec2(u.x*9.,u.y*12.+k*3.)));
  float fog=smoothstep(.006,.060+.02*k,d+.030*(w-.5))*(.86-.10*k)*smoothstep(.44,.80,w+.20);
  g=mix(g,fg*(.80+.42*w),clamp(fog,0.,1.));c=mix(c,g,m);}
 c+=(h1(gl_FragCoord.xy)-.5)*.012;o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1);}`;

S.voxel=`
vec4 isl(int i){return i==0?vec4(0,0,0,11.5):i==1?vec4(-23,5,12,5.5):i==2?vec4(17,10,20,5.):i==3?vec4(-6,15,34,4.5):vec4(-40,-6,26,8.);}
int mat(vec3 p){
 for(int i=0;i<5;i++){vec4 s=isl(i);vec2 q=p.xz-s.xz;float d=length(q);if(d>s.w+1.8)continue;d+=3.4*(n2(p.xz*.31+float(i)*9.)-.5);
  if(d<s.w){float top=s.y+floor(3.4*n2(p.xz*.19+float(i)*3.+1.)*smoothstep(s.w,s.w*.35,d));bool riv=false;
   if(i==0){if(length(p.xz-vec2(4.5,-5.5))<4.)top=1.;riv=p.x<-4.5&&p.x>-7.5&&p.z<1.;if(riv)top=0.;}
   float bot=s.y-1.-floor((1.-d/s.w)*s.w*1.25*(.45+.8*h1(p.xz*1.37+11.)));
   if(p.y<=top&&p.y>=bot){if(p.y==top)return riv?6:1;if(p.y>top-2.)return 2;return h1(p.xz+p.y*7.31)>.94?4:3;}}}
 if(p.x<-4.5&&p.x>-7.5&&p.z==-10.&&p.y<=0.&&p.y>-26.)return 6;
 if(p.x==2.&&p.z==4.&&p.y>=0.&&p.y<9.)return 7;
 vec3 a=p-vec3(2,10.5,4);if(length(a*vec3(1,1.2,1))<4.1-1.1*h1(p.xz+p.y*3.))return 5;
 if(p.x==-4.&&p.z==5.&&p.y>=0.&&p.y<6.)return 7;
 a=p-vec3(-4,7,5);if(length(a*vec3(1,1.1,1))<2.9-.9*h1(p.xz+p.y*5.))return 8;
 a=p-vec3(17,16,20);if(length(a)<2.8-.8*h1(p.xz+p.y*5.))return 5;if(p.x==17.&&p.z==20.&&p.y>9.&&p.y<16.)return 7;
 a=p-vec3(-23,11,12);if(length(a)<2.7-.8*h1(p.xz+p.y*5.))return 8;if(p.x==-23.&&p.z==12.&&p.y>4.&&p.y<11.)return 7;
 if(p.z==1.&&((p.x==8.&&p.y<6.)||(p.x==9.&&p.y<4.))&&p.y>=0.)return 4;if(p.x==8.&&p.z==0.&&p.y<3.&&p.y>=0.)return 4;
 return 0;}
bool dda(vec3 ro,vec3 rd,float t0,int n,out float t,out vec3 id,out vec3 nn,out int m){vec3 q=ro+rd*t0;id=floor(q);vec3 st=sign(rd),inv=1./rd;vec3 tm=((id+max(st,0.))-ro)*inv;vec3 dl=abs(inv);t=t0;nn=vec3(0,1,0);
 for(int i=0;i<n;i++){m=mat(id);if(m>0)return true;if(tm.x<tm.y&&tm.x<tm.z){t=tm.x;tm.x+=dl.x;id.x+=st.x;nn=vec3(-st.x,0,0);}else if(tm.y<tm.z){t=tm.y;tm.y+=dl.y;id.y+=st.y;nn=vec3(0,-st.y,0);}else{t=tm.z;tm.z+=dl.z;id.z+=st.z;nn=vec3(0,0,-st.z);}}return false;}
bool bx(vec3 ro,vec3 rd,vec3 c,vec3 h,inout float t,inout vec3 n,inout vec3 lp){vec3 q=ro-c,iv=1./rd;vec3 a=-q*iv,k=abs(iv)*h;vec3 t1=a-k,t2=a+k;float tn=max(max(t1.x,t1.y),t1.z),tf=min(min(t2.x,t2.y),t2.z);if(tn>tf||tf<0.||tn>t)return false;t=tn;n=-sign(rd)*step(t1.yzx,t1.xyz)*step(t1.zxy,t1.xyz);lp=(q+rd*tn)/h;return true;}
vec3 sky(vec2 u){vec3 c=ramp5(u.y/.60,hex(0x070619),hex(0x150c3a),hex(0x34155f),hex(0x6d2478),hex(0xb8456f));
 float w=fbm(vec2(u.x*3.,2.));float cur=.17+.13*sin(u.x*5.+w*5.)+.05*sin(u.x*13.+2.);float r=fbm(vec2(u.x*46.,u.y*2.+4.));
 float a1=smoothstep(cur+.10,cur-.02,u.y)*smoothstep(cur-.26,cur-.02,u.y);c+=(hex(0x35ffc4)*.15+hex(0x7a4bff)*.24*smoothstep(cur,cur-.22,u.y))*a1*(.30+1.3*r)*(.45+.55*u.x);
 float cu2=.33+.08*sin(u.x*4.+1.7+w*3.);float a2=smoothstep(cu2+.08,cu2,u.y)*smoothstep(cu2-.30,cu2,u.y);c+=hex(0xc64bff)*.15*a2*(.3+1.1*fbm(vec2(u.x*30.+9.,u.y*2.)));
 vec2 g=floor(u*300.);float s=h1(g);vec2 f=fract(u*300.);c+=step(.9965,s)*step(.25,f.x)*step(f.x,.75)*step(.25,f.y)*step(f.y,.75)*smoothstep(.5,.1,u.y)*vec3(1.,.95,1.)*(.4+fract(s*7919.));
 vec2 m=u-vec2(.565,.108);m=mat2(.94,.34,-.34,.94)*m;float q=max(abs(m.x),abs(m.y));c+=hex(0xffd6f2)*.45*exp(-max(q-.040,0.)*15.);if(q<.040){vec2 mm=floor((m+.04)/.016);c=mix(hex(0xfff0fb),hex(0xe3b6ea),.75*h1(mm+4.))*1.05;}
 return c;}
void main(){vec2 u=gl_FragCoord.xy/R.x;u.y=R.y/R.x-u.y;vec2 p=gl_FragCoord.xy/R.x-vec2(.715,.262);
 vec3 ro=vec3(-15,17,-49),ta=vec3(0,1.2,0);vec3 f=normalize(ta-ro),r=normalize(cross(vec3(0,1,0),f)),up=cross(f,r);vec3 rd=normalize(f*1.17+r*p.x+up*p.y);
 vec3 c=sky(u);float t;vec3 id,n;int m;bool hit=dda(ro,rd,28.,150,t,id,n,m);if(!hit)t=1e5;
 // the little cube robot that lives here
 vec3 bc=vec3(5.,2.,-5.);float an=-.42;mat2 M=mat2(cos(an),sin(an),-sin(an),cos(an));vec3 lo=ro-bc,ld=rd;lo.xz=M*lo.xz;ld.xz=M*ld.xz;vec3 bn,lp;int part=0;
 if(bx(lo,ld,vec3(0,2.15,0),vec3(1.62,1.45,1.5),t,bn,lp))part=1;if(bx(lo,ld,vec3(-.8,.36,0),vec3(.42,.36,.6),t,bn,lp))part=2;if(bx(lo,ld,vec3(.8,.36,0),vec3(.42,.36,.6),t,bn,lp))part=2;
 if(bx(lo,ld,vec3(0,4.0,0),vec3(.10,.45,.10),t,bn,lp))part=2;if(bx(lo,ld,vec3(0,4.65,0),vec3(.32),t,bn,lp))part=3;if(bx(lo,ld,vec3(-1.95,2.0,-.2),vec3(.28,.62,.34),t,bn,lp))part=2;if(bx(lo,ld,vec3(1.95,2.3,-.2),vec3(.28,.62,.34),t,bn,lp))part=2;
 vec3 L=normalize(vec3(-.55,.80,-.42));
 if(t<1e4){vec3 P=ro+rd*t;vec3 em=vec3(0),al;float ao=1.,ed=1.;
  if(part>0){vec3 wn=bn;wn.xz=transpose(M)*bn.xz;n=wn;al=part==1?hex(0xf2f4ff):hex(0x4a4f78);
   vec3 q=abs(lp);vec2 e2=abs(bn.x)>.5?q.yz:abs(bn.y)>.5?q.xz:q.xy;ed=1.-max(e2.x,e2.y);
   if(part==1&&bn.z<-.5){vec2 v=lp.xy;float sc=max(abs(v.x),abs(v.y*1.0+.0));if(sc<.80){al=hex(0x141733);em=vec3(0);vec2 a=abs(vec2(abs(v.x)-.36,v.y-.12));if(a.x<.13&&a.y<.27)em=hex(0x5dffc8)*2.6;if(abs(v.x)<.22&&abs(v.y+.42)<.055)em=hex(0x5dffc8)*1.7;}}
   if(part==3)em=hex(0xffc65a)*2.4;}
  else{vec3 fr=P-id;vec2 e2;vec3 U,V;if(abs(n.x)>.5){e2=fr.yz;U=vec3(0,1,0);V=vec3(0,0,1);}else if(abs(n.y)>.5){e2=fr.xz;U=vec3(1,0,0);V=vec3(0,0,1);}else{e2=fr.xy;U=vec3(1,0,0);V=vec3(0,1,0);}
   ed=min(min(e2.x,1.-e2.x),min(e2.y,1.-e2.y))*2.;float v=.82+.36*h1(id.xz+id.y*3.7);
   if(m==1){al=n.y>.5?hex(0x35c9a4):(fr.y>.62+.12*step(.5,h1(floor(e2*5.)+id.xz))?hex(0x2bb394):hex(0x6b4586));}
   else if(m==2)al=hex(0x6b4586);else if(m==3)al=hex(0x4b4683);else if(m==4){al=hex(0x9dffe0);em=hex(0x3dffc0)*1.15;}
   else if(m==5){al=hex(0xff7ec0);em=hex(0xff4fa8)*.10;}else if(m==6){al=hex(0x6cc8ff);em=hex(0x3d9dff)*(.55+.5*smoothstep(.55,.9,n2(vec2(P.x*3.,P.y*.8+P.z*.8))))*smoothstep(-26.,-6.,P.y);}
   else if(m==7)al=hex(0x7d5560);else{al=hex(0xffbe62);em=hex(0xff9a2e)*.10;}
   al*=v;vec3 b=id+n;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){if(x==0&&y==0)continue;if(mat(b+U*float(x)+V*float(y))>0){vec2 dd=max(max(vec2(x,y)-e2,e2-vec2(x,y)-1.),0.);ao*=1.-.50*exp(-length(dd)*3.6);}}}
  float sh=1.;float ts;vec3 i2,n3;int m2;if(dot(n,L)>0.){if(dda(P+n*.02,L,0.,44,ts,i2,n3,m2))sh=0.;if(part==0){vec3 so=P+n*.02-bc,sd=L;so.xz=M*so.xz;sd.xz=M*sd.xz;float tt=1e4;vec3 a,b;if(bx(so,sd,vec3(0,2.1,0),vec3(1.7,1.7,1.5),tt,a,b))sh=0.;}}
  vec3 amb=mix(hex(0x7a2f8e)*.42,hex(0x5a5fd0)*.62,.5+.5*n.y)+hex(0xff7aa0)*.24*max(0.,n.x);
  vec3 q=al*(amb*ao+hex(0xffe6f4)*1.30*max(0.,dot(n,L))*sh*mix(.75,1.,ao));
  q*=mix(.80,1.,smoothstep(0.,.10,ed));q+=al*.10*smoothstep(.16,.06,ed)*smoothstep(0.,.05,ed);q+=em;
  float fg=smoothstep(56.,120.,t)*.62;fg=max(fg,smoothstep(-6.,-24.,P.y)*.92);c=mix(q,sky(vec2(u.x,min(u.y,.5))),fg);}
 c+=(h1(gl_FragCoord.xy)-.5)*.010;o=vec4(pow(aces(c*1.12),vec3(1./2.2)),1);}`;

const spruce=(x,px,by,h,col)=>{x.fillStyle=col;x.fillRect(px-h*.012,by-h*.9,h*.024,h*.92);poly(x,[[px-h*.012,by-h*.9],[px,by-h*1.03],[px+h*.012,by-h*.9]]);x.fill();const n=Math.max(8,h/8.5|0);for(let j=0;j<n;j++){const t=(j+.6)/n,y=by-h*.98+h*.93*t;for(const s of[-1,1]){const w=h*.205*Math.pow(t,.82)*rr(.66,1.12)+1.2,d=h*(.030+.040*t);poly(x,[[px,y-h*.016],[px+s*w*.52,y+d*.42],[px+s*w,y+d*rr(.7,1.2)],[px+s*w*.72,y+d*1.25],[px+s*w*.42,y+d*1.05],[px,y+d*1.5]]);x.fill();}}};
DRAW.karpat=()=>{seed=61;const[c,x]=sheet('ridge');halo(x,583,161,300,'255,214,150',.55);
 const hill=(a)=>572-58*Math.exp(-Math.pow((a-905)/210,2))+12*Math.sin(a*.011)-10*Math.sin(a*.004+1);
 for(let i=0;i<34;i++){const a=rr(-10,W+10);spruce(x,a,hill(a)+4,rr(40,74),'#1d2b4d');}
 soft(x,12,()=>{for(let i=0;i<9;i++){x.fillStyle=`rgba(255,205,175,${rr(.12,.30)})`;x.beginPath();x.ellipse(rr(0,W),rr(548,588),rr(120,260),rr(8,18),0,0,7);x.fill();}});
 x.fillStyle='#0a1429';x.beginPath();x.moveTo(-5,H+5);for(let a=-5;a<=W+5;a+=9)x.lineTo(a,hill(a)+20);x.lineTo(W+5,H+5);x.fill();
 // a shepherd's hut with a light in the window
 const hx=742,hy=hill(742)+26;halo(x,hx+6,hy-14,120,'255,176,80',.75);x.fillStyle='#1b1420';x.fillRect(hx-44,hy-34,92,40);x.strokeStyle='#33232a';x.lineWidth=2;for(let i=0;i<5;i++){x.beginPath();x.moveTo(hx-44,hy-28+i*8);x.lineTo(hx+48,hy-28+i*8);x.stroke();}
 poly(x,[[hx-60,hy-28],[hx-30,hy-74],[hx+34,hy-74],[hx+64,hy-28]]);x.fillStyle=lin(x,0,hy-74,0,hy-28,'#5a3a40','#21161f');x.fill();x.strokeStyle='rgba(255,196,140,.8)';x.lineWidth=2;x.beginPath();x.moveTo(hx-60,hy-28);x.lineTo(hx-30,hy-74);x.lineTo(hx+34,hy-74);x.stroke();
 x.fillStyle='#ffd27a';x.fillRect(hx-28,hy-22,18,16);x.fillRect(hx+18,hy-22,18,16);x.fillStyle='#1b1420';for(const a of[-20,26]){x.fillRect(hx+a,hy-22,2,16);x.fillRect(hx+a-8,hy-15,18,2);}x.fillStyle='#3a2028';x.fillRect(hx-4,hy-22,15,28);x.fillStyle='#241820';x.fillRect(hx+14,hy-88,11,20);
 soft(x,5,()=>{for(let i=0;i<15;i++){x.fillStyle=`rgba(255,226,205,${.34-.021*i})`;x.beginPath();x.arc(hx+20+Math.sin(i*.7)*7+i*2.4,hy-94-i*9.5,5+i*1.35,0,7);x.fill();}});
 for(const[a,h]of[[18,120],[66,92],[118,140],[176,104],[236,84],[300,112],[372,74],[440,92],[520,70],[590,96],[642,120],[846,150],[884,200],[926,244],[964,186],[1002,262],[812,96],[686,66]])spruce(x,a,hill(a)+40,h,'#060d1e');
 x.fillStyle='#060d1e';x.beginPath();x.moveTo(-5,H+5);for(let a=-5;a<=W+5;a+=7)x.lineTo(a,hill(a)+52+rr(-4,3));x.lineTo(W+5,H+5);x.fill();
 for(let i=0;i<9;i++){const a=rr(400,540),b=rr(70,150),s=rr(4,8);x.strokeStyle='rgba(40,28,60,.85)';x.lineWidth=1.8;x.beginPath();x.moveTo(a-s*1.6,b-s*.4);x.quadraticCurveTo(a-s*.7,b-s*.9,a,b);x.quadraticCurveTo(a+s*.7,b-s*.9,a+s*1.6,b-s*.4);x.stroke();}
 return finish(c,x,{bloom:.26,grain:.03,vig:.30});};

DRAW.cubeland=()=>{seed=8;const[c,x]=sheet('voxel');for(let i=0;i<46;i++){const a=rr(360,W),b=rr(120,600),s=rr(1.4,4);halo(x,a,b,s*6,'140,255,220',.45);x.save();x.translate(a,b);x.rotate(rr(0,1.5));x.fillStyle='rgba(205,255,238,.95)';x.fillRect(-s/2,-s/2,s,s);x.restore();}return finish(c,x,{bloom:.42,grain:.025,vig:.32});};

DRAW.torch=()=>{seed=17;const[c,x]=sheet();const wy=470;x.fillStyle=lin(x,0,0,0,wy,'#2c2a5e','#7c3f7c','#e0626a','#ff9a5c','#ffd38a');x.fillRect(0,0,W,wy);
 const sx=792,sy=300;halo(x,sx,sy,520,'255,206,130',.75);disc(x,sx,sy,178,lin(x,0,sy-178,0,sy+178,'#fff1c0','#ffc873','#ff8d5a'));
 soft(x,6,()=>{for(let i=0;i<26;i++){x.fillStyle=`rgba(${rnd()>.5?'255,190,150':'120,60,120'},${rr(.14,.42)})`;x.beginPath();x.ellipse(rr(0,W),rr(60,400),rr(70,240),rr(4,13),0,0,7);x.fill();}});
 // skyline and bridge
 for(const[col,lo,hi,st]of[['#b0566f',392,452,30],['#7c3a63',418,460,24]]){x.fillStyle=col;x.beginPath();x.moveTo(0,wy);for(let a=0;a<=W;){const w=rr(st*.5,st*1.4),y=rr(lo,hi)+(a>560&&a<1000?16:0);x.lineTo(a,y);x.lineTo(a+w,y);a+=w;}x.lineTo(W,wy);x.fill();}
 for(let i=0;i<130;i++){x.fillStyle=`rgba(255,226,150,${rr(.35,.95)})`;x.fillRect(rr(0,W),rr(432,466),2.2,2.6);}
 const D='#3a1d44';const T=[150,480];x.strokeStyle=D;const deck=(a)=>438-16*Math.sin(Math.max(0,Math.min(1,a/640))*3.14);
 x.lineWidth=9;x.beginPath();for(let a=-10;a<=660;a+=10)a<0?x.moveTo(a,deck(a)):x.lineTo(a,deck(a));x.stroke();
 const cab=(a)=>{if(a<T[0])return 438-(438-222)*Math.pow(Math.max(0,(a+60)/(T[0]+60)),1.6);if(a>T[1])return 438-(438-222)*Math.pow(Math.max(0,1-(a-T[1])/200),1.6);const t=(a-T[0])/(T[1]-T[0])*2-1;return 222+178*(1-t*t);};
 x.lineWidth=4.5;x.beginPath();for(let a=-10;a<=672;a+=6)a<-4?x.moveTo(a,cab(a)):x.lineTo(a,cab(a));x.stroke();x.lineWidth=1.3;for(let a=0;a<660;a+=15){x.beginPath();x.moveTo(a,cab(a));x.lineTo(a,deck(a));x.stroke();}
 for(const t of T){x.fillStyle=D;x.fillRect(t-15,206,9,266);x.fillRect(t+6,206,9,266);for(const y of[212,268,330,392])x.fillRect(t-15,y,30,9);x.strokeStyle='rgba(255,190,130,.8)';x.lineWidth=1.6;x.beginPath();x.moveTo(t+15,206);x.lineTo(t+15,440);x.stroke();halo(x,t,204,26,'255,120,90',.9);disc(x,t,204,2.6,'#ffd9c0');}
 // water
 const im=document.createElement('canvas');im.width=c.width;im.height=c.height;{const z=im.getContext('2d');z.filter='blur(3px)';z.drawImage(c,0,0);}x.save();x.beginPath();x.rect(0,wy,W,H-wy);x.clip();for(let b=0;b<H-wy;b+=2){const s=Math.sin(b*.5)*(1+b*.05)+Math.sin(b*.19+1)*(1+b*.06);x.drawImage(im,0,Math.max(0,(wy-2-b*1.7))*SS,W*SS,2*SS,s*1.6-5,wy+b,W+10,2.4);}x.fillStyle=lin(x,0,wy,0,H,'rgba(60,24,66,.22)','rgba(30,12,48,.76)');x.fillRect(0,wy,W,H-wy);x.restore();
 for(let i=0;i<240;i++){const b=rr(wy+3,H),k=(b-wy)/(H-wy);x.fillStyle=`rgba(255,${190+rnd()*40|0},130,${rr(.06,.42)*(1-.4*k)})`;const a=rnd()>.45?sx+rr(-170,170)*(1+k*.5):rr(0,W);x.fillRect(a,b,rr(6,46)*(.4+k),1+k);}
 // the statue, copper green against the sun
 const ox=790,oy=286,k=1.10,Q=(p)=>p.map(([a,b])=>[ox+a*k,oy+b*k]);const A='#0f4a50',B='#1d7470',Cc='#4fb3a0',Lt='#a6e8cb';
 const F=(p,f,cur)=>{(cur?curve:poly)(x,Q(p));x.fillStyle=f;x.fill();};const S2=(p,col,w)=>{curve(x,Q(p),false);x.strokeStyle=col;x.lineWidth=w*k;x.stroke();};
 const gr=(a,b,...s)=>lin(x,ox+a*k,0,ox+b*k,0,...s);
 for(let i=0;i<7;i++){const a=(-158+i*22.7)*Math.PI/180,L=i%2?92:100,w=.075;poly(x,Q([[Math.cos(a-w)*40,-24+Math.sin(a-w)*40],[Math.cos(a)*L,-24+Math.sin(a)*L],[Math.cos(a+w)*40,-24+Math.sin(a+w)*40]]));x.fillStyle=gr(-90,90,B,A);x.fill();S2([[Math.cos(a)*42,-24+Math.sin(a)*42],[Math.cos(a)*(L-3),-24+Math.sin(a)*(L-3)]],'rgba(166,232,203,.55)',1.4);}
 // raised arm
 F([[-92,-10],[-101,-62],[-95,-108],[-77,-108],[-73,-64],[-66,-24]],gr(-104,-64,Cc,B,A),1);F([[-24,62],[-44,2],[-72,-38],[-102,-16],[-84,40],[-72,96],[-40,110]],gr(-104,-20,Cc,B,A),1);for(const p of[[[-92,-14],[-72,34],[-60,92]],[[-80,-26],[-58,24],[-46,84]],[[-68,-30],[-46,10],[-34,66]]])S2(p,'rgba(6,42,50,.55)',3);
 // robe
 F([[-60,82],[-84,140],[-92,220],[-112,400],[122,400],[104,220],[88,136],[66,78],[28,56],[-28,56]],gr(-112,120,Cc,B,A,'#0b3a44'),1);
 for(let i=0;i<13;i++){const a=-56+i*10.5;S2([[a*.72,84+Math.abs(a)*.25],[a*1.02+6,190],[a*1.6+8,380]],i%2?'rgba(5,38,46,.55)':'rgba(140,220,190,.30)',i%2?4.4:2.6);}
 F([[-62,96],[-20,132],[40,112],[84,150],[92,206],[30,176],[-30,186],[-80,150]],gr(-80,92,Cc,B,'#14595c'),1);for(const p of[[[-66,112],[-22,150],[40,130],[88,176]],[[-74,136],[-28,168],[34,154],[90,196]]])S2(p,'rgba(5,38,46,.5)',3.4);
 // tablet with the letter of the game
 poly(x,Q([[46,96],[100,80],[122,176],[68,194]]));x.fillStyle=lin(x,ox+46*k,oy+80*k,ox+120*k,oy+190*k,Lt,Cc,B);x.fill();x.strokeStyle=A;x.lineWidth=3;x.stroke();x.save();x.translate(ox+84*k,oy+137*k);x.rotate(-.22);Cpath(x,0,0,19*k,.40);x.fillStyle='#0c4148';x.fill();x.restore();F([[38,170],[60,158],[92,166],[104,178],[92,192],[56,196],[36,190]],gr(36,104,Cc,B),1);for(const a of[68,79,90])S2([[a,168],[a+4,188]],'rgba(5,38,46,.6)',2);
 // neck and head
 F([[-15,22],[15,22],[20,64],[0,74],[-20,64]],gr(-18,20,B,A));F([[-32,-34],[-37,6],[-31,34],[-16,40],[16,40],[31,34],[37,6],[32,-34],[0,-48]],gr(-36,36,B,A),1);
 F([[-24,-32],[-26,0],[-20,25],[0,40],[20,25],[26,0],[24,-32]],gr(-26,26,Lt,Cc,B),1);
 S2([[-19,-10],[-12,-14.5],[-5,-12]],'#1b6b6a',2);S2([[5,-12],[12,-14.5],[19,-10]],'#14585c',2);S2([[-17,-2],[-12,-4],[-7,-2]],'#0f4a50',3);S2([[7,-2],[12,-4],[17,-2]],'#0b3a44',3);S2([[2,-8],[5,10],[-1,13]],'rgba(12,66,72,.75)',2.2);S2([[-8,21],[-3,20.4],[0,21.4],[3,20.4],[8,21]],'#14585c',2.4);S2([[-4,26],[0,27],[4,26]],'rgba(12,66,72,.45)',2);
 F([[-37,-26],[-34,-46],[0,-60],[34,-46],[37,-26],[0,-38]],gr(-36,36,Lt,Cc,B));for(let i=0;i<7;i++)F([[-27+i*9-2.6,-41-6*Math.cos((i-3)*.45)],[-27+i*9+2.6,-41-6*Math.cos((i-3)*.45)],[-27+i*9+2.2,-34-6*Math.cos((i-3)*.45)],[-27+i*9-2.2,-34-6*Math.cos((i-3)*.45)]],'#ffd98a');
 // torch
 F([[-94,-104],[-91,-140],[-79,-140],[-76,-104],[-84,-92]],gr(-94,-76,'#ffe39a','#c8842a'));F([[-108,-140],[-104,-154],[-66,-154],[-62,-140]],gr(-108,-62,'#ffe9ae','#e0a03c','#a8621c'));disc(x,ox-85*k,oy-112*k,12*k,B);for(const a of[-120,-112,-104])S2([[-96,a],[-85,a+3],[-74,a]],'rgba(5,38,46,.6)',2);
 halo(x,ox-85*k,oy-182*k,190,'255,190,90',.95);F([[-101,-155],[-108,-176],[-94,-192],[-90,-218],[-76,-200],[-62,-180],[-68,-155]],lin(x,0,oy-218*k,0,oy-154*k,'#ff8a3c','#ffc84e','#fff0b0'),1);F([[-94,-156],[-97,-172],[-86,-190],[-75,-172],[-76,-156]],'#fffbe0',1);
 x.strokeStyle='rgba(255,226,160,.95)';for(const p of[[[-103,-60],[-95,-10]],[[37,-24],[37,8],[31,34]]]){curve(x,Q(p),false);x.lineWidth=2.4;x.stroke();}
 for(let i=0;i<8;i++){const a=560+i*17+rr(-8,8),b=150+Math.sin(i*.9)*14-i*5;x.strokeStyle='rgba(70,32,74,.9)';x.lineWidth=2.4;x.beginPath();x.moveTo(a-11,b-5);x.quadraticCurveTo(a-5,b-9,a,b);x.quadraticCurveTo(a+5,b-9,a+11,b-5);x.stroke();if(i>4)break;}
 return finish(c,x,{bloom:.26,grain:.03,vig:.30});};

DRAW.square=()=>{seed=29;const[c,x]=sheet();x.fillStyle=lin(x,0,0,0,H,'#062a45','#0b5570','#1f93a2','#8fd3c4','#ffd9a0');x.fillRect(0,0,W,H);
 for(let i=0;i<120;i++)disc(x,rr(0,W),rr(0,220),rr(.5,1.5),`rgba(255,252,235,${rr(.15,.8)})`);
 soft(x,14,()=>{for(let i=0;i<20;i++){x.fillStyle=`rgba(${rnd()>.45?'255,214,176':'20,90,110'},${rr(.12,.34)})`;x.beginPath();x.ellipse(rr(0,W),rr(170,430),rr(90,260),rr(7,20),0,0,7);x.fill();}});halo(x,752,250,420,'255,226,150',.55);
 // houses round the square
 const house=(a,w,top,col,lit)=>{x.fillStyle=col;x.fillRect(a,top,w,H-top);x.fillStyle='rgba(255,226,170,.55)';x.fillRect(a-3,top,w+6,4);x.fillRect(a-2,top+34,w+4,2.5);for(let yy=top+14;yy<H-60;yy+=27)for(let q=a+9;q<a+w-12;q+=19){x.fillStyle=rnd()<lit?`rgba(255,${205+rnd()*35|0},120,${rr(.75,1)})`:'rgba(6,34,52,.75)';x.beginPath();x.roundRect(q,yy,9,16,[4,4,0,0]);x.fill();}};
 house(-10,150,430,'#17566a',.45);house(140,120,456,'#114a5e',.5);house(262,150,418,'#195b6d',.42);house(414,110,448,'#114a5e',.5);house(526,96,412,'#1a5f70',.45);house(868,170,404,'#17566a',.5);
 // a tower with a spire on the left block and the flag
 x.fillStyle='#195b6d';x.fillRect(310,372,54,50);poly(x,[[306,374],[337,316],[368,374]]);x.fill();x.fillRect(335.6,286,2.8,34);x.fillStyle='#ffd77a';disc(x,337,284,4,'#ffe7a0');
 x.fillStyle='#d9e6e2';x.fillRect(904,298,3.4,108);const fl=(o,col)=>{x.beginPath();for(let i=0;i<=20;i++){const a=907+i*4.3,b=302+o+Math.sin(i*.42)*5*(i/20);i?x.lineTo(a,b):x.moveTo(a,b);}for(let i=20;i>=0;i--){const a=907+i*4.3,b=302+o+27+Math.sin(i*.42)*5*(i/20);x.lineTo(a,b);}x.closePath();x.fillStyle=col;x.fill();};fl(0,'#2b78e4');fl(26,'#ffd53d');
 // chestnuts and lamps
 for(let i=0;i<520;i++){const a=rr(-10,W+10),y=560+16*Math.sin(a*.02)+rr(-30,40);disc(x,a,y,rr(6,17),['#0a3a3f','#0c474a','#083036'][rnd()*3|0]);}
 for(let i=0;i<70;i++){const a=rr(0,W),y=536+rr(-10,44);x.fillStyle='rgba(255,236,214,.9)';poly(x,[[a-3.4,y+9],[a,y-8],[a+3.4,y+9]]);x.fill();}
 x.fillStyle=lin(x,0,592,0,H,'#0a3440','#051c28');x.fillRect(0,594,W,60);for(const a of[40,150,262,372,484,596,918,1000]){x.fillStyle='#041820';x.fillRect(a-2,520,4,86);halo(x,a,516,46,'255,214,130',.95);disc(x,a,516,5.5,'#fff3cf');}
 // fountains
 x.save();x.globalCompositeOperation='screen';for(const a of[648,690,806,850])for(let i=0;i<46;i++){const s=rr(-1,1),h=rr(40,92);x.strokeStyle=`rgba(200,250,255,${rr(.10,.34)})`;x.lineWidth=rr(.8,2);x.beginPath();x.moveTo(a,612);x.quadraticCurveTo(a+s*12,612-h*1.9,a+s*34,616);x.stroke();}x.restore();for(const a of[648,690,806,850])halo(x,a,600,44,'150,240,255',.6);
 // the column
 const cx=750,M=(w)=>lin(x,cx-w,0,cx+w,0,'#9fb7b8','#ffffff','#f4ead6','#a08f86','#6d6a72'),G=(w)=>lin(x,cx-w,0,cx+w,0,'#8a5212','#ffcf57','#fff6cc','#e39a24','#7a430c');
 x.fillStyle=M(74);x.fillRect(cx-74,584,148,60);x.fillRect(cx-58,556,116,30);x.fillStyle=G(76);x.fillRect(cx-76,580,152,6);x.fillRect(cx-60,552,120,5);
 poly(x,[[cx-30,556],[cx-24,338],[cx+24,338],[cx+30,556]]);x.fillStyle=M(29);x.fill();
 const px=4.1,pat=['..#.#..','.#.#.#.','#.#.#.#','.#.#.#.','..#.#..','...#...','.#...#.','##...##','.#...#.','...#...'];for(const y0 of[352,424,496])pat.forEach((r,j)=>[...r].forEach((ch,i)=>{if(ch==='#'){x.fillStyle=(i+j)%3?'#c8323e':'#8c1d2c';x.fillRect(cx-14.4+i*px,y0+j*px,px-.5,px-.5);}}));
 x.fillStyle=G(31);for(const y of[344,412,484,548])x.fillRect(cx-29,y,58,4);
 poly(x,[[cx-26,338],[cx-46,308],[cx+46,308],[cx+26,338]]);x.fillStyle=G(46);x.fill();for(let i=-3;i<=3;i++){x.beginPath();x.moveTo(cx+i*7,340);x.quadraticCurveTo(cx+i*15,326,cx+i*13,306);x.strokeStyle='rgba(110,60,10,.55)';x.lineWidth=2;x.stroke();}x.fillStyle=G(50);x.fillRect(cx-50,300,100,9);
 disc(x,cx,278,25,rad(x,cx-9,268,36,'#fffbe0','#ffcf57','#c77f1a','#7a430c'));x.strokeStyle='rgba(120,66,12,.6)';x.lineWidth=1.8;for(const r of[.35,.8]){x.beginPath();x.ellipse(cx,278,25*r,25,0,0,7);x.stroke();}x.beginPath();x.moveTo(cx-25,278);x.lineTo(cx+25,278);x.stroke();
 // a golden stork opening its wings
 const by=206;halo(x,cx,by-10,230,'255,214,110',.6);const feather=(ox,oy,a,L,w,s1,s2)=>{x.save();x.translate(ox,oy);x.rotate(a);x.beginPath();x.moveTo(0,-w*.35);x.bezierCurveTo(L*.35,-w,L*.85,-w*.8,L,0);x.bezierCurveTo(L*.85,w*.55,L*.35,w*.8,0,w*.4);x.closePath();x.fillStyle=lin(x,0,0,L,0,s1,s2);x.fill();x.strokeStyle='rgba(110,58,8,.55)';x.lineWidth=1.3;x.stroke();x.beginPath();x.moveTo(4,0);x.lineTo(L*.9,0);x.strokeStyle='rgba(255,248,210,.5)';x.lineWidth=1;x.stroke();x.restore();};
 for(const s of[-1,1]){x.save();x.translate(cx,by);x.scale(s,1);for(let i=0;i<12;i++){const t=i/11,ox=16+48*Math.sin(t*1.5),oy=-6-34*t;feather(ox,oy,.62-1.75*t,78+34*Math.sin(t*2.3)-8*t,10.5,i>6?'#d98e1e':'#f0ad30',i>6?'#8c4e10':'#ffd86a');}for(let i=0;i<10;i++){const t=i/9;feather(12+44*Math.sin(t*1.5),-6-34*t,.55-1.65*t,48+12*Math.sin(t*2.6),8.5,'#ffe08a','#ffc23f');}for(let i=0;i<8;i++){const t=i/7;feather(8+40*Math.sin(t*1.5),-7-33*t,.45-1.5*t,27,7,'#fff5c8','#ffd766');}x.restore();}
 x.strokeStyle='#c77f1a';x.lineWidth=4;for(const s of[-1,1]){x.beginPath();x.moveTo(cx+s*6,by+26);x.lineTo(cx+s*8,by+50);x.stroke();}
 x.fillStyle=lin(x,cx-20,0,cx+20,0,'#ffe9a4','#fff7d6','#f0ad30','#a8641a');curve(x,[[cx,by-30],[cx-17,by-10],[cx-14,by+20],[cx,by+40],[cx+14,by+20],[cx+17,by-10]]);x.fill();x.strokeStyle='rgba(130,72,14,.45)';x.lineWidth=1.5;for(let j=0;j<4;j++)for(let i=-1;i<=1;i++){x.beginPath();x.arc(cx+i*9+(j%2)*4,by-6+j*9,5,.2,2.9);x.stroke();}
 const neck=[[cx,by-20],[cx-9,by-38],[cx+3,by-54],[cx-3,by-72]];curve(x,neck,false);x.strokeStyle='#c77f1a';x.lineWidth=13;x.stroke();curve(x,neck.map(([a,b])=>[a-1.5,b]),false);x.strokeStyle='#ffe9a4';x.lineWidth=8;x.stroke();x.fillStyle='#ffe08a';x.beginPath();x.ellipse(cx-6,by-76,11,8.5,-.3,0,7);x.fill();poly(x,[[cx-13,by-82],[cx-52,by-88],[cx-14,by-73]]);x.fillStyle=lin(x,cx-52,0,cx-12,0,'#ff8a3c','#ffb04a');x.fill();disc(x,cx-9,by-78,1.9,'#5a2c06');
 for(let i=0;i<44;i++)disc(x,rr(0,W),rr(280,620),rr(.8,2.4),`rgba(255,232,160,${rr(.25,.85)})`);
 return finish(c,x,{bloom:.30,grain:.03,vig:.34});};

DRAW.fox=()=>{seed=44;const[c,x]=sheet();x.fillStyle=lin(x,0,0,W,H,'#0b1c3c','#14386a','#2b6fa8','#17315c');x.fillRect(0,0,W,H);
 // brush strokes and splashes of paint
 const brush=(a,b,d,e,w,col,al)=>{x.save();x.globalAlpha=al;for(let i=0;i<46;i++){const o=(i/45-.5)*w,k=rr(.0,.10),q=rr(.86,1.06);const nx=-(e-b),ny=d-a,l=Math.hypot(nx,ny);const ox=nx/l*o,oy=ny/l*o;x.strokeStyle=col[rnd()*col.length|0];x.lineWidth=w/45*rr(.7,2.1);x.beginPath();x.moveTo(a+(d-a)*k+ox,b+(e-b)*k+oy);x.quadraticCurveTo((a+d)/2+ox+rr(-4,4),(b+e)/2+oy+14,a+(d-a)*q+ox,b+(e-b)*q+oy);x.stroke();}x.restore();};
 const O=['#ff7a18','#ff9434','#f2620a','#ffb35a'],Wt=['#ffffff','#e6f1ff','#c9e0f8'];brush(300,150,1010,40,120,Wt,.34);brush(430,560,1040,300,170,O,.95);brush(470,330,1030,130,96,O,.85);brush(380,640,900,520,90,Wt,.55);
 const splat=(a,b,r,col)=>{x.fillStyle=col;const n=22,p=[];let q=r;for(let i=0;i<n;i++){const t=i/n*6.283;q=r*(rnd()>.76?rr(1.25,1.75):rr(.82,1.02));p.push([a+Math.cos(t)*q,b+Math.sin(t)*q]);}curve(x,p);x.fill();for(let i=0;i<16;i++){const t=rr(0,6.28),d=r*rr(1.4,3.1),z=rr(1,r*.20);x.save();x.translate(a+Math.cos(t)*d,b+Math.sin(t)*d);x.rotate(t);x.beginPath();x.ellipse(0,0,z*1.5,z,0,0,7);x.fill();x.restore();}};
 splat(560,210,32,'#ff8a2a');splat(968,330,40,'#ff7a18');splat(610,560,30,'#fff');splat(940,560,34,'#ffb35a');splat(470,430,16,'#ff9434');splat(420,120,13,'#fff');
 // fox made of facets, lit from the right
 const cx=806,cy=354,k=.98,P=([a,b])=>[cx+a*k,cy+b*k];const hexc=(h)=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
 const tri=(p,h,dep,side)=>{if(dep){const m=(a,b)=>{const u=(a[0]+b[0])/2,v=(a[1]+b[1])/2,h=(q)=>{const z=Math.sin(Math.abs(u)*12.9898+v*78.233+q)*43758.5453;return(z-Math.floor(z)-.5)*6;};return[u+h(1),v+h(2)];};const[a,b,q]=p,ab=m(a,b),bq=m(b,q),qa=m(q,a);[[a,ab,qa],[ab,b,bq],[qa,bq,q],[ab,bq,qa]].forEach(t=>tri(t,h,dep-1,side));return;}
  const gx=(p[0][0]+p[1][0]+p[2][0])/3,gy=(p[0][1]+p[1][1]+p[2][1])/3;let l=(side<0?.80:1.02)+gx/620-gy/900+rr(-.085,.085);const col=hexc(h).map((v,i)=>Math.max(0,Math.min(255,v*l+(side<0?[0,4,16][i]:[12,7,0][i]))));poly(x,p.map(P));x.fillStyle=`rgb(${col.map(v=>v|0)})`;x.fill();x.strokeStyle=x.fillStyle;x.lineWidth=1.6;x.stroke();};
 const Or='#f97316',Od='#d9560a',Ol='#ff9a3d',Wh='#fff4e6',Wd='#f2dcc4',Dk='#3a1c1a',In='#7a3a34';
 const half=[[[[0,-104],[-40,-112],[0,-14]],Ol],[[[-40,-112],[-32,6],[0,-14]],Or],[[[-40,-112],[-86,-20],[-32,6]],Or],[[[-40,-112],[-138,-74],[-86,-20]],Od],[[[-138,-74],[-184,16],[-86,-20]],Or],[[[-184,16],[-150,66],[-86,-20]],Wh],[[[-86,-20],[-150,66],[-58,24]],Wd],[[[-150,66],[-98,116],[-58,24]],Wh],[[[-58,24],[-98,116],[-42,66]],Wd],[[[-58,24],[-42,66],[-32,6]],Ol],[[[0,-14],[-32,6],[-42,66]],Or],[[[0,-14],[-42,66],[-18,92]],Ol],[[[0,-14],[-18,92],[0,90]],Ol],[[[-42,66],[-98,116],[-36,120]],Wh],[[[-42,66],[-36,120],[-18,92]],Wd],[[[-18,92],[-36,120],[0,146]],Wh],[[[-18,92],[0,146],[0,112]],Wd],[[[-36,120],[-98,116],[-54,150]],Wd],[[[-36,120],[-54,150],[0,146]],Wh]];
 const ear=[[[[-122,-226],[-138,-74],[-92,-122]],Od],[[[-122,-226],[-92,-122],[-40,-112]],Or],[[[-138,-74],[-40,-112],[-92,-122]],Or]];const body=[[[[-98,116],[-230,320],[-54,150]],Od],[[[-150,66],[-230,320],[-98,116]],Or],[[[-54,150],[-230,320],[-70,320]],Or],[[[-54,150],[-70,320],[0,146]],Wd],[[[0,146],[-70,320],[0,320]],Wh]];
 soft(x,18,()=>{x.fillStyle='rgba(4,12,34,.55)';poly(x,[[-196,20],[-128,-226],[0,-110],[128,-226],[196,20],[110,130],[240,330],[-240,330],[-110,130]].map(P));x.fill();});
 for(const s of[-1,1]){const f=(p)=>p.map(([a,b])=>[s<0?a:-a,b]);poly(x,f([[0,-100],[-40,-108],[-136,-74],[-180,16],[-150,66],[-226,320],[0,320]]).map(P));x.fillStyle=s<0?'#a8480e':'#f07a1e';x.fill();for(const[p,h]of body)tri(f(p),h,2,s);for(const[p,h]of ear)tri(f(p),h,1,s);tri(f([[-116,-196],[-118,-96],[-66,-114]]),In,1,s);tri(f([[-122,-226],[-128,-168],[-104,-182]]),Dk,0,s);for(const[p,h]of half)tri(f(p),h,1,s);
  // eye
  const E=f([[-88,-22],[-60,-19],[-31,7],[-56,17],[-78,3]]).map(P);poly(x,E);x.fillStyle='#160a10';x.fill();x.save();x.clip();const[ex,ey]=P([s*59,-1]);disc(x,ex,ey,17*k,rad(x,ex,ey-4,18,'#fff2a0','#ffc233','#d97908'));x.fillStyle='#160a10';x.beginPath();x.ellipse(ex,ey,4.6,14,0,0,7);x.fill();x.restore();disc(x,ex+4,ey-6,3,'#fff');x.strokeStyle='#160a10';x.lineWidth=4;poly(x,f([[-94,-26],[-60,-22],[-28,8]]).map(P),false);x.stroke();}
 poly(x,[[-23,88],[0,83],[23,88],[13,108],[0,116],[-13,108]].map(P));x.fillStyle=lin(x,0,cy+83,0,cy+116,'#4a3038','#140a10');x.fill();x.fillStyle='rgba(255,255,255,.55)';x.beginPath();x.ellipse(cx+6,cy+90,7,2.6,.1,0,7);x.fill();x.strokeStyle='#2a1416';x.lineWidth=3;x.beginPath();x.moveTo(cx,cy+114);x.lineTo(cx,cy+124);x.quadraticCurveTo(cx-14,cy+134,cx-28,cy+122);x.moveTo(cx,cy+124);x.quadraticCurveTo(cx+14,cy+134,cx+28,cy+122);x.stroke();
 // paint on the face
 x.globalAlpha=.92;for(const[a,b,d,e,w,col]of[[74,34,132,18,11,'#2f8fe0'],[78,54,126,42,10,'#2f8fe0'],[-126,20,-78,36,10,'#4aa3ea'],[10,-78,24,-36,9,'#ffffff']]){for(let i=0;i<9;i++){const o=(i/8-.5)*w;x.strokeStyle=col;x.lineWidth=2;const[p,q]=P([a+rr(-4,4),b+o]),[r,s]=P([d+rr(-7,7),e+o]);x.beginPath();x.moveTo(p,q);x.lineTo(r,s);x.stroke();}}x.globalAlpha=1;
 splat(900,470,13,'#ffffff');splat(655,250,11,'#ff9434');
 return finish(c,x,{bloom:.14,grain:.03,vig:.30});};
