// Extracts board geometry, the parts list and the PCB drawing from the tscircuit build.
import fs from 'fs'
import {convertCircuitJsonToPcbSvg} from 'circuit-to-svg'
const c=JSON.parse(fs.readFileSync('hardware/circuit.json')),of=t=>c.filter(e=>e.type===t),r=x=>+x.toFixed(2)
const sc=Object.fromEntries(of('source_component').map(e=>[e.source_component_id,e]))
const comp=Object.fromEntries(of('pcb_component').map(e=>[e.pcb_component_id,sc[e.source_component_id].name]))
const sp=Object.fromEntries(of('source_port').map(e=>[e.source_port_id,sc[e.source_component_id].name+'.'+e.name]))
const pp=Object.fromEntries(of('pcb_port').map(e=>[e.pcb_port_id,sp[e.source_port_id]]))
const parts=of('pcb_component').map(e=>({n:sc[e.source_component_id].name,x:r(e.center.x),y:r(e.center.y),r:e.rotation||0}))
const pads=of('pcb_plated_hole').map(e=>({p:pp[e.pcb_port_id],x:r(e.x),y:r(e.y)}))
const traces=of('pcb_trace').map(e=>e.route.map(p=>[p.route_type==='wire'?1:0,r(p.x),r(p.y),p.layer==='bottom'?0:1]))
fs.writeFileSync('public/data/board.json',JSON.stringify({parts,pads,traces,vias:of('pcb_via').map(e=>[r(e.x),r(e.y)])}))
fs.writeFileSync('public/files/cat-universal-pcb.svg',convertCircuitJsonToPcbSvg(c,{width:1200,height:864}))
const ohm=v=>(v>=1e3?v/1e3+'k':v)+' ohm',far=v=>v>=1e-6?Math.round(v*1e6)+' uF':Math.round(v*1e9)+' nF'
const H={J1:['Pin header 1x6','Ke modul USB serial'],J2:['Pin header 1x8','Ke kabel radio'],P1:['Pin header 1x8','Sinyal papan'],P2:['Pin header 1x8','Pin radio'],JP1:['Pin header 1x3','Logika kirim'],JP2:['Pin header 1x3','Logika terima'],JP3:['Pin header 1x2','Mode satu kabel'],JP4:['Pin header 1x2','Pull-up']}
const g={};for(const e of Object.values(sc)){const n=e.name,k=e.resistance?['Resistor '+ohm(e.resistance),'1/4 W, 5%']:e.capacitance?['Kapasitor '+far(e.capacitance),e.capacitance>=1e-6?'Elko, 16 V atau lebih, kaki 2,5 mm':'Keramik, kaki 5 mm']:n[0]==='Q'?['Transistor BC547B','TO-92, kaki C-B-E']:n==='D1'?['Dioda 1N4148','DO-35']:/^U[12]$/.test(n)?['Optocoupler 6N137','DIP-8, jalur data']:/^U/.test(n)?['Optocoupler CNY17-4','DIP-6, PTT dan KEY']:n==='PS1'?['Modul daya B0505S-1W','SIP-4, 5 V terisolasi']:H[n]&&[H[n][0],/1x[23]$/.test(H[n][0])?'Untuk jumper':'Jarak 2,54 mm']
  if(!k)throw new Error('no BOM entry for '+n);(g[k.join('|')]??=[]).push(n)}
const nat=(a,b)=>a.localeCompare(b,'en',{numeric:true})
const bom=Object.entries(g).map(([k,v])=>{const [part,note]=k.split('|');return {part,note,refs:v.sort(nat),qty:v.length}}).sort((a,b)=>nat(a.part,b.part))
bom.push({part:'Tutup jumper 2,54 mm',note:'Untuk JP1 sampai JP4',refs:[],qty:4},{part:'Kabel jumper female-female',note:'Dari P1 ke P2',refs:[],qty:5},{part:'Modul USB serial 5 V',note:'Harus punya pin RTS. DTR hanya untuk KEY.',refs:[],qty:1})
fs.writeFileSync('public/data/bom.json',JSON.stringify(bom))
fs.writeFileSync('public/files/cat-universal-komponen.csv','Komponen,Jumlah,Kode di papan,Keterangan\n'+bom.map(b=>[b.part,b.qty,b.refs.join(' '),b.note].map(x=>`"${x}"`).join(',')).join('\n')+'\n')
console.log('parts',parts.length,'bom parts',bom.reduce((a,b)=>a+b.refs.length,0))
