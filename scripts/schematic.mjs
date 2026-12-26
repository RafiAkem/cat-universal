// Draws the detailed board schematic and proves its wiring matches the PCB netlist.
import fs from 'fs'
let svg=[],pins=[],wires=[],vals={}
const line=(p,w=2,x='')=>svg.push(`<polyline points="${p.map(q=>q.join()).join(' ')}" fill="none" stroke="#111" stroke-width="${w}" ${x}/>`)
const text=(s,x,y,o={})=>svg.push(`<text x="${x}" y="${y}" font-size="${o.s??17}" text-anchor="${o.a??'start'}" ${o.b?'font-weight="700"':''} fill="${o.c??'#111'}">${s}</text>`)
const poly=(p)=>svg.push(`<polygon points="${p.map(q=>q.join()).join(' ')}" fill="#111"/>`)
const circ=(x,y,r,f='#fff')=>svg.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="#111" stroke-width="2"/>`)
const pin=(id,x,y)=>pins.push({id,x,y})
const wire=(...p)=>{wires.push(p);line(p)}
const gnd=(x,y)=>{pin('@GND',x,y);line([[x,y],[x,y+8]]);line([[x-13,y+8],[x+13,y+8]],4)}
const nc=(x,y)=>{line([[x-5,y-5],[x+5,y+5]]);line([[x-5,y+5],[x+5,y-5]])}
const rH=(n,v,x,y,l=1,r=2)=>{pin(`${n}.pin${l}`,x,y);pin(`${n}.pin${r}`,x+70,y);line([[x,y],[x+10,y]]);line([[x+60,y],[x+70,y]]);svg.push(`<rect x="${x+10}" y="${y-9}" width="50" height="18" fill="#fff" stroke="#111" stroke-width="2"/>`);text(n,x+35,y-16,{a:'middle',b:1});text(v,x+35,y+28,{a:'middle'});vals[n]=v}
const rV=(n,v,x,y,t,b)=>{pin(`${n}.pin${t}`,x,y);pin(`${n}.pin${b}`,x,y+70);line([[x,y],[x,y+10]]);line([[x,y+60],[x,y+70]]);svg.push(`<rect x="${x-9}" y="${y+10}" width="18" height="50" fill="#fff" stroke="#111" stroke-width="2"/>`);text(n,x+17,y+32,{b:1});text(v,x+17,y+51);vals[n]=v}
// d=1 points down (anode on top), d=-1 points up
const tri=(x,y,d,s=11)=>{poly([[x-s,y-d*s*.8],[x+s,y-d*s*.8],[x,y+d*s*.8]]);line([[x-s-1,y+d*s*.8],[x+s+1,y+d*s*.8]],3)}
const dV=(n,x,y,d)=>{const [t,b]=d>0?['pin1','pin2']:['pin2','pin1'];pin(`${n}.${t}`,x,y);pin(`${n}.${b}`,x,y+70);line([[x,y],[x,y+70]]);tri(x,y+35,d);text(n,x-18,y+30,{a:'end',b:1});text('1N4148',x-18,y+49,{a:'end'});vals[n]='1N4148'}
// Optocoupler: m=1 LED on the left, m=-1 LED on the right; d is LED direction
const opto=(n,x,y,m,d)=>{const X=v=>x+m*v,T=y-26,B=y+26,[t,b]=d>0?['A','K']:['K','A'],num={A:1,K:2,E:4,C:5}
  circ(x,y,44)
  pin(`${n}.${t}`,X(-60),T);pin(`${n}.${b}`,X(-60),B);pin(`${n}.C`,X(60),T);pin(`${n}.E`,X(60),B)
  line([[X(-60),T],[X(-20),T],[X(-20),B],[X(-60),B]]);tri(X(-20),y,d,10)
  line([[X(12),y-18],[X(12),y+18]],4);line([[X(12),y-7],[X(27),T],[X(60),T]]);line([[X(12),y+7],[X(27),B],[X(60),B]])
  poly([[X(27),B],[X(17),y+19],[X(23),y+11]])
  for(const o of[-7,5]){line([[X(-7),y+o],[X(6),y+o+6]],1.5);poly([[X(8),y+o+7],[X(0),y+o+8],[X(3),y+o+1]])}
  text(num[t],X(-55),T-6,{a:'middle',s:13});text(num[b],X(-55),B+16,{a:'middle',s:13});text(5,X(55),T-6,{a:'middle',s:13});text(4,X(55),B+16,{a:'middle',s:13})
  text(n,x,y-52,{a:'middle',b:1});text('CNY17-4',x,y+64,{a:'middle'});vals[n]='CNY17-4'}
const term=(id,num,name,x,y,used=1)=>{line([[x,y],[x+20,y]]);circ(x+26,y,6);text(num,x+10,y-6,{a:'middle',s:13});text(name,x+42,y+6,{b:1});if(used)pin(id,x,y);else nc(x,y)}
const box=(x,y,w,h,dash='')=>svg.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#111" stroke-width="2" ${dash&&`stroke-dasharray="${dash}"`}/>`)


