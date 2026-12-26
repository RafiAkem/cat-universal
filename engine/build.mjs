// Builds the schematic, PCB and fabrication files from checked circuit data.
// Usage: node engine/build.mjs <output dir>, circuit JSON on stdin, result JSON on the last stdout line.
import fs from 'fs'
import path from 'path'
import React from 'react'
import { RootCircuit } from 'tscircuit'
import { convertCircuitJsonToPcbSvg, convertCircuitJsonToSchematicSvg } from 'circuit-to-svg'
import { convertCircuitJsonToGerberFiles } from 'circuit-json-to-gerber'
import { CircuitJsonToKicadPcbConverter, CircuitJsonToKicadProConverter, CircuitJsonToKicadSchConverter } from 'circuit-json-to-kicad'
import JSZip from 'jszip'
import { describe, groups, isolated, pinsOf } from '../lib/circuit.ts'
import { geometry, isElko, place, turn } from './place.mjs'
import { checkCopper } from './copper.mjs'
import { checkSchematic } from './schematic.mjs'

const dir = process.argv[2]
let input = ''
for await (const x of process.stdin) input += x
const c = JSON.parse(input), h = React.createElement, { net, group } = groups(c), iso = isolated(c)
const out = (o) => process.stdout.write('\n' + JSON.stringify(o) + '\n', () => process.exit(0))

