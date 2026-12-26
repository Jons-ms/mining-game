DRAW.car=()=>{seed=21;const[c,x]=sheet('mount');
 // ground
 x.fillStyle=lin(x,0,428,0,643,'#7c3d6b','#43254f','#1a1130');x.fillRect(0,428,W,215);
 // tree line
 for(let l=0;l<2;l++){x.fillStyle=['#5a2f63','#36204a'][l];x.beginPath();x.moveTo(0,450);for(let a=0;a<=W;a+=5)x.lineTo(a,(l?424:412)-rr(0,l?20:13)-7*Math.sin(a*.021+l*2));x.lineTo(W,450);x.fill();}
 // sakura
 const sak=(cx,cy,w,h,n)=>{x.strokeStyle='#2a1433';for(let i=0;i<6;i++){x.lineWidth=9-i;x.beginPath();x.moveTo(cx+rr(-6,6),cy+h*1.25);x.quadraticCurveTo(cx+rr(-10,10),cy+h*.6,cx+rr(-w*.7,w*.7),cy+rr(-h*.4,h*.2));x.stroke();}
  const cl=[];for(let i=0;i<22;i++){const a=rnd()*6.28,r=Math.sqrt(rnd());cl.push([cx+Math.cos(a)*r*w*.86,cy+Math.sin(a)*r*h*.72,rr(.30,.46)*h]);}cl.sort((a,b)=>a[1]-b[1]);
  for(const[a,b,r]of cl)for(const[col,dx,dy,s,m]of[['#55264f',-2,7,1,20],['#8a3a68',0,2,.95,22],['#bd5a80',3,-3,.78,17],['#ea8699',6,-7,.58,10],['#ffc0b8',9,-11,.40,4]])for(let i=0;i<m;i++){const t=rnd()*6.28,q=Math.sqrt(rnd())*s*r;disc(x,a+dx+Math.cos(t)*q*1.35,b+dy+Math.sin(t)*q,rr(1.8,5.2),col);}};
 sak(60,372,150,66,620);sak(262,402,96,44,420);sak(975,382,120,62,560);
 // the road: wet asphalt with the sky in it
 x.fillStyle=lin(x,0,462,0,643,'#3a2147','#241638','#120c22');x.beginPath();x.moveTo(0,470);x.lineTo(W,452);x.lineTo(W,643);x.lineTo(0,643);x.fill();
 x.strokeStyle='rgba(255,190,170,.45)';x.lineWidth=2.5;x.beginPath();x.moveTo(0,472);x.lineTo(W,454);x.stroke();
 soft(x,3,()=>{for(let i=0;i<70;i++){const y=rr(480,640),w=rr(30,190);x.fillStyle=`rgba(${rnd()>.5?'255,140,130':'190,90,150'},${rr(.04,.17)})`;x.fillRect(rr(-50,W),y,w,rr(1,4));}});
 // a lamp
 x.strokeStyle='#1d1230';x.lineWidth=5;x.beginPath();x.moveTo(470,468);x.lineTo(470,262);x.quadraticCurveTo(470,246,490,246);x.lineTo(512,248);x.stroke();halo(x,512,254,92,'255,206,140',.85);disc(x,512,253,5,'#fff2d2');halo(x,505,486,120,'255,180,120',.22);
 // the car, facing left; own design
 const car=(refl)=>{const T=(p)=>p.map(([a,b])=>[a,b]);x.save();x.translate(520,590);x.scale(1.08,refl?-1.08:1.08);if(refl)x.translate(0,2);
  const body=[[8,-30],[2,-46],[6,-64],[22,-74],[70,-84],[132,-94],[172,-117],[206,-131],[240,-136],[282,-131],[326,-114],[362,-103],[404,-104],[418,-100],[416,-84],[421,-66],[418,-40],[404,-27]];
  const shape=()=>{x.beginPath();x.moveTo(8,-30);x.quadraticCurveTo(0,-46,5,-62);x.quadraticCurveTo(12,-74,40,-79);x.quadraticCurveTo(96,-88,134,-95);x.quadraticCurveTo(176,-122,206,-131);x.quadraticCurveTo(244,-141,284,-131);x.quadraticCurveTo(326,-117,364,-104);x.lineTo(410,-108);x.lineTo(422,-104);x.quadraticCurveTo(415,-92,420,-78);x.quadraticCurveTo(425,-52,414,-28);x.lineTo(386,-24);x.arc(338,-39,48,.32,Math.PI-.32,true);x.lineTo(136,-22);x.arc(88,-39,48,.36,Math.PI-.36,true);x.closePath();};
  if(!refl){soft(x,7,()=>{x.fillStyle='rgba(6,2,16,.85)';x.beginPath();x.ellipse(212,2,214,13,0,0,7);x.fill();});}
  shape();x.fillStyle=lin(x,0,-140,0,-22,[0,'#51789a'],[.24,'#2d4766'],[.36,'#17233f'],[.44,'#0e162c'],[.62,'#1b2745'],[.74,'#0b1022'],[1,'#05060f']);x.fill();
  x.save();shape();x.clip();
  x.fillStyle=lin(x,0,0,430,0,'rgba(255,150,140,0)','rgba(255,150,140,.10)','rgba(255,170,150,.55)');x.fillRect(0,-150,430,64);
  // shoulder light and lower line
  x.strokeStyle='rgba(255,190,190,.85)';x.lineWidth=1.8;x.beginPath();x.moveTo(6,-66);x.quadraticCurveTo(150,-92,300,-91);x.quadraticCurveTo(370,-90,420,-96);x.stroke();
  x.strokeStyle='rgba(150,190,255,.32)';x.lineWidth=5;x.beginPath();x.moveTo(140,-40);x.quadraticCurveTo(210,-50,292,-46);x.stroke();
  x.fillStyle='#04050c';x.fillRect(0,-31,430,12);
  x.restore();
  // glass
  x.beginPath();x.moveTo(146,-96);x.quadraticCurveTo(182,-119,210,-126);x.quadraticCurveTo(244,-134,278,-126);x.quadraticCurveTo(306,-117,330,-105);x.lineTo(318,-96);x.closePath();x.fillStyle=lin(x,150,-130,320,-96,'#0d1330','#6d4a78','#ffab96');x.fill();x.strokeStyle='#070913';x.lineWidth=3;x.stroke();
  x.strokeStyle='#0a0d1c';x.lineWidth=6;x.beginPath();x.moveTo(252,-131);x.lineTo(262,-96);x.stroke();x.strokeStyle='rgba(255,255,255,.35)';x.lineWidth=2;x.beginPath();x.moveTo(176,-101);x.lineTo(206,-121);x.stroke();
  // door, handle, mirror
  x.strokeStyle='rgba(0,0,0,.6)';x.lineWidth=1.6;x.beginPath();x.moveTo(158,-94);x.quadraticCurveTo(150,-60,160,-34);x.moveTo(264,-94);x.quadraticCurveTo(276,-66,262,-34);x.stroke();x.fillStyle='#8fa8cc';x.fillRect(236,-79,18,3);x.fillStyle='#16213c';x.beginPath();x.ellipse(163,-101,10,6,-.3,0,7);x.fill();
  // lights
  x.fillStyle='#ffe9d0';poly(x,[[8,-66],[40,-73],[30,-64],[10,-60]]);x.fill();
  x.fillStyle='#ff2a4a';x.beginPath();x.moveTo(420,-88);x.lineTo(382,-88);x.lineTo(388,-79);x.lineTo(419,-78);x.closePath();x.fill();x.fillStyle='#ffd0d4';x.fillRect(392,-85,26,2.4);
  // wheels
  for(const w of[88,338]){disc(x,w,-39,39,'#04050b');x.strokeStyle='#1a1e30';x.lineWidth=3;x.beginPath();x.arc(w,-39,36,0,7);x.stroke();disc(x,w,-39,27,'#10142a');x.strokeStyle=lin(x,w-20,-60,w+20,-15,'#ffd2c2','#8c93b8','#3a4166');x.lineWidth=4;for(let i=0;i<10;i++){const a=i*.6283+.2;x.beginPath();x.moveTo(w+Math.cos(a)*6,-39+Math.sin(a)*6);x.lineTo(w+Math.cos(a+.12)*25,-39+Math.sin(a+.12)*25);x.stroke();}x.lineWidth=2.5;x.beginPath();x.arc(w,-39,27,0,7);x.stroke();disc(x,w,-39,6,'#c9b7c4');}
  x.restore();};
 x.save();x.globalAlpha=.34;x.filter=`blur(${2.6*SS}px)`;car(true);x.restore();car(false);
 halo(x,968,498,100,'255,40,80',.9);halo(x,962,600,120,'255,40,90',.42);halo(x,532,520,60,'255,225,190',.6);
 for(let i=0;i<60;i++){x.save();x.translate(rr(0,W),rr(250,630));x.rotate(rr(0,6));x.fillStyle=`rgba(255,${190+rnd()*40|0},205,${rr(.4,.95)})`;x.beginPath();x.ellipse(0,0,rr(1.6,3.8),rr(1,2),0,0,7);x.fill();x.restore();}
 return finish(c,x,{bloom:.30,grain:.035,vig:.30});};

