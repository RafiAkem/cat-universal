// Precomputes every jumper combination for every built-in radio profile.
// Needs hardware/ngspice.mjs (run: npm run fetch:ngspice).
import fs from 'fs'
import {run} from './sim-core.mjs'
const hex=s=>s.split(' ').map(x=>parseInt(x,16)),asc=s=>[...s].map(c=>c.charCodeAt(0))
const radios={
  kenwood:{baud:4800,inv:1,wire1:0,rec:[1,1,0,1],cmd:asc('FA;'),reply:asc('FA00007074000;')},
  yaesu6:{baud:4800,inv:0,wire1:0,rec:[0,0,0,1],cmd:hex('00 00 00 00 FA'),reply:hex('01 40 74 00 01')},
  yaesu8:{baud:38400,inv:0,wire1:0,rec:[0,0,0,1],cmd:hex('00 00 00 00 03'),reply:hex('01 40 74 00 01')},
  icom:{baud:19200,inv:0,wire1:1,rec:[0,0,1,0],cmd:hex('FE FE 58 E0 03 FD'),reply:hex('FE FE E0 58 03 00 40 07 14 00 FD')}}
for(const id in radios){const out={},row=[]
  for(let m=0;m<16;m++){const j=[m&1,m>>1&1,m>>2&1,m>>3&1],r=await run(radios[id],j);out[j.join('')]=r;row.push(j.join('')+':'+(r.cmdOk?'C':'-')+(r.replyOk?'R':'-'))}
  const rec=out[radios[id].rec.join('')];if(!rec.cmdOk||!rec.replyOk)throw new Error('recommended setting fails for '+id)
  fs.writeFileSync(new URL(`../public/data/sim-${id}.json`,import.meta.url),JSON.stringify(out));console.log(id.padEnd(8),row.join(' '))}
