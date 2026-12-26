DRAW.team=()=>{seed=14;const[c,x]=sheet();x.fillStyle=lin(x,0,0,0,H,'#0c0a22','#2a1838','#7a3524','#1a0c14');x.fillRect(0,0,W,H);
 // stands full of phone lights
 {const[l,z]=sheet();for(let i=0;i<1500;i++){const y=rr(150,430),k=(y-150)/280;disc(z,rr(0,W),y,rr(1,3.4),`rgba(${['255,170,90','255,120,60','190,140,255','255,225,190'][rnd()*4|0]},${rr(.08,.5)*(.4+k*.6)})`);}x.save();x.filter=`blur(${2.2*SS}px)`;x.drawImage(l,0,0,W,H);x.restore();}
 x.fillStyle=lin(x,0,130,0,190,'#0c0a22','rgba(12,10,34,0)');x.fillRect(0,120,W,80);
 for(const y of[212,300,392]){x.fillStyle='rgba(12,6,20,.6)';x.fillRect(0,y,W,7);}
 // floodlights
 const flood=(px,py,s,n)=>{for(let r=0;r<3;r++)for(let i=0;i<n;i++){const a=px+(i-(n-1)/2)*24*s,b=py+r*20*s;disc(x,a,b,8.5*s,'#fffaf0');halo(x,a,b,52*s,'255,214,160',.55);}halo(x,px,py+20*s,330*s,'255,170,100',.55);x.save();x.globalCompositeOperation='screen';for(let i=0;i<9;i++){const a=.25+i*.32;x.fillStyle=rad(x,px,py,520,'rgba(255,200,150,.16)','rgba(255,200,150,0)');poly(x,[[px,py],[px+Math.cos(a)*620,py+Math.sin(a)*620],[px+Math.cos(a+.10)*620,py+Math.sin(a+.10)*620]]);x.fill();}x.restore();};
 flood(120,56,1,6);flood(690,42,1,6);
 soft(x,20,()=>{x.fillStyle='rgba(255,130,60,.34)';x.fillRect(-30,400,W+60,60);});
 // digits made of straight cuts, like the letter C of the game
 const dig={'2':[[-1,-1],[1,-1],[1,0],[-1,0],[-1,1],[1,1]],'7':[[-1,-1],[1,-1],[-.1,1]],'5':[[1,-1],[-1,-1],[-1,0],[1,0],[1,1],[-1,1]],'9':[[1,0],[-1,0],[-1,-1],[1,-1],[1,1],[-1,1]],'8':[[-1,0],[-1,-1],[1,-1],[1,0],[-1,0],[-1,1],[1,1],[1,0]],'4':[[-1,-1],[-1,.15],[1,.15],[1,-1],[1,1]]};
 const num=(t,cx,cy,w,h)=>{const s=t.length>1?w*.72:0;[...t].forEach((d,i)=>{const ox=cx+(i-(t.length-1)/2)*s*2;x.save();x.lineJoin='miter';x.lineCap='butt';poly(x,dig[d].map(([a,b])=>[ox+a*w*.5,cy+b*h*.5]),false);x.strokeStyle='#5c1a06';x.lineWidth=20;x.stroke();x.strokeStyle='#fff3e4';x.lineWidth=14;x.stroke();x.restore();});};
 const P=[{x:716,y:330,s:.97,n:'48',sk:'#d79a78',hair:'short',hc:'#5a2412'},{x:833,y:358,s:.88,n:'54',sk:'#e2ab8c',hair:'tail',hc:'#d9b06a'},{x:948,y:334,s:.96,n:'92',sk:'#6a3c2a',hair:'fade',hc:'#120a0e'}];
 const back=(p)=>{const k=p.s,X=(a)=>p.x+a*k,Y=(b)=>p.y+b*k;x.fillStyle=p.sk;x.fillRect(X(-17),Y(-30),34*k,44*k);x.fillStyle='rgba(0,0,0,.35)';x.fillRect(X(-17),Y(-14),34*k,20*k);
  const b=[[-22,4],[-52,14],[-80,34],[-84,80],[-72,150],[-70,240],[-78,380],[78,380],[70,240],[72,150],[84,80],[80,34],[52,14],[22,4]].map(([a,q])=>[X(a),Y(q)]);curve(x,b);x.fillStyle=lin(x,X(-84),Y(0),X(84),Y(120),'#c9470f','#f4701f','#e0560f','#94300a');x.fill();
  x.save();curve(x,b);x.clip();x.fillStyle=lin(x,0,Y(40),0,H,'rgba(40,6,20,0)','rgba(40,6,24,.72)');x.fillRect(X(-100),Y(0),200*k,H);x.strokeStyle='rgba(90,20,4,.5)';x.lineWidth=5;for(const[a,q,d,e]of[[-30,150,-52,240],[20,170,46,260],[-8,190,-14,290]]){x.beginPath();x.moveTo(X(a),Y(q));x.quadraticCurveTo(X((a+d)/2+8),Y((q+e)/2),X(d),Y(e));x.stroke();}x.restore();
  num(p.n,X(0),Y(118),38*k*1.06,86*k);
  x.strokeStyle='#fff3e4';x.lineWidth=6;curve(x,[[-22,5],[-10,14],[10,14],[22,5]].map(([a,q])=>[X(a),Y(q)]),false);x.stroke();};
 const head=(p)=>{const k=p.s,X=(a)=>p.x+a*k,Y=(b)=>p.y+b*k;disc(x,X(-31),Y(-52),8*k,p.sk);disc(x,X(31),Y(-52),8*k,p.sk);x.fillStyle=p.sk;x.beginPath();x.ellipse(X(0),Y(-54),30*k,37*k,0,0,7);x.fill();x.fillStyle=p.hc;
  if(p.hair==='curl'){for(let i=0;i<70;i++){const a=rnd()*6.28,r=Math.sqrt(rnd());disc(x,X(Math.cos(a)*r*33),Y(-64+Math.sin(a)*r*33),rr(6,10)*k,rnd()>.3?p.hc:'#2c181c');}}
  else if(p.hair==='short'){curve(x,[[-33,-52],[-35,-80],[-20,-100],[4,-105],[26,-95],[36,-74],[32,-48],[22,-26],[8,-32],[0,-24],[-10,-32],[-22,-26]].map(([a,q])=>[X(a),Y(q)]));x.fill();x.strokeStyle='#8a3c1c';x.lineWidth=2.4;for(let i=0;i<13;i++){const a=-26+i*4.4;x.beginPath();x.moveTo(X(a*.5),Y(-98));x.quadraticCurveTo(X(a*1.1),Y(-70),X(a),Y(-38));x.stroke();}}
  else if(p.hair==='tail'){curve(x,[[-33,-50],[-34,-80],[-16,-99],[8,-101],[30,-86],[34,-54],[20,-34],[-20,-34]].map(([a,q])=>[X(a),Y(q)]));x.fill();curve(x,[[-13,-84],[14,-84],[20,-40],[12,20],[2,58],[-8,20],[-18,-40]].map(([a,q])=>[X(a),Y(q)]));x.fillStyle='#c4924c';x.fill();x.strokeStyle='#f2d08c';x.lineWidth=2;for(const a of[-9,-3,4,10]){x.beginPath();x.moveTo(X(a),Y(-78));x.quadraticCurveTo(X(a*1.5),Y(-20),X(a*.4),Y(44));x.stroke();}x.fillStyle='#fff3e4';x.fillRect(X(-14),Y(-82),28*k,7*k);}
  else{x.beginPath();x.ellipse(X(0),Y(-66),33*k,34*k,0,Math.PI*.96,Math.PI*2.04);x.fill();x.fillStyle='rgba(18,10,14,.7)';x.beginPath();x.ellipse(X(0),Y(-58),31*k,30*k,0,0,7);x.fill();}
  x.strokeStyle='rgba(255,226,180,.95)';x.lineWidth=2.6;x.beginPath();x.ellipse(X(0),Y(-64),35*k,38*k,0,Math.PI*1.18,Math.PI*1.72);x.stroke();};
 P.forEach(back);
 // arms over the shoulders of the next one
 const arm=(a,b,up)=>{const x1=a.x+62*a.s,y1=a.y+38*a.s,x2=b.x+34*b.s,y2=b.y+44*b.s+up,mx=(x1+x2)/2,my=Math.min(y1,y2)-6;const seg=(w,col,t0,t1)=>{x.beginPath();for(let i=0;i<=16;i++){const t=t0+(t1-t0)*i/16,u=1-t,px=u*u*x1+2*u*t*mx+t*t*x2,py=u*u*y1+2*u*t*my+t*t*y2;i?x.lineTo(px,py):x.moveTo(px,py);}x.strokeStyle=col;x.lineWidth=w;x.stroke();};
  x.save();x.shadowColor='rgba(20,2,10,.7)';x.shadowBlur=12*SS;x.shadowOffsetY=7*SS;seg(36,a.sk,0,1);x.restore();seg(36,a.sk,.3,1);seg(44,'#ea6218',0,.40);x.lineCap='butt';seg(44,'#fff3e4',.335,.365);seg(44,'#fff3e4',.385,.41);x.lineCap='round';
  x.strokeStyle='rgba(255,220,170,.55)';x.lineWidth=2.4;x.beginPath();x.moveTo(x1,y1-20);x.quadraticCurveTo(mx,my-20,x2,y2-17);x.stroke();
  for(let i=0;i<4;i++){x.strokeStyle=a.sk;x.lineWidth=9.5;x.beginPath();x.moveTo(x2+2,y2-12+i*8);x.lineTo(x2+22-Math.abs(i-1.3)*3,y2-8+i*9);x.stroke();}x.strokeStyle='rgba(40,10,10,.35)';x.lineWidth=1.4;for(let i=0;i<3;i++){x.beginPath();x.moveTo(x2+6,y2-7+i*8.4);x.lineTo(x2+20,y2-4+i*9);x.stroke();}};
 arm(P[1],P[2],2);arm(P[0],P[1],-4);
 P.forEach(head);
 x.save();x.globalCompositeOperation='screen';x.fillStyle=lin(x,0,520,0,H,'rgba(255,120,50,0)','rgba(255,110,40,.18)');x.fillRect(0,500,W,150);x.restore();
 for(let i=0;i<60;i++)disc(x,rr(0,W),rr(20,620),rr(.8,2.6),`rgba(255,${190+rnd()*50|0},150,${rr(.25,.85)})`);
 return finish(c,x,{bloom:.34,grain:.045,vig:.40});};