DRAW.storm=()=>{seed=5;const[c,x]=sheet('storm');const hy=412,vx=700;
 // the field
 x.fillStyle=lin(x,0,hy,0,643,'#7a2a12','#3a1408','#140604');x.fillRect(0,hy,W,H-hy);
 for(let i=0;i<5200;i++){const t=Math.pow(rnd(),1.7),y=hy+3+t*230,px=rr(-20,W+20),h=2+t*20;x.strokeStyle=`rgba(${rnd()>.55?'255,140,50':rnd()>.5?'120,40,16':'30,8,6'},${.12+.3*rnd()})`;x.lineWidth=.6+t*1.4;x.beginPath();x.moveTo(px,y);x.lineTo(px+rr(-4,6)*t,y-h);x.stroke();}
 // tree line
 x.fillStyle='#1a0608';x.beginPath();x.moveTo(0,hy+4);for(let a=0;a<=W;a+=4)x.lineTo(a,hy-4-rr(0,9)-(Math.abs(a-vx)>60?6+5*Math.sin(a*.03):0));x.lineTo(W,hy+4);x.fill();
 // the road
 poly(x,[[vx-5,hy],[vx+5,hy],[vx+330,643],[vx-420,643]]);x.fillStyle=lin(x,0,hy,0,643,'#8c3a24','#3b1c1e','#1a0f16');x.fill();
 x.save();x.clip();for(let i=0;i<900;i++){const t=Math.pow(rnd(),1.5);x.fillStyle=`rgba(255,150,90,${rr(.02,.14)})`;x.fillRect(rr(250,W),hy+t*231,rr(2,26)*t+1,1+t*1.4);}x.restore();
 x.strokeStyle='rgba(255,196,130,.75)';for(const e of[-402,314]){poly(x,[[vx+(e<0?-4.6:4.6),hy],[vx+e*.985,643],[vx+e*.95,643]]);x.fillStyle='rgba(255,200,150,.6)';x.fill();}
 for(let i=0;i<9;i++){const a=Math.pow(i/9,2.1),b=Math.pow((i+.5)/9,2.1),y1=hy+2+a*231,y2=hy+2+b*231,m=(y)=>vx-45*(y-hy)/231,w=(y)=>.6+7*(y-hy)/231;poly(x,[[m(y1)-w(y1),y1],[m(y1)+w(y1),y1],[m(y2)+w(y2),y2],[m(y2)-w(y2),y2]]);x.fillStyle='#ffc451';x.fill();}
 // poles going away on the right
 let prev=null;for(let i=0;i<6;i++){const k=Math.pow(.56,i),px=vx+36+290*k,by=hy+150*k,h=400*k;x.strokeStyle='#120407';x.lineWidth=9*k+.6;x.beginPath();x.moveTo(px,by);x.lineTo(px+4*k,by-h);x.stroke();x.lineWidth=5*k+.5;const y=by-h+30*k;x.beginPath();x.moveTo(px-44*k,y);x.lineTo(px+50*k,y+3*k);x.stroke();if(prev){x.lineWidth=.9;x.strokeStyle='rgba(16,3,6,.9)';for(const s of[-42,0,46]){x.beginPath();x.moveTo(prev[0]+s*prev[2],prev[1]);x.quadraticCurveTo((prev[0]+px)/2+s*k,(prev[1]+y)/2+40*k,px+s*k,y);x.stroke();}}prev=[px,y,k];}
 // lightning
 const bolt=(a,b,d,e,w,n=0)=>{const p=[[a,b]];const N=13;for(let i=1;i<N;i++)p.push([a+(d-a)*i/N+rr(-13,13),b+(e-b)*i/N+rr(-5,5)]);p.push([d,e]);x.save();x.shadowColor='#ff9ad0';x.shadowBlur=26*SS;poly(x,p,false);x.strokeStyle='#ffd9f0';x.lineWidth=w;x.stroke();x.shadowBlur=8*SS;x.strokeStyle='#fff';x.lineWidth=w*.55;x.stroke();x.restore();if(n<2)for(let i=0;i<2;i++){const q=p[3+(rnd()*7|0)];bolt(q[0],q[1],q[0]+rr(-70,70),q[1]+rr(40,95),w*.45,n+1);}};
 bolt(560,170,512,404,3);halo(x,514,404,110,'255,170,220',.55);
 // one rider who has stopped to look, a foot on the ground
 const px=668,py=596,k=1.72,Q=(p)=>p.map(([a,b])=>[px+a*k,py+b*k]);soft(x,3,()=>{x.fillStyle='rgba(8,2,4,.62)';poly(x,[[px-26,py],[px+30,py],[px+8,650],[px-90,650]]);x.fill();});
 const ln=(w,col,...p)=>{x.strokeStyle=col;x.lineWidth=w*k;curve(x,Q(p),false);x.stroke();};const D='#0c0508';
 ln(3,D,[-31,-57],[-20,-60],[0,-55],[20,-60],[31,-57]);ln(4.6,'#e9dfd2',[-32,-57],[-27,-58]);ln(4.6,'#e9dfd2',[32,-57],[27,-58]);
 ln(9,'#1c1530',[-5,-40],[-13,-24],[-17,-2]);ln(5.4,'#e9dfd2',[-24,-.5],[-16,-.5]);ln(9,'#1c1530',[5,-40],[12,-28],[9,-14]);ln(5,'#e9dfd2',[8,-11],[16,-11]);
 x.fillStyle='#07030a';x.beginPath();x.ellipse(px,py-15*k,4.6*k,19*k,0,0,7);x.fill();x.strokeStyle='#5b4a55';x.lineWidth=1.2*k;x.beginPath();x.ellipse(px,py-15*k,3*k,17*k,0,0,7);x.stroke();ln(3.4,'#2c6f7a',[-4,-20],[-4.5,-34],[0,-40],[4.5,-34],[4,-20]);
 x.fillStyle=D;x.beginPath();x.ellipse(px,py-41*k,11*k,4.4*k,0,0,7);x.fill();
 x.fillStyle='#6e1620';curve(x,Q([[-14,-79],[-16,-62],[-11,-44],[11,-44],[16,-62],[14,-79],[0,-85]]));x.fill();ln(7,'#7d1a25',[-13,-76],[-23,-68],[-28,-58]);ln(7,'#7d1a25',[13,-76],[23,-68],[28,-58]);
 x.fillStyle='#22324e';x.beginPath();x.roundRect(px-10.5*k,py-80*k,21*k,29*k,6*k);x.fill();x.fillStyle='#304566';x.beginPath();x.roundRect(px-7.5*k,py-66*k,15*k,12*k,3*k);x.fill();
 disc(x,px,py-93*k,9.4*k,'#241014');x.fillStyle=lin(x,px-11*k,0,px+11*k,0,'#1b7f86','#2fb3b0','#186a74');x.beginPath();x.ellipse(px,py-96*k,11.4*k,10.6*k,0,Math.PI,0);x.lineTo(px+11*k,py-92*k);x.quadraticCurveTo(px,py-88.5*k,px-11*k,py-92*k);x.fill();for(const a of[-5.4,0,5.4])ln(2,'#0d3a42',[a*.8,-103.5],[a,-94]);
 x.strokeStyle='rgba(255,176,96,.95)';x.lineWidth=2.4;for(const p of[[[11.6,-95],[8,-103.5],[0,-107],[-8,-103.5],[-11.6,-95]],[[31,-61],[25,-71],[12,-81]],[[-31,-61],[-25,-71],[-12,-81]]]){curve(x,Q(p),false);x.stroke();}
 halo(x,px,py-33*k,46,'255,40,40',.95);disc(x,px,py-33*k,3.4*k,'#ff5a4a');
 for(let i=0;i<70;i++)disc(x,rr(300,W),rr(150,620),rr(.6,2),`rgba(255,${150+rnd()*70|0},80,${rr(.3,.9)})`);
 return finish(c,x,{bloom:.38,grain:.045,vig:.38});};