const DASH='stroke-dasharray="7 6"'
const pw=(id,s,x,y)=>{pin(id,x,y);line([[x,y],[x,y-12]]);poly([[x-7,y-10],[x+7,y-10],[x,y-22]]);text(s,x,y-28,{a:'middle',s:13})}
const vp=(x,y)=>pw('@V5P','+5V USB',x,y),vr=(x,y)=>pw('@V5R','+5V ISO',x,y)
const rg=(x,y)=>{pin('@RCOM',x,y);line([[x,y],[x,y+8]]);svg.push(`<polygon points="${x-11},${y+8} ${x+11},${y+8} ${x},${y+21}" fill="#fff" stroke="#111" stroke-width="2"/>`)}
// Named net flag, d=1 points right, d=-1 points left
const tag=(n,x,y,d)=>{pin('@'+n,x,y);const w=n.length*10+16;svg.push(`<polygon points="${[[x,y],[x+d*9,y-12],[x+d*(9+w),y-12],[x+d*(9+w),y+12],[x+d*9,y+12]].map(p=>p.join()).join(' ')}" fill="#fff" stroke="#111" stroke-width="1.6"/>`);text(n==='RCOM'?'GND':n,x+d*(9+w/2),y+5,{a:'middle',s:15})}
// NPN: m=1 base on the left, m=-1 base on the right
const npn=(n,x,y,m)=>{circ(x,y,25);pin(n+'.B',x-m*40,y);pin(n+'.C',x+m*14,y-40);pin(n+'.E',x+m*14,y+40);line([[x-m*40,y],[x-m*8,y]]);line([[x-m*8,y-15],[x-m*8,y+15]],4);line([[x-m*8,y-6],[x+m*14,y-20],[x+m*14,y-40]]);line([[x-m*8,y+6],[x+m*14,y+20],[x+m*14,y+40]])
  poly([[x+m*13,y+19],[x+m*2,y+18],[x+m*8,y+10]]);text(n,m>0?x+32:x+18,m>0?y-2:y-62,{b:1});text('BC547B',m>0?x+32:x+18,m>0?y+16:y-46,{s:14})}
// 6N137: m=1 LED on the left
const fast=(n,x,y,m)=>{const X=v=>x+m*v;box(x-52,y-78,104,156);for(const [p,num,v,dy] of [['A',2,-80,-45],['K',3,-80,45],['VCC',8,80,-60],['VE',7,80,-30],['VO',6,80,15],['GND',5,80,60]]){pin(n+'.'+p,X(v),y+dy);line([[X(v),y+dy],[X(v<0?-52:52),y+dy]]);text(num,X(v<0?-66:66),y+dy-6,{a:'middle',s:13});if(v>0)text(p==='VE'?'EN':p,X(46),y+dy+5,{a:m>0?'end':'start',s:13})}
  line([[X(-52),y-45],[X(-28),y-45],[X(-28),y+45],[X(-52),y+45]]);tri(X(-28),y,1,10);for(const o of[-7,5]){line([[X(-15),y+o],[X(-3),y+o+5]],1.5);poly([[X(0),y+o+6],[X(-8),y+o+7],[X(-5),y+o]])}
  text(n,x,y-86,{a:'middle',b:1});text('6N137',x,y+96,{a:'middle'})}