DRAW.flight=()=>{seed=41;const[c,x]=sheet();x.fillStyle=lin(x,0,0,0,H,'#0a1f3f','#1b5574','#6fb0ae','#ffc49a','#f0866c');x.fillRect(0,0,W,H);
 for(let i=0;i<170;i++)disc(x,rr(0,W),rr(0,270),rr(.5,1.7),`rgba(255,250,230,${rr(.2,.95)})`);
 const mx=742,my=285;halo(x,mx,my,380,'255,226,190',.85);disc(x,mx,my,172,rad(x,mx-40,my-50,250,'#fffbe9','#ffe9c4','#ffcf9f'));x.save();x.beginPath();x.arc(mx,my,172,0,7);x.clip();soft(x,5,()=>{for(const[a,b,r]of[[-70,-60,34],[30,-90,24],[84,10,40],[-40,60,46],[50,96,28],[-110,20,22],[10,-10,18]]){x.fillStyle='rgba(224,160,120,.33)';x.beginPath();x.ellipse(mx+a,my+b,r,r*.8,.4,0,7);x.fill();}});x.restore();
 soft(x,7,()=>{for(const[a,b,w,h,k]of[[520,392,230,13,.75],[900,356,210,12,.7],[300,330,260,14,.35],[760,428,260,15,.7],[120,236,200,10,.2]]){x.fillStyle=`rgba(255,226,206,${k})`;x.beginPath();x.ellipse(a,b,w,h,0,0,7);x.fill();}});
 // forest in three depths
 const wood=(base,amp,col,n,hh)=>{x.fillStyle=col;x.beginPath();x.moveTo(-10,H+10);for(let a=-10;a<=W+10;a+=20)x.lineTo(a,base(a));x.lineTo(W+10,H+10);x.fill();for(let i=0;i<n;i++){const a=rr(-20,W+20),b=base(a)+12,h=rr(hh*.6,hh),w=h*.34;x.beginPath();x.moveTo(a,b-h);for(let k=1;k<=6;k++){x.lineTo(a+w*k/6*.95,b-h+h*k/6);x.lineTo(a+w*k/6*.5,b-h+h*k/6-2);}x.lineTo(a,b+4);for(let k=6;k>=1;k--){x.lineTo(a-w*k/6*.5,b-h+h*k/6-2);x.lineTo(a-w*k/6*.95,b-h+h*k/6);}x.closePath();x.fill();}};
 wood((a)=>520+14*Math.sin(a*.008),0,'#9a6a77',150,52);soft(x,12,()=>{x.fillStyle='rgba(255,196,160,.5)';x.fillRect(-20,512,W+40,26);});
 wood((a)=>566+20*Math.sin(a*.007+1.4)-34*Math.pow(Math.abs(a-742)/742,2),0,'#3f4662',130,92);soft(x,14,()=>{x.fillStyle='rgba(255,180,150,.20)';x.fillRect(-20,560,W+40,24);});
 wood((a)=>640-120*Math.pow(Math.max(0,Math.abs(a-730)-110)/620,1.15),0,'#10203a',120,150);
 // the one who floats: a long coat, a scarf carried up by the air
 const px=742,py=292,q=(p)=>p.map(([a,b])=>[px+a,py+b]);
 const sc=[[4,-78],[30,-86],[70,-74],[104,-94],[150,-84],[186,-106]],sw=[13,14,12,13,9,3];const up=sc.map(([a,b],i)=>[a,b-sw[i]]),dn=sc.map(([a,b],i)=>[a+4,b+sw[i]]).reverse();curve(x,q([...up,...dn]));x.fillStyle=lin(x,px,0,px+190,0,'#c22f3c','#ff6a55');x.fill();x.strokeStyle='rgba(120,16,30,.5)';x.lineWidth=2;curve(x,q(sc.map(([a,b])=>[a,b+3])),false);x.stroke();
 x.fillStyle='#0f1c33';for(const s of[-1,1]){curve(x,q([[s*3,38],[s*22,40],[s*21,92],[s*15,142],[s*17,164],[s*10,176],[s*4,162],[s*5,110]]));x.fill();}
 const coat=[[-24,-74],[-40,-52],[-32,-10],[-48,40],[-66,84],[-34,74],[-10,92],[14,76],[44,88],[62,72],[46,36],[32,-10],[40,-52],[24,-74],[0,-82]];curve(x,q(coat));x.fillStyle=lin(x,px-60,0,px+60,0,'#2b4a74','#1b3154','#12223e');x.fill();
 x.strokeStyle='#233f66';x.lineWidth=20;curve(x,q([[-30,-58],[-58,-32],[-86,-20]]),false);x.stroke();x.strokeStyle='#182c4c';curve(x,q([[30,-58],[58,-32],[88,-22]]),false);x.stroke();
 x.fillStyle='#e0a282';for(const s of[-1,1]){curve(x,q([[s*92,-27],[s*106,-26],[s*116,-20],[s*108,-13],[s*94,-13]]));x.fill();}
 x.strokeStyle='rgba(8,16,34,.55)';x.lineWidth=2.4;for(const p of[[[0,-66],[-3,0],[-9,80]],[[-20,10],[-30,50],[-36,72]],[[20,10],[32,48],[42,80]]]){curve(x,q(p),false);x.stroke();}x.fillStyle='#12223e';x.fillRect(px-31,py-14,62,7);
 disc(x,px,py-102,19,'#d99a7a');x.fillStyle='#3a1a1e';curve(x,q([[-19,-92],[-24,-108],[-20,-124],[-5,-133],[12,-131],[34,-143],[62,-141],[44,-132],[66,-125],[42,-120],[54,-108],[30,-108],[21,-96],[10,-86],[-8,-85]]));x.fill();
 x.fillStyle='#d23b45';curve(x,q([[-23,-84],[-12,-92],[12,-92],[23,-84],[18,-71],[0,-66],[-18,-71]]));x.fill();
 x.strokeStyle='rgba(255,236,200,.95)';x.lineWidth=2.2;for(const p of[[[-26,-73],[-41,-52],[-33,-12],[-49,38]],[[26,-73],[41,-52],[33,-12],[47,34]],[[-34,-68],[-60,-43],[-86,-31]],[[34,-68],[60,-43],[88,-33]]]){curve(x,q(p),false);x.stroke();}
 for(let i=0;i<110;i++){const a=rr(0,6.28),r=Math.sqrt(rnd())*330,b=mx+Math.cos(a)*r*1.1,d=430+Math.sin(a)*r*.62;if(d>H)continue;const s=rr(1,2.8);halo(x,b,d,s*8,'255,214,110',.6);disc(x,b,d,s,'#fff0b0');}
 return finish(c,x,{bloom:.26,grain:.035,vig:.36});};

