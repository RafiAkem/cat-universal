// Builds the schematic, PCB and fabrication files from checked circuit data.
// Usage: node engine/build.mjs <output dir> [layout JSON], circuit JSON on stdin, result JSON on the last stdout line.
// With a layout, the parts stay exactly where it puts them and only the copper is made.
import fs from 'fs'
import path from 'path'
import React from 'react'
import { RootCircuit } from 'tscircuit'
import { convertCircuitJsonToGerberFiles } from 'circuit-json-to-gerber'
import { CircuitJsonToKicadPcbConverter, CircuitJsonToKicadProConverter, CircuitJsonToKicadSchConverter } from 'circuit-json-to-kicad'
import JSZip from 'jszip'
import { caseOf, describe, groups, isolated, isOpto, pinsOf } from '../lib/circuit.ts'
import { DB9, geometry, isElko, place, SMD, STRIP, turn, USBB } from './place.mjs'
import { drawSchematic } from './draw.mjs'
import { boardSvg } from './board-svg.mjs'
import { checkCopper } from './copper.mjs'
import { checkSchematic } from './schematic.mjs'

const dir = process.argv[2], fixed = process.argv[3] ? JSON.parse(process.argv[3]) : null
let input = ''
for await (const x of process.stdin) input += x
const c = JSON.parse(input), h = React.createElement, { net, group } = groups(c), iso = isolated(c)
const out = (o) => process.stdout.write('\n' + JSON.stringify(o) + '\n', () => process.exit(0))

