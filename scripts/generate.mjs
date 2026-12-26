// Precomputes every jumper combination for every radio profile with ngspice.
// Needs hardware/ngspice.mjs (run: npm run fetch:ngspice).
import fs from 'fs'
import {Simulation} from '../hardware/ngspice.mjs'
const hex=s=>s.split(' ').map(x=>parseInt(x,16)),asc=s=>[...s].map(c=>c.charCodeAt(0))
const radios={
  kenwood:{baud:4800,inv:1,wire1:0,rec:[1,1,0,1],cmd:asc('FA;'),reply:asc('FA00007074000;')},
  yaesu6:{baud:4800,inv:0,wire1:0,rec:[0,0,0,1],cmd:hex('00 00 00 00 FA'),reply:hex('01 40 74 00 01')},
  yaesu8:{baud:38400,inv:0,wire1:0,rec:[0,0,0,1],cmd:hex('00 00 00 00 03'),reply:hex('01 40 74 00 01')},
  icom:{baud:19200,inv:0,wire1:1,rec:[0,0,1,0],cmd:hex('FE FE 58 E0 03 FD'),reply:hex('FE FE E0 58 03 00 40 07 14 00 FD')}}
const N=2000
const bits=b=>b.flatMap(c=>[0,...Array.from({length:8},(_,i)=>(c>>i)&1),1,1])
const pwl=(b,t0,bt,hi,lo)=>{const p=[[0,hi]];let v=hi;b.forEach((x,i)=>{const n=x?hi:lo;if(n!==v){const t=t0+i*bt;p.push([t,v],[t+5e-7,n]);v=n}});if(v!==hi){const t=t0+b.length*bt;p.push([t,v],[t+5e-7,hi])}
  return 'PWL('+p.map(([t,v])=>t.toFixed(8)+' '+v).join(' ')+')'}
// Independent UART receiver: finds start edges and samples bit centers
function decode(t,v,bt,markHigh,thr=2){const at=x=>{let lo=0,hi=t.length-1;while(hi-lo>1){const m=(lo+hi)>>1;t[m]<=x?lo=m:hi=m}return v[lo]},L=x=>((at(x)>thr)===markHigh)?1:0
  const out=[];let err=0,x=1e-4;const d=bt/20,end=t.at(-1);while(x<end-11*bt){if(L(x)===0&&L(x-d)===1&&L(x+bt/2)===0){let c=0;for(let i=0;i<8;i++)c|=L(x+bt*(1.5+i))<<i;if(!L(x+bt*9.5))err++;out.push([+(x+bt*9.5).toFixed(6),c]);x+=bt*9.6}else x+=d}return {out,err}}
const sim=new Simulation();await sim.start()
async function run(id,[j1,j2,j3,j4]){const r=radios[id],bt=1/r.baud
  const t1=1e-3,t2=t1+bt*11*(r.cmd.length+3),t3=t2+bt*11*(r.reply.length+3),end=t3+4e-3,[hi,lo]=r.inv?[0.2,5]:[5,0.2]
  let n=fs.readFileSync(new URL('../hardware/universal.cir',import.meta.url),'utf8').replace(/\.PRINT.*\n|\.SAVE.*\n|\.tran.*\n|\.END\s*$/gi,'')
  const jp=(a,b,on)=>`RJ${a}${b} ${a} ${b} ${on?0.01:'1G'}\n`
  n+=`
VUSB T_VP 0 DC 5
VTX S1 0 ${pwl(bits(r.cmd),t1,bt,5,0)}
RTX S1 T_TXD 100
VRTS S2 0 PWL(0 5 ${t3} 5 ${t3+1e-6} 0 ${t3+3e-3} 0 ${t3+3.001e-3} 5)
RRTS S2 T_RTS 100
RDTR T_VP T_DTR 100
CRXD T_RXD 0 100p
${jp('T_TN','T_TC',!j1)}${jp('T_TI','T_TC',j1)}${jp('T_RN','T_RC',!j2)}${jp('T_RI','T_RC',j2)}${jp('T_PU','T_DIN',j4)}${jp('T_DIN','T_DOUT',j3)}
V5X P5 0 DC 5
RPT P5 T_PTT 4.7k
RKY P5 T_KEY 10k
RIN T_DIN 0 ${r.wire1?'1Meg':'47k'}
CCB T_DIN 0 1n
CCD T_DOUT 0 1n
`+(r.wire1?`RBUS P5 T_DOUT 10k
VRC S4 0 ${pwl(bits(r.reply),t2,bt,0,5)}
SRB T_DOUT 0 S4 0 SWB
.model SWB SW(VT=2.5 VH=0.1 RON=50 ROFF=100Meg)
`:`VRC S4 0 ${pwl(bits(r.reply),t2,bt,hi,lo)}
RRC S4 T_DOUT 1k
`)+`.save v(t_txd) v(t_rxd) v(t_din) v(t_dout) v(t_ptt)
.tran ${bt/25} ${end} 0 ${bt/25}
.end
`
  sim.setNetList(n);const q=await sim.runSim(),s={};for(const d of q.data)s[d.name.toLowerCase().replace(/v\(t_(.*)\)/,'$1')]=Array.from(d.values)
  // A one-wire radio listens on the bus itself, which the board reaches through DOUT
  const t=s.time,ear=r.wire1?s.dout:s.din,rad=decode(t,ear,bt,!r.inv),pc=decode(t,s.rxd,bt,true)
  const heard=rad.out.filter(x=>x[0]<t2),eq=(a,b)=>a.map(x=>x[1]).join()===b.join()
  const sig={};for(const k of ['txd','rxd','din','dout','ptt']){let i=0;const b=Buffer.alloc(N);for(let j=0;j<N;j++){while(i<t.length-1&&t[i+1]<=j/N*end)i++;b[j]=Math.max(0,Math.min(255,Math.round((s[k][i]+2)*25)))}sig[k]=b.toString('base64')}
  return {end:+end.toFixed(6),t:[t1,t2,t3].map(x=>+x.toFixed(6)),cmdOk:eq(heard,r.cmd),replyOk:!pc.err&&(eq(pc.out,r.reply)||(!!r.wire1&&eq(pc.out,[...r.cmd,...r.reply]))),radio:heard,pc:pc.out,sig}}
for(const id in radios){const out={},row=[]
  for(let m=0;m<16;m++){const j=[m&1,m>>1&1,m>>2&1,m>>3&1],r=await run(id,j);out[j.join('')]=r;row.push(j.join('')+':'+(r.cmdOk?'C':'-')+(r.replyOk?'R':'-'))}
  const rec=out[radios[id].rec.join('')];if(!rec.cmdOk||!rec.replyOk)throw new Error('recommended setting fails for '+id)
  fs.writeFileSync(new URL(`../public/data/sim-${id}.json`,import.meta.url),JSON.stringify(out));console.log(id.padEnd(8),row.join(' '))}