DRAW.web=()=>{seed=77;const[c,x]=sheet();x.fillStyle=lin(x,0,0,W,H,'#05060f','#14071a','#3a0713','#0a0510');x.fillRect(0,0,W,H);halo(x,960,560,560,'255,30,50',.62);halo(x,420,30,480,'40,80,255',.42);halo(x,800,240,330,'255,60,70',.30);
 soft(x,1.4,()=>{for(let i=0;i<64;i++){const a=rr(250,W+30),b=rr(0,H+20),r=rr(8,42),col=rnd()>.42?'255,56,64':rnd()>.4?'70,120,255':'255,170,110';x.fillStyle=rad(x,a,b,r,[0,`rgba(${col},${rr(.03,.09)})`],[.82,`rgba(${col},${rr(.08,.18)})`],[1,`rgba(${col},0)`]);x.fillRect(a-r,b-r,2*r,2*r);}});
 const cx=790,cy=286,N=19,A=[];for(let i=0;i<N;i++)A.push(i/N*6.2832+rr(-.075,.075));const ray=(i,r)=>{const a=A[(i+N)%N];return[cx+Math.cos(a)*r*1.05,cy+Math.sin(a)*r];};
 const tint=(a,b)=>{const t=Math.max(0,Math.min(1,(a-300)/700+(b-300)/900));return[150+105*t|0,176-60*t|0,255-115*t|0];};
 const segs=[];for(let i=0;i<N;i++){const e=ray(i,960);segs.push({p:[[cx,cy],[(cx+e[0])/2+rr(-4,4),(cy+e[1])/2+5],e],w:1.8,f:0});}
 let rad0=26;for(let k=0;k<22;k++){const rk=rad0+k*k*.62+k*17;for(let i=0;i<N;i++){if(k>4&&rnd()<.035)continue;const a=ray(i,rk+rr(-3.5,3.5)),b=ray(i+1,rk+k*.6+rr(-3.5,3.5)),mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,s=.115+k*.004;segs.push({p:[a,[mx+(cx-mx)*s,my+(cy-my)*s+4],b],w:1.15,f:1});}}
 for(const pass of[0,1])for(const s of segs){const[a,m,b]=s.p;x.beginPath();x.moveTo(...a);x.quadraticCurveTo(...m,...b);const t=tint(...m);if(!pass){x.strokeStyle=`rgba(${t},.22)`;x.lineWidth=s.w*4.5;}else{x.strokeStyle=`rgba(${t.map(v=>Math.min(255,v+40))},.85)`;x.lineWidth=s.w;}x.stroke();}
 for(const s of segs.filter(s=>s.f)){const[a,m,b]=s.p,L=Math.hypot(a[0]-b[0],a[1]-b[1]),n=L/9|0;for(let i=0;i<=n;i++){if(rnd()<.32)continue;const t=(i+rr(-.2,.2))/Math.max(1,n),u=1-t,px=u*u*a[0]+2*u*t*m[0]+t*t*b[0],py=u*u*a[1]+2*u*t*m[1]+t*t*b[1];if(px<-9||px>W+9||py<-9||py>H+9)continue;const big=rnd()>.93,r=big?rr(3.6,6):rr(1,2.5),k=tint(px,py);x.fillStyle=x.createRadialGradient(px-r*.3,py-r*.4,0,px,py,r)&&rad(x,px-r*.25,py-r*.35,r*1.35,[0,'#fff'],[.3,`rgb(${k.map(v=>Math.min(255,v+50))})`],[.75,`rgba(${k.map(v=>v*.45|0)},.95)`],[1,`rgba(${k},.8)`]);x.beginPath();x.arc(px,py+r*.4,r,0,7);x.fill();if(big)halo(x,px,py,r*5,k.join(','),.45);}}
 // the owner of the web: a small machine
 x.save();x.translate(cx,cy);x.rotate(.10);const leg=(p,w)=>{x.strokeStyle='#0a0a12';x.lineWidth=w+3;poly(x,p,false);x.stroke();x.strokeStyle='#7b86a8';x.lineWidth=w;x.stroke();x.strokeStyle='rgba(255,120,120,.9)';x.lineWidth=1.3;poly(x,p.map(([a,b])=>[a+1,b-1.5]),false);x.stroke();p.slice(1,3).forEach(([a,b])=>{disc(x,a,b,w*.9,'#14141f');disc(x,a,b,w*.45,'#ff4a55');});};
 for(const s of[-1,1])for(const p of[[[10,-22],[40,-62],[56,-108],[50,-138]],[[13,-12],[58,-32],[94,-60],[112,-96]],[[13,2],[60,8],[98,34],[116,76]],[[10,12],[42,48],[58,98],[48,140]]])leg(p.map(([a,b])=>[a*s,b]),5);
 x.shadowColor='rgba(0,0,0,.8)';x.shadowBlur=16*SS;x.fillStyle=rad(x,-10,18,64,'#5a6180','#23263a','#0a0a13');poly(x,[[-14,2],[14,2],[31,20],[31,54],[14,76],[-14,76],[-31,54],[-31,20]]);x.fill();x.shadowBlur=0;x.strokeStyle='#97a2c8';x.lineWidth=1.6;x.stroke();x.fillStyle=rad(x,-6,-22,34,'#6a7294','#20222f');poly(x,[[-9,-34],[9,-34],[19,-22],[19,-6],[9,6],[-9,6],[-19,-6],[-19,-22]]);x.fill();x.stroke();
 x.shadowColor='#ff2a3c';x.shadowBlur=22*SS;x.fillStyle='#ff4552';Cpath(x,0,39,17,.42);x.fill();x.fill();x.shadowBlur=9*SS;for(const[a,b,r]of[[-8,-27,3.6],[8,-27,3.6],[-3,-31,2],[3,-31,2]])disc(x,a,b,r,'#ffd0d2');x.restore();
 return finish(c,x,{bloom:.42,grain:.04,vig:.42});};