// Two-pin parts and connectors get plain holes here. Their printed outlines are added by marks().
const hole = (n, [x, y], od, id) => h('platedhole', { shape: n === 1 && od > 1.6 ? 'circular_hole_with_rect_pad' : 'circle', ...(n === 1 && od > 1.6 ? { holeDiameter: id, rectPadWidth: od, rectPadHeight: od } : { holeDiameter: id, outerDiameter: od }), portHints: ['pin' + n], pcbX: x, pcbY: y })
function footprint(p) {
  const k = caseOf(p)
  if (k === 'to92') return 'to92_inline_p2.54mm_id0.8mm_od1.5mm'
  if (k === 'dip8' || k === 'dip6') return k
  if (SMD[k]) { const [width, height] = SMD[k]; return h('footprint', null, ...geometry(p).pads.map(([pcbX, pcbY], i) => h('smtpad', { shape: 'rect', width, height, pcbX, pcbY, layer: 'top', portHints: ['pin' + (i + 1)] }))) }
  const [od, id] = k === 'power' ? [2.1, 1.1] : k === 'button' ? [1.9, 1.1] : k === 'trimmer' ? [1.6, 0.9] : p.style === 'usb' ? [1.7, 0.92] : p.type === 'connector' ? [1.7, 1] : p.type === 'led' ? [1.61, 0.9] : [isElko(p) ? 1.61 : 1.6, 0.8]
  return h('footprint', null, ...geometry(p).pads.map((q, i) => hole(i + 1, q, od, id)), ...(p.style === 'db9' ? DB9.holes.map(([pcbX, pcbY]) => h('hole', { diameter: 3.2, pcbX, pcbY })) : []), ...(p.style === 'usb' ? USBB.shell.map(([pcbX, pcbY]) => h('platedhole', { shape: 'circle', holeDiameter: 2.33, outerDiameter: 3.5, pcbX, pcbY })) : []))
}
const maker = (p) => (p.type === 'zener' ? `BZX55C${String(p.value).replace('.', 'V')}` : p.type === 'trimmer' ? '3296W' : p.type === 'button' ? 'Push button 6x6' : describe(p).name.replace(/^(IC|Optocoupler|Dioda|Transistor|MOSFET|Regulator) /, ''))
function element({ p, x, y, r }) {
  const b = { name: p.ref, footprint: footprint(p), pcbX: x, pcbY: y, pcbRotation: r }, labels = Object.fromEntries(pinsOf(p).map((n, i) => ['pin' + (i + 1), p.type === 'connector' ? 'P' + n : n]))
  switch (p.type) {
    case 'resistor': return h('resistor', { ...b, resistance: p.value })
    case 'capacitor': return h('capacitor', { ...b, capacitance: p.value, polarized: isElko(p) })
    case 'led': return h('led', { ...b, color: p.color ?? 'red' })
    case 'diode': case 'zener': case 'schottky': case 'rectifier': return h('diode', { ...b, manufacturerPartNumber: maker(p) })
    case 'npn': case 'pnp': return h('transistor', { ...b, type: p.type, manufacturerPartNumber: maker(p), pinLabels: { pin1: 'collector', pin2: 'base', pin3: 'emitter' } })
    default: return h('chip', { ...b, manufacturerPartNumber: maker(p), pinLabels: labels, noConnect: pinsOf(p).filter((n) => !net[`${p.ref}.${n}`]) })
  }
}
// Wide enough for local PCB shops, not only for precise fabs. A chip with close pins needs finer copper.
const fine = c.parts.some((p) => SMD[caseOf(p)])
const rules = { minTraceWidth: fine ? '0.3mm' : '0.4mm', minTraceToPadEdgeClearance: fine ? '0.2mm' : '0.25mm', minViaEdgeToPadEdgeClearance: '0.25mm', minPadEdgeToPadEdgeClearance: '0.25mm', minBoardEdgeClearance: '0.5mm', minViaHoleDiameter: '0.4mm', minViaPadDiameter: '0.9mm' }
const plain = (s) => s.normalize('NFKD').replace(/[^\x20-\x7e]/g, '')
// Everything printed on the board: outlines, names, values, polarity, pin names and the title
function marks({ p, x, y, r }) {
  const at = (q) => { const [a, b] = turn(q, r); return { x: x + a, y: y + b } }, upright = r % 180 !== 0
  const path = (pts) => h('silkscreenpath', { route: pts.map(at), strokeWidth: 0.18 }), rect = (a, b, cx = 0, cy = 0) => path([[cx - a, cy - b], [cx + a, cy - b], [cx + a, cy + b], [cx - a, cy + b], [cx - a, cy - b]])
  const ring = (rad, flat) => { const n = 40, o = []; for (let i = 0; i <= n; i++) { const t = (i / n) * 2 * Math.PI; o.push([Math.min(flat ?? 99, rad * Math.cos(t)), rad * Math.sin(t)]) } return path(o) }
  // Text beside a part: v is the distance from its axis, upwards or to the left when the part stands upright
  const text = (s, u, v, size = 1.1) => { const t = r === 180 || r === 270 ? -1 : 1, q = at([u, v * t]); return h('silkscreentext', { text: plain(s), pcbX: q.x, pcbY: q.y, fontSize: size, anchorAlignment: 'center', pcbRotation: upright ? 90 : 0 }) }
  const value = plain(describe(p).name.replace(/^(Resistor|Kapasitor|Dioda zener|Dioda|Transistor|IC|Optocoupler|Trimpot) /, '').replace(/ ohm$/, '')).replace(',', '.')
  switch (caseOf(p)) {
    case 'resistor': return [rect(3.15, 1.25), path([[-3.15, 0], [-4, 0]]), path([[3.15, 0], [4, 0]]), text(p.ref, 0, 2.1), text(value, 0, 0, 1)]
    case 'power': return [rect(2.6, 1.35), path([[1.7, -1.35], [1.7, 1.35]]), path([[1.9, -1.35], [1.9, 1.35]]), path([[-2.6, 0], [-3.8, 0]]), path([[2.6, 0], [3.8, 0]]), text(p.ref, 0, 2.3), text(value, 0, -2.2, 0.85)]
    case 'glass': return [rect(2, 1), path([[1.3, -1], [1.3, 1]]), path([[1.45, -1], [1.45, 1]]), path([[-2, 0], [-2.7, 0]]), path([[2, 0], [2.7, 0]]), text(p.ref, 0, 1.9), text(value, 0, -1.8, 0.85)]
    case 'led': return [ring(2.9, 2.5), text('+', -3.7, 0, 1.3), text(p.ref, 0, 3.8), text(plain(describe(p).name.split(' ')[1]), 0, -3.7, 0.85)]
    case 'can': return [ring(3.15), text('+', -3.7, 0, 1.3), text(p.ref, 0, 4), text(value, 0, -4, 0.9)]
    case 'disc': return [rect(1.5, 1.25), path([[1.5, 0], [1.6, 0]]), text(p.ref, 0, 2.1), text(value, 0, -2, 0.85)]
    case 'to92': { const q = at([0, -2]); return [h('silkscreentext', { text: maker(p), pcbX: q.x, pcbY: q.y, fontSize: 0.85, anchorAlignment: 'center', pcbRotation: upright ? 90 : 0 })] }
    case 'dip8': return [text(maker(p), 0, 0, 1.1)]
    case 'ssop28': return [rect(2.3, 5.15), path([[-2.3, 4.2], [-1.4, 5.15]]), text(p.ref, 0, 6.3), text(maker(p), 0, 0, 0.85)]
    case 'dip6': return [text('CNY17-4', 0, 0, 0.95)]
    case 'trimmer': return [rect(4.8, 2.45), text(p.ref, 0, 3.4), text(value, 0, -3.4, 0.9)]
    case 'button': return [path([[-1.9, 3.1], [1.9, 3.1]]), path([[-1.9, -3.1], [1.9, -3.1]]), path([[-3.1, -1], [-3.1, 1]]), path([[3.1, -1], [3.1, 1]]), ring(1.75), text(p.ref, 0, 4.1)]
  }
  if (p.style === 'usb') return [path([[-6.1, -USBB.edge + 0.3], [-6.1, -0.2]]), path([[6.1, -USBB.edge + 0.3], [6.1, -0.2]]), path([[-6.1, 4.3], [-6.1, 8], [6.1, 8], [6.1, 4.3]]), h('silkscreentext', { text: p.ref + ' USB', ...(() => { const q = at([0, -2]); return { pcbX: q.x, pcbY: q.y } })(), fontSize: 1.3, anchorAlignment: 'center', pcbRotation: 90 })]
  if (p.style === 'db9') return [path([[-15.4, -DB9.edge + 0.3], [-15.4, 5.9], [15.4, 5.9], [15.4, -DB9.edge + 0.3]]), h('silkscreentext', { text: p.ref + ' DB9', ...(() => { const q = at([0, -2.4]); return { pcbX: q.x, pcbY: q.y } })(), fontSize: 1.3, anchorAlignment: 'center', pcbRotation: 90 }), ...[0, 4].map((i) => text(String(i + 1), DB9.pads[i][0] + (i ? -1.7 : 1.7), DB9.pads[i][1] * (r === 270 ? -1 : 1), 0.9))]
  const pads = geometry(p).pads, half = (pads.length * 2.54) / 2
  return [rect(half, 1.27), h('silkscreentext', { text: p.ref, pcbX: x, pcbY: y + half + 1, fontSize: 1.2, anchorAlignment: 'center' }), ...pads.map((q, i) => { const o = at(q); return h('silkscreentext', { text: plain(p.pins[i]), pcbX: o.x - 1.6, pcbY: o.y, fontSize: Math.min(0.95, 4.8 / p.pins[i].length), anchorAlignment: 'center_right' }) })]
}
// A ground area on the back for each supply minus. With isolation each one stays on its own half.
function pours(L) {
  const e = 0.6, X = L.w / 2 - e, Y = L.h / 2 - e, area = (a, b) => [{ x: a, y: -Y }, { x: b, y: -Y }, { x: b, y: Y }, { x: a, y: Y }], minus = [...new Set(c.supplies.map((s) => s.minus))]
  if (!iso) return minus.length === 1 ? [h('copperpour', { layer: 'bottom', connectsTo: 'net.' + minus[0], clearance: '0.4mm', useThermalReliefs: true, outline: area(-X, X) })] : []
  const home = group(net[c.parts.find(isOpto).ref + '.A'])
  return minus.map((m) => h('copperpour', { layer: 'bottom', connectsTo: 'net.' + m, clearance: '0.4mm', useThermalReliefs: true, outline: group(m) === home ? area(-X, L.barrier - 2.8) : area(L.barrier + 2.8, X) }))
}
async function render(L, wide) {
  const port = (q) => { const [r, x] = q.split('.'), p = c.parts.find((z) => z.ref === r); return `.${r} > .pin${pinsOf(p).indexOf(x) + 1}` }
  const power = new Set(c.supplies.flatMap((s) => [s.plus, s.minus])), wires = []
  for (const n of c.nets) {
    for (const q of n.pins) wires.push({ from: port(q), to: 'net.' + n.name, ...(wide && power.has(n.name) && !SMD[caseOf(c.parts.find((z) => z.ref === q.split('.')[0]))] && { thickness: '0.8mm' }) })
  }
  let size = 1.5; const title = plain(c.title); while (title.length * size * 0.95 > L.w - 16) size -= 0.05
  const print = (text, pcbY, fontSize) => h('silkscreentext', { text, pcbX: 0, pcbY, fontSize, anchorAlignment: 'center' })
  const T = new RootCircuit({ platform: { partsEngineDisabled: true } })
  T.add(h('board', { width: `${L.w}mm`, height: `${L.h}mm`, ...rules }, ...L.items.map(element), ...L.items.flatMap(marks), print(title, L.h / 2 - 3, size), print(c.supplies.filter((s) => !s.external).map((s) => `${s.plus} ${s.volts}V`).join('  ') || 'V1', -L.h / 2 + 3, 1.1),
    ...(iso ? Array.from({ length: Math.floor((L.h - 2 * STRIP) / 2.4) }, (_, i) => { const y = -L.h / 2 + STRIP + 0.6 + i * 2.4; return h('silkscreenpath', { route: [{ x: L.barrier, y }, { x: L.barrier, y: y + 1.2 }], strokeWidth: 0.2 }) }).filter((q) => !L.items.some((i) => isOpto(i.p) && Math.abs(i.y - q.props.route[0].y) < 6)) : []),
    ...L.holes.map(([pcbX, pcbY]) => h('hole', { diameter: '3.2mm', pcbX, pcbY })), ...wires.map((w) => h('trace', w)), ...pours(L)))
  await T.renderUntilSettled()
  return T.getCircuitJson()
}