const footprint = (p) => ({
  resistor: 'axial_p10.16mm_id0.8mm_od1.6mm', diode: 'axial_p7.62mm_id0.8mm_od1.6mm', led: 'axial_p2.54mm_id0.9mm_od1.7mm', npn: 'to92_inline_p2.54mm_id0.8mm_od1.5mm',
  ne555: 'dip8', optocoupler: 'dip6', connector: `pinrow${p.pins?.length}`, capacitor: isElko(p) ? 'axial_p2.5mm_id0.8mm_od1.6mm' : 'axial_p5mm_id0.8mm_od1.6mm',
})[p.type]
// tscircuit only takes plain, unique pin names
const safeLabels = (pins) => pins.map((l, i) => { const s = l.replace(/\+/g, '').replace(/-/g, 'N').replace(/[^A-Za-z0-9_]/g, '_') || 'P'; return pins.findIndex((q) => q === l) === i ? s : s + (i + 1) })
const optoPorts = [[1, 'A', 'left', -1.1, 0.4], [2, 'K', 'left', -1.1, -0.4], [3, 'NC', 'left', -1.1, -0.7], [4, 'E', 'right', 1.1, -0.4], [5, 'C', 'right', 1.1, 0.4], [6, 'B', 'right', 1.1, 0.7]]
const optoSymbol = () => {
  const lines = [
    [-0.85, 0.4, -0.45, 0.4], [-0.45, 0.4, -0.45, 0.14], [-0.62, 0.14, -0.28, 0.14], [-0.62, 0.14, -0.45, -0.14], [-0.28, 0.14, -0.45, -0.14], [-0.62, -0.14, -0.28, -0.14], [-0.45, -0.14, -0.45, -0.4], [-0.45, -0.4, -0.85, -0.4],
    [0.3, 0.25, 0.3, -0.25, 0.05], [0.3, 0.1, 0.55, 0.4], [0.55, 0.4, 0.85, 0.4], [0.3, -0.1, 0.55, -0.4], [0.55, -0.4, 0.85, -0.4], [0.55, -0.4, 0.42, -0.36], [0.55, -0.4, 0.52, -0.27],
    [-0.16, 0.1, 0.12, 0.1], [0.12, 0.1, 0.03, 0.16], [0.12, 0.1, 0.03, 0.04], [-0.16, -0.08, 0.12, -0.08], [0.12, -0.08, 0.03, -0.02], [0.12, -0.08, 0.03, -0.14],
  ]
  return h('symbol', null, h('schematicrect', { schX: 0, schY: 0, width: 1.7, height: 1.7, isFilled: false, strokeWidth: 0.03 }),
    ...lines.map(([x1, y1, x2, y2, w]) => h('schematicline', { x1, y1, x2, y2, strokeWidth: w ?? 0.03 })),
    h('schematictext', { text: '{NAME}', schX: -0.85, schY: 1, fontSize: 0.18, anchor: 'left' }), h('schematictext', { text: 'CNY17-4', schX: -0.85, schY: -1, fontSize: 0.16, anchor: 'left' }),
    ...optoPorts.map(([pinNumber, name, direction, schX, schY]) => h('port', { name, pinNumber, direction, schX, schY, schStemLength: 0.25 })))
}
function element({ p, x, y, r }) {
  const b = { name: p.ref, footprint: footprint(p), pcbX: x, pcbY: y, pcbRotation: r }, labels = Object.fromEntries(pinsOf(p).map((n, i) => ['pin' + (i + 1), n]))
  switch (p.type) {
    case 'resistor': return h('resistor', { ...b, resistance: p.value })
    case 'capacitor': return h('capacitor', { ...b, capacitance: p.value, polarized: isElko(p) })
    case 'led': return h('led', { ...b, color: p.color ?? 'red' })
    case 'diode': return h('diode', { ...b, manufacturerPartNumber: '1N4148' })
    case 'npn': return h('transistor', { ...b, type: 'npn', manufacturerPartNumber: 'BC547B', pinLabels: { pin1: 'collector', pin2: 'base', pin3: 'emitter' } })
    case 'connector': return h('pinheader', { ...b, pinCount: p.pins.length, pinLabels: safeLabels(p.pins) })
    case 'optocoupler': return h('chip', { ...b, manufacturerPartNumber: 'CNY17-4', pinLabels: labels, noConnect: ['NC', 'B'], symbol: optoSymbol() })
    default: return h('chip', { ...b, manufacturerPartNumber: 'NE555', pinLabels: labels, noConnect: pinsOf(p).filter((n) => !net[`${p.ref}.${n}`]),
      schPinArrangement: { leftSide: { direction: 'top-to-bottom', pins: ['DISCH', 'THRES', 'TRIG', 'CTRL'] }, rightSide: { direction: 'top-to-bottom', pins: ['VCC', 'RESET', 'OUT', 'GND'] } } })
  }
}
// Wide enough for local PCB shops, not only for precise fabs
const rules = { minTraceWidth: '0.4mm', minTraceToPadEdgeClearance: '0.25mm', minViaEdgeToPadEdgeClearance: '0.25mm', minPadEdgeToPadEdgeClearance: '0.25mm', minBoardEdgeClearance: '0.5mm', minViaHoleDiameter: '0.4mm', minViaPadDiameter: '0.9mm' }
// Printed marks that prevent wrong assembly: "+" on LEDs and electrolytics, "K" on diodes, names on connector pins
function marks({ p, x, y, r }) {
  const text = (s, [dx, dy], size, anchorAlignment = 'center') => h('silkscreentext', { text: s, pcbX: x + dx, pcbY: y + dy, fontSize: size, anchorAlignment })
  if (p.type === 'led' || isElko(p)) return [text('+', turn([-3, 0], r), 1.3)]
  if (p.type === 'diode') return [text('K', turn([5.2, 0], r), 1)]
  if (p.type === 'connector') return geometry(p).pads.map((q, i) => { const [dx, dy] = turn(q, r); return text(p.pins[i], [dx - 1.4, dy], Math.min(0.9, 4.6 / p.pins[i].length), 'center_right') })
  return []
}
// Power nets always use symbols. Other nets are drawn as wires, or as name labels when labelled is set.
async function render(L, labelled) {
  const port = (q) => { const [r, x] = q.split('.'), p = c.parts.find((z) => z.ref === r); return `.${r} > .pin${pinsOf(p).indexOf(x) + 1}` }
  const power = new Set(c.supplies.flatMap((s) => [s.plus, s.minus])), wires = []
  for (const n of c.nets) {
    if (labelled || power.has(n.name) || n.pins.length > 4) for (const q of n.pins) wires.push([port(q), 'net.' + n.name])
    else for (let i = 1; i < n.pins.length; i++) wires.push([port(n.pins[i - 1]), port(n.pins[i])])
  }
  const T = new RootCircuit({ platform: { partsEngineDisabled: true } })
  T.add(h('board', { width: `${L.w}mm`, height: `${L.h}mm`, ...rules }, ...L.items.map(element), ...L.items.flatMap(marks), ...wires.map(([from, to]) => h('trace', { from, to }))))
  await T.renderUntilSettled()
  return T.getCircuitJson()
}