DRAW.kyiv=()=>{seed=52;const[c,x]=sheet();const wy=512;x.fillStyle=lin(x,0,0,0,wy,'#070b26','#152452','#4b3a78','#c9647a','#ffb46a');x.fillRect(0,0,W,wy);for(let i=0;i<190;i++)disc(x,rr(0,W),rr(0,230),rr(.5,1.6),`rgba(255,248,225,${rr(.2,.95)})`);
 soft(x,8,()=>{for(const[a,b,w,h,k]of[[180,330,260,12,.4],[520,366,300,13,.5],[900,300,240,12,.4],[380,268,180,8,.22],[760,240,200,8,.2]]){x.fillStyle=`rgba(255,150,140,${k})`;x.beginPath();x.ellipse(a,b,w,h,0,0,7);x.fill();}});
 halo(x,560,500,420,'255,170,100',.55);
 // the far bank on the left
 x.fillStyle='#3b2c5c';x.beginPath();x.moveTo(0,wy);let y=462;for(let a=0;a<=620;a+=rr(14,34)){y=rr(438,474);x.lineTo(a,y);x.lineTo(a+rr(12,26),y);}x.lineTo(620,wy);x.fill();for(let i=0;i<120;i++){x.fillStyle=`rgba(255,${190+rnd()*50|0},130,${rr(.4,.95)})`;x.fillRect(rr(0,560),rr(468,508),2,2.6);}
 // the hill
 const hill=(a)=>a<430?wy:wy-128*Math.pow(Math.min(1,(a-430)/200),.72)+7*Math.sin(a*.03);const tree=(col,dy,r1,r2,n)=>{x.fillStyle=col;x.beginPath();x.moveTo(430,wy);for(let a=430;a<=W+10;a+=8)x.lineTo(a,hill(a)+dy);x.lineTo(W+10,wy);x.fill();for(let i=0;i<n;i++){const a=rr(440,W+10);disc(x,a,hill(a)+dy+rr(-3,wy-hill(a)-dy-8)*rnd(),rr(r1,r2),col);}};
 tree('#1d2450',-3,6,13,240);
 // stone and gold
 const wall=(a,b,w,h)=>{x.fillStyle=lin(x,a,0,a+w,0,'#fff0d0','#f3cf9a','#b98a6e');x.fillRect(a,b,w,h);x.fillStyle=lin(x,0,b,0,b+h,'rgba(60,40,90,.42)','rgba(255,190,110,.10)');x.fillRect(a,b,w,h);};
 const gold=(a,b,r)=>lin(x,a-r,0,a+r,0,[0,'#9a5a14'],[.22,'#f3b53a'],[.42,'#fff4c0'],[.62,'#e79a22'],[1,'#7a3f0c']);
 const cross=(a,b,s)=>{x.strokeStyle='#ffe08a';x.lineWidth=s*.17;x.beginPath();x.moveTo(a,b);x.lineTo(a,b-s);x.moveTo(a-s*.3,b-s*.64);x.lineTo(a+s*.3,b-s*.64);x.stroke();};
 const dome=(a,b,r)=>{wall(a-r*.62,b-r*.9,r*1.24,r*.95);x.fillStyle='#5a3550';for(const d of[-.34,0,.34]){x.beginPath();x.roundRect(a+d*r-r*.075,b-r*.72,r*.15,r*.55,r*.07);x.fill();}x.fillStyle=gold(a,b,r*.74);x.fillRect(a-r*.74,b-r*.98,r*1.48,r*.1);
  x.beginPath();x.moveTo(a-r*.66,b-r*.96);x.bezierCurveTo(a-r*1.10,b-r*1.42,a-r*.72,b-r*1.86,a-r*.24,b-r*2.02);x.lineTo(a+r*.24,b-r*2.02);x.bezierCurveTo(a+r*.72,b-r*1.86,a+r*1.10,b-r*1.42,a+r*.66,b-r*.96);x.closePath();x.fillStyle=gold(a,b,r*.92);x.fill();x.strokeStyle='rgba(120,60,10,.35)';x.lineWidth=1;for(const d of[-.5,-.18,.18,.5]){x.beginPath();x.moveTo(a+d*r*1.1,b-r*.98);x.quadraticCurveTo(a+d*r*1.65,b-r*1.5,a+d*r*.4,b-r*2);x.stroke();}
  wall(a-r*.17,b-r*2.36,r*.34,r*.36);x.fillStyle=gold(a,b,r*.3);x.beginPath();x.moveTo(a-r*.2,b-r*2.34);x.bezierCurveTo(a-r*.38,b-r*2.56,a-r*.12,b-r*2.72,a,b-r*2.86);x.bezierCurveTo(a+r*.12,b-r*2.72,a+r*.38,b-r*2.56,a+r*.2,b-r*2.34);x.fill();cross(a,b-r*2.82,r*.66);halo(x,a-r*.2,b-r*1.5,r*1.5,'255,210,110',.34);};
 // the cathedral
 const gy=404;wall(764,gy-66,236,74);x.fillStyle='#6b4052';for(let i=0;i<9;i++){x.beginPath();x.roundRect(777+i*24.6,gy-50,10,32,[5,5,0,0]);x.fill();}x.fillStyle='#ffcf6e';for(const i of[1,4,6]){x.beginPath();x.roundRect(777+i*24.6,gy-50,10,32,[5,5,0,0]);x.fill();}
 for(const[a,w,h]of[[790,46,26],[882,64,40],[974,46,26]]){wall(a-w/2,gy-66-h*.4,w,h*.45);x.beginPath();x.moveTo(a-w/2-4,gy-66-h*.4);x.quadraticCurveTo(a-w*.34,gy-66-h,a,gy-66-h*1.15);x.quadraticCurveTo(a+w*.34,gy-66-h,a+w/2+4,gy-66-h*.4);x.closePath();x.fillStyle='#2e6a56';x.fill();}
 dome(792,gy-74,23);dome(974,gy-74,23);dome(836,gy-88,24);dome(930,gy-88,24);dome(882,gy-96,36);
 // the bell tower
 const tx=672;let ty=gy+2;for(const[w,h,n]of[[98,56,3],[84,62,4],[68,56,4],[50,38,3]]){ty-=h;wall(tx-w/2,ty,w,h);x.fillStyle='#fff3da';x.fillRect(tx-w/2-5,ty-4,w+10,5);x.fillStyle='rgba(90,50,70,.35)';x.fillRect(tx-w/2-3,ty+1,w+6,3);for(let i=0;i<n;i++){const s=w/n,a=tx-w/2+s*(i+.5);x.fillStyle=n===3&&w>90?'#6b4052':'#ffc864';x.beginPath();x.roundRect(a-s*.2,ty+h*.26,s*.4,h*.62,[s*.2,s*.2,0,0]);x.fill();}x.fillStyle='rgba(255,246,224,.9)';for(let i=0;i<=n;i++){const a=tx-w/2+w*i/n;x.fillRect(a-2.2,ty+6,4.4,h-7);}}
 x.beginPath();x.moveTo(tx-29,ty-3);x.bezierCurveTo(tx-38,ty-24,tx-24,ty-40,tx-8,ty-46);x.lineTo(tx+8,ty-46);x.bezierCurveTo(tx+24,ty-40,tx+38,ty-24,tx+29,ty-3);x.closePath();x.fillStyle=gold(tx,ty,34);x.fill();wall(tx-6,ty-58,12,13);x.fillStyle=gold(tx,ty,10);x.beginPath();x.ellipse(tx,ty-63,8,8,0,0,7);x.fill();cross(tx,ty-68,24);halo(x,tx-6,ty-26,64,'255,214,120',.5);
 halo(x,tx,gy,150,'255,180,90',.35);halo(x,882,gy,220,'255,180,90',.35);
 tree('#121a3c',42,8,17,330);for(let i=0;i<34;i++){const a=rr(480,W),b=rr(hill(a)+34,wy-6);halo(x,a,b,13,'255,200,110',.7);disc(x,a,b,1.6,'#ffeab0');}
 // the bridge
 x.fillStyle='#0d1230';x.fillRect(0,470,560,13);for(let a=36;a<560;a+=88){x.fillRect(a-7,483,14,34);x.fillStyle='#0d1230';x.beginPath();x.moveTo(a-44,483);x.quadraticCurveTo(a,496,a-7,512);x.lineTo(a+7,512);x.quadraticCurveTo(a,496,a+44,483);x.fill();}
 for(let a=14;a<560;a+=33){x.fillStyle='#0d1230';x.fillRect(a-1,448,2,24);halo(x,a,447,17,'255,214,140',.9);disc(x,a,447,2.2,'#fff3cf');}
 // the river repeats it all
 const im=document.createElement('canvas');im.width=c.width;im.height=c.height;im.getContext('2d').drawImage(c,0,0);x.save();x.beginPath();x.rect(0,wy,W,H-wy);x.clip();for(let b=0;b<H-wy;b+=2){const s=Math.sin(b*.55)*(1+b*.05)+Math.sin(b*.21+1)*(1+b*.07);x.drawImage(im,0,Math.max(0,(wy-2-b*1.75))*SS,W*SS,2*SS,s*1.6-4,wy+b,W+8,2.4);}x.fillStyle=lin(x,0,wy,0,H,'rgba(10,16,48,.30)','rgba(6,9,32,.80)');x.fillRect(0,wy,W,H-wy);x.restore();
 x.save();x.globalCompositeOperation='screen';for(let i=0;i<230;i++){const b=rr(wy+3,H),k=(b-wy)/(H-wy);x.fillStyle=`rgba(255,${180+rnd()*50|0},120,${rr(.05,.34)})`;x.fillRect(rr(0,W),b,rr(6,44)*(.4+k),1+k);}x.restore();
 return finish(c,x,{bloom:.30,grain:.03,vig:.34});};

