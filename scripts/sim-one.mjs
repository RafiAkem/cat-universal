// Runs one simulation: JSON request on stdin, JSON result on the last stdout line.
import {run} from './sim-core.mjs'
let s='';for await(const c of process.stdin)s+=c
const q=JSON.parse(s)
const r=await run({baud:q.baud,inv:q.inverted?1:0,wire1:q.oneWire?1:0,cmd:[0x55,0x00,0xA3,0x0F,0x03],reply:[0x01,0x40,0x74,0x00,0xC1]},q.jumpers)
process.stdout.write('\n'+JSON.stringify(r)+'\n',()=>process.exit(0))