DRAW.mask=()=>{seed=9;const[c,x]=sheet('mask');for(let i=0;i<90;i++){const a=Math.pow(rnd(),.6),px=300+a*720,py=rr(120,640),r=rr(.7,2.4);halo(x,px,py,r*7,'255,120,40',.5);disc(x,px,py,r,`rgba(255,${170+rnd()*60|0},110,.95)`);}return finish(c,x,{bloom:.32,grain:.05,vig:.35});};

DRAW.zone=()=>{seed=33;const[c,x]=sheet();x.fillStyle=lin(x,0,0,0,H,'#04303c','#0a6470','#17a5a6','#0b4a55');x.fillRect(0,0,W,H);halo(x,730,415,430,'150,255,240',.95);
 soft(x,26,()=>{for(let i=0;i<26;i++){x.fillStyle=`rgba(${rnd()>.5?'3,40,52':'60,190,190'},${rr(.08,.22)})`;x.beginPath();x.ellipse(rr(0,W),rr(0,330),rr(80,260),rr(14,46),0,0,7);x.fill();}});
 const block=(px,w,top,col,base,win)=>{x.fillStyle=col;const p=[[px,base]];let a=px;p.push([px,top+rr(0,18)]);while(a<px+w){const s=rr(10,34);a=Math.min(px+w,a+s);const y=top+(rnd()>.62?rr(6,44):rr(0,8));p.push([a-s*.02,p[p.length-1][1]]);p.push([a,y]);}p.push([px+w,base]);poly(x,p);if(win){for(let yy=top+34;yy<base-22;yy+=30)for(let xx=px+13;xx<px+w-18;xx+=26)if(rnd()>.18){x.rect(xx,yy,12,16);}}x.fill('evenodd');};
 // far town
 for(const[a,w,t]of[[10,150,250],[190,110,215],[330,140,275],[500,70,300],[590,90,262],[910,130,240]])block(a,w,t,'rgba(18,128,134,.55)',480,true);
 soft(x,16,()=>{x.fillStyle='rgba(120,240,230,.22)';x.fillRect(-20,390,W+40,70);});
 // the wheel
 const cx=842,cy=292,R0=186,col='rgba(4,66,76,.94)';x.strokeStyle=col;x.lineWidth=5;for(const r of[R0,R0-15]){x.beginPath();x.arc(cx,cy,r,0,7);x.stroke();}
 x.lineWidth=2;for(let i=0;i<20;i++){const a=i*Math.PI/10+.08;x.beginPath();x.moveTo(cx+Math.cos(a)*15,cy+Math.sin(a)*15);x.lineTo(cx+Math.cos(a+.06)*R0,cy+Math.sin(a+.06)*R0);x.moveTo(cx+Math.cos(a)*R0,cy+Math.sin(a)*R0);x.lineTo(cx+Math.cos(a+.157)*(R0-15),cy+Math.sin(a+.157)*(R0-15));x.stroke();}
 for(let i=0;i<20;i++){if(i===3||i===11)continue;const a=i*Math.PI/10+.08,px=cx+Math.cos(a)*(R0+3),py=cy+Math.sin(a)*(R0+3)+9;x.save();x.translate(px,py);x.rotate(rr(-.16,.16));x.fillStyle=col;x.beginPath();x.roundRect(-12,2,24,15,[2,2,8,8]);x.fill();x.beginPath();x.moveTo(-14,-9);x.quadraticCurveTo(0,-18,14,-9);x.closePath();x.fill();x.fillRect(-11,-9,2,12);x.fillRect(9,-9,2,12);x.restore();}
 x.lineWidth=11;x.beginPath();x.moveTo(cx,cy);x.lineTo(cx-92,560);x.moveTo(cx,cy);x.lineTo(cx+92,560);x.stroke();disc(x,cx,cy,20,col);
 soft(x,18,()=>{x.fillStyle='rgba(150,255,245,.24)';x.fillRect(480,410,W,60);});
 // nearer ruins
 for(const[a,w,t]of[[-20,130,300],[150,120,372],[290,90,400],[955,120,372]])block(a,w,t,'#065460',560,true);
 // poles and wires on the left
 const pole=(px,by,h,t)=>{x.save();x.translate(px,by);x.rotate(t);x.strokeStyle='#033842';x.lineWidth=11;x.beginPath();x.moveTo(0,0);x.lineTo(0,-h);x.stroke();x.lineWidth=7;x.beginPath();x.moveTo(-58,-h+34);x.lineTo(58,-h+34);x.stroke();for(const s of[-48,-18,18,48]){x.fillStyle='#033842';x.fillRect(s-4,-h+18,8,14);}x.restore();};
 pole(118,585,430,-.05);pole(440,560,250,.09);x.strokeStyle='#033842';x.lineWidth=2.4;for(const[a,b,d,e]of[[40,196,420,350],[88,192,452,346],[146,188,500,352]]){x.beginPath();x.moveTo(a,b);x.quadraticCurveTo((a+d)/2,(b+e)/2+95,d,e);x.stroke();}x.beginPath();x.moveTo(40,196);x.quadraticCurveTo(10,260,-10,270);x.stroke();
 soft(x,22,()=>{x.fillStyle='rgba(90,220,215,.26)';x.fillRect(-20,500,W+40,46);});
 // rubble in front
 const D='#021c24';x.fillStyle=D;const hill=[[-20,660],[-20,590],[60,572],[150,590],[260,574],[380,588],[470,566],[540,548],[590,512],[628,486],[668,476],[720,478],[752,490],[776,520],[830,548],[900,560],[970,546],[1050,560],[1050,660]];poly(x,hill);x.fill();
 for(let i=0;i<46;i++){const p=hill[2+(rnd()*15|0)];x.save();x.translate(p[0]+rr(-60,60),p[1]+rr(6,40));x.rotate(rr(-1,1));x.fillStyle=D;x.fillRect(-rr(8,34),-rr(8,26),rr(16,60),rr(10,30));x.restore();}
 x.strokeStyle=D;x.lineWidth=4;for(const[a,b,d,e]of[[560,530,536,470],[572,524,560,484],[800,540,826,478],[812,545,846,500],[905,560,930,500]]){x.beginPath();x.moveTo(a,b);x.quadraticCurveTo(d+6,e+20,d,e);x.stroke();}
 // the traveller: hood, coat, rucksack, a lamp in the hand
 const px=690,py=482,h=218;const q=(p)=>p.map(([a,b])=>[px+a*h,py+b*h]);x.fillStyle='#01141b';
 poly(x,q([[-.115,.01],[-.075,-.46],[.0,-.48],[-.02,-.30],[-.04,.01]]));x.fill();poly(x,q([[.05,.01],[.03,-.30],[.0,-.48],[.09,-.46],[.125,.01]]));x.fill();
 curve(x,q([[-.13,-.34],[-.115,-.55],[-.15,-.72],[-.10,-.815],[0,-.84],[.10,-.815],[.15,-.72],[.12,-.55],[.145,-.34],[.05,-.36],[-.03,-.33]]));x.fill();
 curve(x,q([[-.075,-.80],[-.08,-.90],[-.045,-.975],[.01,-.995],[.06,-.965],[.082,-.89],[.07,-.80]]));x.fill();
 x.beginPath();x.roundRect(px-.105*h,py-.80*h,.21*h,.29*h,.05*h);x.fill();x.beginPath();x.roundRect(px-.125*h,py-.845*h,.25*h,.075*h,.035*h);x.fill();
 x.strokeStyle='#01141b';x.lineWidth=.07*h;curve(x,q([[.135,-.75],[.185,-.60],[.19,-.45]]),false);x.stroke();curve(x,q([[-.135,-.75],[-.175,-.60],[-.15,-.44]]),false);x.stroke();
 x.strokeStyle='rgba(190,255,248,.85)';x.lineWidth=2;curve(x,q([[.083,-.89],[.06,-.966],[.01,-.996]]),false);x.stroke();curve(x,q([[.222,-.46],[.216,-.61],[.155,-.77]]),false);x.stroke();
 const lx=px+.20*h,ly=py-.36*h;x.fillStyle='#01141b';x.fillRect(lx-7,ly-10,14,5);x.fillRect(lx-7,ly+12,14,4);halo(x,lx,ly+3,95,'255,190,90',.95);x.fillStyle='#ffe2a0';x.fillRect(lx-5,ly-5,10,17);halo(x,px+40,py+8,120,'255,180,90',.28);
 for(let i=0;i<80;i++)disc(x,rr(0,W),rr(60,600),rr(.6,2.1),`rgba(190,255,245,${rr(.2,.8)})`);
 return finish(c,x,{bloom:.30,grain:.05,vig:.42});};