const mixed = iso && c.parts.find((p) => p.type === 'connector' && new Set(pinsOf(p).map((x) => net[`${p.ref}.${x}`]).filter(Boolean).map(group)).size > 1)
if (mixed) out({ error: `${mixed.ref} mixes both sides of the isolation. Use one connector per side.` })
else {
  let L, json, copper, problems = []
  for (let a = 0; a < (fixed ? 2 : 5); a++) {
    L = fixed ? { ...fixed, items: fixed.parts.map((s) => ({ ...s, p: c.parts.find((p) => p.ref === s.ref) })) } : place(c, 11 + a * 7, 1 + a * 0.8); json = await render(L, a < (fixed ? 1 : 3)); copper = checkCopper(c, json)
    const errors = json.filter((e) => /error/.test(e.type) && !/schematic/.test(e.type)).map((e) => String(e.message ?? e.type))
    problems = [...copper.broken.map((n) => `net ${n} is not fully routed or touches another net`), ...errors.slice(0, 3), ...(copper.gap < 0.2 ? [`copper gap ${copper.gap} mm`] : []), ...(iso && copper.barrier < 3 ? [`isolation gap ${copper.barrier} mm`] : [])]
    if (!problems.length) break
    if (process.env.DEBUG_DIR) fs.writeFileSync(path.join(process.env.DEBUG_DIR, 'debug.json'), JSON.stringify(json))
    console.error('layout try', a + 1, problems.join(' | ').slice(0, 500))
  }
  if (!problems.length) console.error('STAGE draw')
  const sheet = problems.length ? null : drawSchematic(c)
  if (sheet && (sheet.wrong.length || !sheet.svg)) out({ error: 'The schematic could not be drawn correctly: ' + sheet.wrong.join(', ') })
  else if (problems.length) out({ error: 'The PCB could not be routed cleanly: ' + problems.join('; ').slice(0, 500), nets: copper.broken.filter((n) => c.nets.some((x) => x.name === n)) })
  else {
    const write = (n, b) => fs.writeFileSync(path.join(dir, n), b), of = (t) => json.filter((e) => e.type === t), r2 = (x) => +x.toFixed(2)
    write('skema.svg', sheet.svg)
    write('pcb.svg', boardSvg(json, L, c))
    write('circuit.json', JSON.stringify(json))
    const zip = async (name, files) => { const z = new JSZip(); for (const [n, x] of files) z.file(n, x); write(name, await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })) }
    await zip('gerber.zip', Object.entries(convertCircuitJsonToGerberFiles(json)))
    // The KiCad schematic uses the PCB tool's own drawing, so it is only included when its wiring matches
    await zip('kicad.zip', [[CircuitJsonToKicadPcbConverter, 'kicad_pcb'], ...(checkSchematic(c, json).length ? [] : [[CircuitJsonToKicadSchConverter, 'kicad_sch']]), [CircuitJsonToKicadProConverter, 'kicad_pro']].map(([K, ext]) => {
      const v = new K(json, { projectName: 'rangkaian', schematicFilename: 'rangkaian.kicad_sch', pcbFilename: 'rangkaian.kicad_pcb' }); v.runUntilFinished(); return ['rangkaian.' + ext, v.getOutputString()]
    }))
    const bom = {}
    for (const p of c.parts) { const d = describe(p), k = d.name + '|' + d.note; (bom[k] ??= { ...d, refs: [], purpose: [], part: p }).refs.push(p.ref); bom[k].purpose.push(`${p.ref}: ${p.purpose}`) }
    const list = Object.values(bom), cell = (x) => `"${String(x).replace(/"/g, '""').replace(/^[=+@-]/, "'$&")}"`
    write('komponen.csv', 'Komponen,Jumlah,Kode di papan,Keterangan\n' + list.map((x) => [x.name, x.refs.length, x.refs.join(' '), x.note].map(cell).join(',')).join('\n') + '\n')
    out({
      board: {
        w: L.w, h: L.h, holes: L.holes.map((q) => q.map(r2)), barrier: iso ? r2(L.barrier) : null, parts: L.items.map((i) => ({ p: i.p, x: r2(i.x), y: r2(i.y), r: i.r })),
        pads: of('pcb_plated_hole').map((e) => [r2(e.x), r2(e.y)]), smd: of('pcb_smtpad').map((e) => [r2(e.x), r2(e.y), ...((e.ccw_rotation ?? 0) % 180 ? [e.height, e.width] : [e.width, e.height])]), vias: copper.vias.map((v) => [r2(v[0]), r2(v[1]), v[2]]),
        traces: copper.wires.map((x) => [r2(x.a[0]), r2(x.a[1]), r2(x.b[0]), r2(x.b[1]), x.layer === 'top' ? 1 : 0, r2(x.width), x.net]),
      },
      gap: copper.gap, isolation: copper.barrier, bom: list, clutter: sheet.messy,
    })
  }
}