DRAW.bill=()=>{seed=3;const[c,x]=sheet();const D='#12351f',M='#5f9150',L='#a8dc78';x.fillStyle=lin(x,0,0,W,H,'#c3ee93','#a5da74','#8cc862');x.fillRect(0,0,W,H);
 x.save();x.globalAlpha=.32;x.strokeStyle='#4f8a47';x.lineWidth=1.3;for(let k=0;k<30;k++){x.beginPath();for(let a=0;a<=W;a+=6){const b=k*24-20+13*Math.sin(a*.021+k*.55)+7*Math.sin(a*.05-k*.3);a?x.lineTo(a,b):x.moveTo(a,b);}x.stroke();}x.restore();
 const cut=(a,b,w,h,k)=>poly(x,[[a+k,b],[a+w-k,b],[a+w,b+k],[a+w,b+h-k],[a+w-k,b+h],[a+k,b+h],[a,b+h-k],[a,b+k]]);
 x.strokeStyle=D;x.lineWidth=26;x.strokeRect(0,0,W,H);x.lineWidth=9;cut(40,40,W-80,H-80,88);x.stroke();x.lineWidth=2.5;cut(56,56,W-112,H-112,84);x.stroke();
 const cube=(a,b,s)=>{const t=s*.5;for(const[p,f]of[[[[0,-s],[s*.87,-t],[0,0],[-s*.87,-t]],'#d4f5ab'],[[[-s*.87,-t],[0,0],[0,s],[-s*.87,t]],M],[[[s*.87,-t],[0,0],[0,s],[s*.87,t]],'#3c6f3c']]){poly(x,p.map(([u,v])=>[a+u,b+v]));x.fillStyle=f;x.fill();x.strokeStyle=D;x.lineWidth=5;x.stroke();}};
 for(const[a,b]of[[54,56],[W-54,56],[54,H-56],[W-54,H-56]])cube(a,b,24);
 // the medallion
 x.save();x.translate(752,322);x.scale(.9,.9);x.translate(-668,-322);const cx=668,cy=322,oct=(r,k=.414)=>poly(x,[[r,-r*k],[r*k,-r],[-r*k,-r],[-r,-r*k],[-r,r*k],[-r*k,r],[r*k,r],[r,r*k]].map(([a,b])=>[cx+a,cy+b]));
 x.save();x.translate(9,11);oct(214);x.fillStyle='rgba(18,53,31,.35)';x.fill();x.restore();oct(214);x.fillStyle=lin(x,cx-200,cy-200,cx+200,cy+200,'#77ad5c','#4a8048','#2f6238');x.fill();x.save();x.clip();
 x.strokeStyle='rgba(190,238,150,.30)';x.lineWidth=2;for(let k=0;k<60;k++){const a=k*Math.PI/30;x.beginPath();x.moveTo(cx+Math.cos(a)*120,cy+Math.sin(a)*120);x.lineTo(cx+Math.cos(a+.05)*250,cy+Math.sin(a+.05)*250);x.stroke();}
 x.strokeStyle='rgba(200,245,160,.42)';x.lineWidth=1.6;for(let j=0;j<16;j++){x.beginPath();for(let i=0;i<=240;i++){const a=i/240*6.2832,r=168+20*Math.sin(a*12+j*.393);const px=cx+Math.cos(a)*r,py=cy+Math.sin(a)*r;i?x.lineTo(px,py):x.moveTo(px,py);}x.stroke();}x.restore();
 oct(214);x.strokeStyle=D;x.lineWidth=11;x.stroke();oct(196);x.lineWidth=3;x.stroke();
 // the letter C, cut like a stone
 x.save();x.translate(10,12);Cpath(x,cx,cy,112,.42);x.fillStyle='rgba(10,34,20,.55)';x.fill();x.restore();Cpath(x,cx,cy,112,.42);x.fillStyle=lin(x,cx-112,cy-112,cx+112,cy+112,'#efffd0','#c4f08e','#8fd062');x.fill();x.save();x.clip();x.fillStyle='rgba(255,255,255,.55)';poly(x,[[cx-112,cy-112],[cx+112,cy-112],[cx+65,cy-65],[cx-65,cy-65]]);x.fill();x.fillStyle='rgba(30,90,46,.30)';poly(x,[[cx-112,cy+112],[cx+112,cy+112],[cx+65,cy+65],[cx-65,cy+65]]);x.fill();x.fillStyle='rgba(30,90,46,.13)';poly(x,[[cx-112,cy-112],[cx-65,cy-65],[cx-65,cy+65],[cx-112,cy+112]]);x.fill();x.restore();Cpath(x,cx,cy,112,.42);x.strokeStyle=D;x.lineWidth=9;x.stroke();
 // the hryvnia sign, twice
 const hrn=(a,b,s)=>{const p=()=>{x.beginPath();x.moveTo(a-.52*s,b-.62*s);x.bezierCurveTo(a-.3*s,b-1.02*s,a+.62*s,b-1.02*s,a+.52*s,b-.42*s);x.bezierCurveTo(a+.46*s,b-.08*s,a-.44*s,b+.06*s,a-.5*s,b+.42*s);x.bezierCurveTo(a-.6*s,b+1.02*s,a+.32*s,b+1.02*s,a+.54*s,b+.60*s);x.moveTo(a-.80*s,b-.15*s);x.lineTo(a+.80*s,b-.15*s);x.moveTo(a-.80*s,b+.17*s);x.lineTo(a+.80*s,b+.17*s);};x.lineCap='butt';p();x.strokeStyle=D;x.lineWidth=s*.42;x.stroke();x.save();p();x.strokeStyle=M;x.lineWidth=s*.25;x.stroke();x.restore();x.lineCap='round';};
 x.fillStyle=D;x.fillRect(cx-128,cy+212,256,34);x.fillStyle=L;x.fillRect(cx-122,cy+217,244,24);x.fillStyle=D;for(let i=0;i<4;i++)cube(cx-78+i*52,cy+229,8);x.restore();hrn(232,322,104);
 return finish(c,x,{bloom:.05,grain:.02,vig:.16});};
window.make=(name)=>{const s=DRAW[name]?DRAW[name]():name==='board'?board():gl(name);const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(s,0,0,W,H);return c.toDataURL('image/webp',.88);};