const cV=(n,v,x,y,pol)=>{pin(n+'.pin1',x,y);pin(n+'.pin2',x,y+50);line([[x,y],[x,y+20]]);line([[x,y+30],[x,y+50]]);line([[x-14,y+20],[x+14,y+20]],3);line([[x-14,y+30],[x+14,y+30]],3);if(pol)text('+',x-20,y+17,{s:16});text(n,x+20,y+22,{b:1});text(v,x+20,y+41,{s:15});vals[n]=v}
const jp3=(n,x,y,m)=>{const X=v=>x+m*v;[['N',-6,-35],['COM',6,0],['I',-6,35]].forEach(([p,v,dy])=>{pin(n+'.'+p,X(v),y+dy);circ(x,y+dy,6)});text('N',x,y-48,{a:'middle',s:14});text('I',x,y+58,{a:'middle',s:14});box(x-13,y-43,26,86);m>0?text(n,x+18,y-24,{b:1}):text(n,x,y-66,{a:'middle',b:1})}

export function draw(){svg=[];pins=[];wires=[];vals={}
  text('Interface CAT Universal, terisolasi',40,44,{s:28,b:1});text('SISI KOMPUTER (USB serial 5 V)',40,78,{c:'#555'});text('SISI RADIO (TTL)',1660,78,{a:'end',c:'#555'})
  for(const [a,b] of[[318,360],[600,690],[1012,1022]])if(b>a)line([[640,a],[640,b]],1.5,DASH)
  text('batas isolasi',652,342,{s:14,c:'#555'})
  // PC to radio
  text('KOMPUTER KE RADIO',40,130,{b:1,s:15});tag('TXD',262,285,-1);wire([262,285],[270,285]);rH('R1','4.7k',270,285);wire([340,285],[360,285]);npn('Q1',400,285,1);gnd(414,325)
  vp(440,155);wire([440,155],[450,155]);rH('R2','390',450,155);wire([520,155],[560,155]);wire([414,245],[560,245]);fast('U1',640,200,1)
  wire([720,140],[750,140]);wire([720,170],[750,170],[750,140]);vr(750,140);wire([720,260],[740,260]);rg(740,260)
  rV('R3','2.2k',800,125,1,2);vr(800,125);wire([800,195],[800,215]);wire([720,215],[1104,215]);wire([850,215],[850,305],[870,305]);rH('R4','10k',870,305);wire([940,305],[960,305]);npn('Q2',1000,305,1);rg(1014,345)
  rV('R5','4.7k',1060,125,1,2);vr(1060,125);wire([1060,195],[1060,285]);wire([1014,265],[1060,265]);wire([1060,285],[1104,285]);jp3('JP1',1110,250,1)
  wire([1116,250],[1150,250]);rH('R6','10k',1150,250);wire([1220,250],[1240,250]);npn('Q3',1280,250,1);rg(1294,290);wire([1294,210],[1450,210]);tag('DIN',1450,210,1)
  rV('R7','4.7k',1380,75+30,1,2);vr(1380,105);pin('JP4.A',1380,175);pin('JP4.B',1380,197);wire([1380,197],[1380,210]);circ(1380,179,5);circ(1380,193,5);box(1370,170,20,32);text('JP4',1398,191,{b:1})
  // Radio to PC
  text('RADIO KE KOMPUTER',40,400,{b:1,s:15});tag('DOUT',1510,560,1);wire([1510,560],[1490,560]);rH('R8','47k',1420,560,2,1);wire([1420,560],[1270,560])
  rV('R9','100k',1392,560,1,2);rg(1392,630);dV('D1',1335,560,-1);rg(1335,630);npn('Q4',1230,560,-1);rg(1216,600)
  rV('R13','4.7k',1216,430,1,2);vr(1216,430);wire([1216,500],[1216,520]);wire([1216,520],[966,520]);wire([1175,520],[1175,610],[1160,610]);rH('R14','10k',1090,610,2,1);wire([1090,610],[1080,610]);npn('Q5',1040,610,-1);rg(1026,650)
  rV('R15','4.7k',1000,430,1,2);vr(1000,430);wire([1000,500],[1000,590]);wire([1026,570],[1000,570]);wire([1000,590],[966,590]);jp3('JP2',960,555,-1)
  wire([954,555],[930,555]);rH('R16','10k',860,555,2,1);wire([860,555],[855,555]);npn('Q6',815,555,-1);rg(801,595);wire([801,515],[720,515])
  fast('U2',640,470,-1);wire([720,425],[740,425]);rH('R17','390',740,425,2,1);wire([810,425],[830,425]);vr(830,425)
  wire([560,410],[530,410]);wire([560,440],[530,440],[530,410]);vp(530,410);wire([560,530],[540,530]);gnd(540,530);wire([560,485],[330,485]);tag('RXD',330,485,-1);rV('R10','2.2k',420,395,1,2);vp(420,395);wire([420,465],[420,485])
  // PTT and key outputs
  text('PTT DAN KUNCI MORSE',250,690,{b:1,s:15})
  ;[['U3','R11','RTS','PTT',770],['U4','R12','DTR','KEY',930]].forEach(([u,r,a,b,y])=>{vp(430,y-26);wire([430,y-26],[445,y-26]);rH(r,'1k',445,y-26);wire([515,y-26],[580,y-26]);opto(u,640,y,1,1);wire([580,y+26],[420,y+26]);tag(a,420,y+26,-1);wire([700,y-26],[800,y-26]);tag(b,800,y-26,1);wire([700,y+26],[745,y+26]);rg(745,y+26)})
  // USB serial header
  box(40,690,120,250);text('J1',40,680,{b:1});text('Modul USB serial',40,962,{s:15})
  ;[['VCC',1],['TXD',3],['RXD',4],['RTS',5],['DTR',6],['GND',2]].forEach(([s,n],i)=>{const y=720+i*38;text(s,54,y+5,{s:15,b:1});circ(146,y,5);line([[151,y],[190,y]]);text(n,174,y-5,{a:'middle',s:13});pin('J1.'+s,190,y);if(s==='VCC')vp(190,y);else if(s==='GND')gnd(190,y);else tag(s,190,y,1)})
  // Isolated supply
  text('DAYA TERISOLASI',40,1030,{b:1,s:15});box(588,1048,104,84);text('PS1',640,1042,{a:'middle',b:1});text('B0505S-1W',640,1152,{a:'middle'});for(const [p,n,x,y,s] of[['VIN',2,560,1068,'VIN'],['GNDI',1,560,1112,'GND'],['VO',4,720,1068,'+VO'],['GNDO',3,720,1112,'0V']]){const L=x<640;pin('PS1.'+p,x,y);line([[x,y],[L?588:692,y]]);text(n,L?574:706,y-6,{a:'middle',s:13});text(s,L?594:686,y+5,{a:L?'start':'end',s:13})}
  wire([560,1068],[330,1068]);vp(330,1068);cV('C3','10uF',365,1068,1);gnd(365,1118);cV('C1','100nF',455,1068);gnd(455,1118);wire([560,1112],[545,1112]);gnd(545,1112)
  wire([720,1068],[980,1068]);vr(980,1068);cV('C4','10uF',800,1068,1);rg(800,1118);cV('C2','100nF',890,1068);rg(890,1118);wire([720,1112],[740,1112]);rg(740,1112)
  // Patch field and radio connector
  text('PENGATURAN PIN RADIO',1080,752,{b:1,s:15});text('Sambungkan P1 ke P2 sesuai tipe radio.',1080,774,{s:15})
  box(1190,792,120,312);text('P1',1190,1126,{b:1});box(1430,792,50,312);text('P2',1430,1126,{b:1});box(1590,792,70,312);text('J2 ke radio',1575,1126,{b:1})
  ;['GND1','DIN','DOUT','PTT','KEY','LINK1','LINK2','GND2'].forEach((s,i)=>{const y=812+i*38,l={GND1:'GND',GND2:'GND',DIN:'DATA IN',DOUT:'DATA OUT',LINK1:'LINK',LINK2:'LINK'}[s]??s;text(i+1,1202,y+5,{s:13});text(l,1292,y+5,{a:'end',s:14,b:1});circ(1310,y,6);pin('P1.'+s,1190,y)
    if(s[0]==='G'){wire([1190,y],[1170,y]);tag('RCOM',1170,y,-1)}else if(s[0]!=='L'){wire([1190,y],[1170,y]);tag(s,1170,y,-1)}
    line([[1318,y],[1422,y]],1.3,'stroke-dasharray="3 6"');circ(1430,y,6);text(i+1,1455,y+5,{a:'middle',s:14});pin('P2.R'+(i+1),1480,y);wire([1480,y],[1590,y]);pin('J2.R'+(i+1),1590,y);text(i+1,1625,y+5,{a:'middle',s:15,b:1})})
  wire([1190,1002],[1160,1002],[1160,1040],[1190,1040])
  text('JP3',936,790,{b:1});text('satu kabel (Icom)',936,866,{s:14});tag('DIN',945,820,-1);wire([945,820],[956,820]);pin('JP3.A',956,820);pin('JP3.B',984,820);circ(962,820,6);circ(978,820,6);wire([984,820],[994,820]);tag('DOUT',994,820,1)
  // Notes and title block
  ;['Segitiga = ground radio. Garis tebal = ground komputer. Keduanya tidak tersambung.','JP1 dan JP2: N = normal, I = terbalik. Resistor 1/4 W, 5%.','6N137: kaki 1 dan 4 kosong. CNY17-4: kaki 3 dan 6 kosong.'].forEach((s,i)=>text(s,40,1192+i*24,{s:16}))
  box(1190,1160,470,90);text('CAT Universal V1',1206,1190,{b:1,s:20});text('Lolos simulasi, belum dirakit',1206,1216,{s:16});text('Kenwood ACC1, Yaesu 6/8 pin, Icom CI-V',1206,1238,{s:15})
}
const on=(p,a,b)=>Math.min(a[0],b[0])<=p[0]&&p[0]<=Math.max(a[0],b[0])&&Math.min(a[1],b[1])<=p[1]&&p[1]<=Math.max(a[1],b[1])&&(a[0]===b[0]||a[1]===b[1])
const num=s=>parseFloat(s)*({k:1e3,n:1e-9,u:1e-6}[s.replace(/[\d.]/g,'')[0]]??1)
// Wires join only at endpoints and pins; pins sharing an @name are one net
export function check(ws=wires){const key=[...ws.keys(),...pins.map((_,i)=>ws.length+i)],f=i=>key[i]===i?i:(key[i]=f(key[i])),u=(a,b)=>{key[f(a)]=f(b)}
  const seg=p=>ws.flatMap((w,i)=>w.slice(1).some((q,k)=>on(p,w[k],q))?[i]:[])
  ws.forEach((w,i)=>[w[0],w.at(-1)].forEach(p=>seg(p).forEach(j=>u(i,j))));pins.forEach((p,i)=>{seg([p.x,p.y]).forEach(j=>u(ws.length+i,j));pins.forEach((q,k)=>{if((q.x===p.x&&q.y===p.y)||(p.id[0]==='@'&&p.id===q.id))u(ws.length+i,ws.length+k)})})
  const g={};pins.forEach((p,i)=>{if(p.id[0]!=='@')(g[f(ws.length+i)]??=[]).push(p.id)})
  const got=Object.values(g).map(a=>a.sort().join(' '))
  const c=JSON.parse(fs.readFileSync('hardware/circuit.json')),sc={},e={}
  for(const x of c)if(x.type==='source_component')sc[x.source_component_id]=x
  for(const x of c)if(x.type==='source_port'&&x.subcircuit_connectivity_map_key)(e[x.subcircuit_connectivity_map_key]??=[]).push(sc[x.source_component_id].name+'.'+x.name)
  const want=Object.values(e).map(a=>a.sort().join(' '))
  const bad=Object.values(sc).filter(x=>{const v=x.resistance??x.capacitance;return v&&Math.abs(num(vals[x.name]??'0')/v-1)>1e-6}).map(x=>x.name)
  return {nets:want.length,pins:want.join(' ').split(' ').length,missing:want.filter(x=>!got.includes(x)),extra:got.filter(x=>!want.includes(x)),wrongValues:bad}}
draw();const seen=new Set()
for(const p of [...wires.flatMap(w=>[w[0],w.at(-1)]),...pins.map(p=>[p.x,p.y])]){const k=p.join();if(seen.has(k))continue;seen.add(k)
  let n=pins.filter(q=>q.x===p[0]&&q.y===p[1]).length;for(const w of wires)w.slice(1).forEach((q,i)=>{if(on(p,w[i],q))n+=(k===w[i].join()||k===q.join())?1:2})
  if(n>=3)circ(p[0],p[1],4,'#111')}
fs.writeFileSync('public/files/cat-universal-skema.svg',`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1700 1270" width="1700" height="1270" font-family="Arial,Helvetica,sans-serif"><rect width="1700" height="1270" fill="#fff"/>${svg.join('')}</svg>`)
const r=check();console.log(JSON.stringify(r,null,1));const undetected=wires.filter((_,i)=>!check(wires.filter((_,j)=>j!==i)).missing.length).length;console.log('wires',wires.length,'removals not detected',undetected)
if(r.missing.length||r.extra.length||r.wrongValues.length||undetected)process.exitCode=1