const mixed = iso && c.parts.find((p) => p.type === 'connector' && new Set(pinsOf(p).map((x) => net[`${p.ref}.${x}`]).filter(Boolean).map(group)).size > 1)
if (mixed) out({ error: `${mixed.ref} mixes both sides of the isolation. Use one connector per side.` })
else {
  let L, json, copper, problems = [], labelled = false
  for (let a = 0; a < 5; a++) {
    L = place(c, 11 + a * 7, 1 + a * 0.8); json = await render(L, labelled); copper = checkCopper(c, json)
    const errors = json.filter((e) => /error/.test(e.type) && !/schematic/.test(e.type)).map((e) => String(e.message ?? e.type))
    problems = [...copper.broken.map((n) => `net ${n} is not fully routed or touches another net`), ...errors.slice(0, 3), ...(copper.gap < 0.2 ? [`copper gap ${copper.gap} mm`] : []), ...(iso && copper.barrier < 3 ? [`isolation gap ${copper.barrier} mm`] : [])]
    const drawn = checkSchematic(c, json)
    problems.push(...drawn.map((n) => `schematic wiring of net ${n} does not match`))
    labelled ||= drawn.length > 0
    if (!problems.length) break
    if (process.env.DEBUG_DIR) { fs.writeFileSync(path.join(process.env.DEBUG_DIR, 'debug.json'), JSON.stringify(json)); fs.writeFileSync(path.join(process.env.DEBUG_DIR, 'debug.svg'), convertCircuitJsonToSchematicSvg(json, { width: 1500, height: 900 })) }
    console.error('layout try', a + 1, problems.join(' | ').slice(0, 500))
  }
  if (problems.length) out({ error: 'The PCB could not be routed cleanly: ' + problems.join('; ').slice(0, 500) })
  else {
    const write = (n, b) => fs.writeFileSync(path.join(dir, n), b), of = (t) => json.filter((e) => e.type === t), r2 = (x) => +x.toFixed(2)
    const fit = (svg, w, hh) => svg.replace(/^<svg([^>]*)>/, (_, a) => `<svg${a.replace(/\sviewBox="[^"]*"/, '')} viewBox="0 0 ${w} ${hh}">`)
    const b = of('schematic_component').reduce((m, e) => [Math.min(m[0], e.center.x - e.size.width), Math.max(m[1], e.center.x + e.size.width), Math.min(m[2], e.center.y - e.size.height), Math.max(m[3], e.center.y + e.size.height)], [9e9, -9e9, 9e9, -9e9])
    const sh = Math.round(1500 / Math.max(0.6, Math.min(2.4, (b[1] - b[0] + 2) / (b[3] - b[2] + 2)))), ph = Math.round((1200 * L.h) / L.w)
    write('skema.svg', fit(convertCircuitJsonToSchematicSvg(json, { width: 1500, height: sh }), 1500, sh))
    write('pcb.svg', fit(convertCircuitJsonToPcbSvg(json, { width: 1200, height: ph }), 1200, ph))
    const zip = async (name, files) => { const z = new JSZip(); for (const [n, x] of files) z.file(n, x); write(name, await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })) }
    await zip('gerber.zip', Object.entries(convertCircuitJsonToGerberFiles(json)))
    await zip('kicad.zip', [[CircuitJsonToKicadPcbConverter, 'kicad_pcb'], [CircuitJsonToKicadSchConverter, 'kicad_sch'], [CircuitJsonToKicadProConverter, 'kicad_pro']].map(([K, ext]) => {
      const v = new K(json, { projectName: 'rangkaian', schematicFilename: 'rangkaian.kicad_sch', pcbFilename: 'rangkaian.kicad_pcb' }); v.runUntilFinished(); return ['rangkaian.' + ext, v.getOutputString()]
    }))
    const bom = {}
    for (const p of c.parts) { const d = describe(p), k = d.name + '|' + d.note; (bom[k] ??= { ...d, refs: [], purpose: [], part: p }).refs.push(p.ref); bom[k].purpose.push(`${p.ref}: ${p.purpose}`) }
    const list = Object.values(bom), cell = (x) => `"${String(x).replace(/"/g, '""').replace(/^[=+@-]/, "'$&")}"`
    write('komponen.csv', 'Komponen,Jumlah,Kode di papan,Keterangan\n' + list.map((x) => [x.name, x.refs.length, x.refs.join(' '), x.note].map(cell).join(',')).join('\n') + '\n')
    out({
      board: {
        w: L.w, h: L.h, barrier: iso ? r2(L.barrier) : null, parts: L.items.map((i) => ({ p: i.p, x: r2(i.x), y: r2(i.y), r: i.r })),
        pads: of('pcb_plated_hole').map((e) => [r2(e.x), r2(e.y)]), vias: of('pcb_via').map((e) => [r2(e.x), r2(e.y)]),
        traces: copper.wires.map((x) => [r2(x.a[0]), r2(x.a[1]), r2(x.b[0]), r2(x.b[1]), x.layer === 'top' ? 1 : 0, r2(x.width)]),
      },
      gap: copper.gap, isolation: copper.barrier, bom: list,
    })
  }
}
