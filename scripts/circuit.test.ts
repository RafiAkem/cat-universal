// Offline checks for the circuit builder: rules, simulation limits, and the copper and schematic checkers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { drawSchematic, readBack } from '../engine/draw.mjs'
import { checkRules, circuitSchema, isolated, partTypes, standardize, tidy, type Circuit } from '../lib/circuit.ts'

const all = JSON.parse(fs.readFileSync('eval/circuits.json', 'utf8')), get = (k: string): Circuit => circuitSchema.parse(structuredClone(all[k]))
const run = (script: string, c: Circuit, ...args: string[]) => { const r = spawnSync('node', ['engine/' + script, ...args], { input: JSON.stringify(c), encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout.trim().split('\n').pop()!) }

test('good circuits pass the rules', () => { for (const k of Object.keys(all)) assert.deepEqual(checkRules(get(k)), []); assert.equal(isolated(get('ptt')), true) })
test('wiring faults are caught', () => {
  let c = get('blinker'); c.nets[0].pins.push('R3.1'); assert.match(checkRules(c).join(), /listed twice/)
  c = get('blinker'); c.nets[1].pins = c.nets[1].pins.filter((p) => p !== 'LED1.K'); assert.match(checkRules(c).join(), /LED1.K is not connected/)
  c = get('ptt'); c.nets.find((n) => n.name === 'GND')!.pins.push('U1.E'); c.nets.find((n) => n.name === 'RGND')!.pins = ['J2.3', 'J1.3']; assert.notDeepEqual(checkRules(c), [])
})
test('natural names and label pins are tidied', () => {
  const raw = structuredClone(all.blinker), s = JSON.stringify(raw).replaceAll('"VCC"', '"+5V"').replaceAll('J1.1', 'J1.+5V'), c = circuitSchema.parse(tidy(JSON.parse(s)))
  assert.equal(c.supplies[0].plus, 'V5'); assert.deepEqual(checkRules(c), [])
})
test('values are rounded to stocked ones', () => { const c = get('blinker'); c.parts.find((p) => p.ref === 'R2')!.value = 67100; assert.equal(standardize(c).parts.find((p) => p.ref === 'R2')!.value, 68000) })
test('simulation confirms good circuits and rejects bad ones', () => {
  for (const k of Object.keys(all)) { const r = run('sim.mjs', get(k)); assert.deepEqual(r.limits, []); assert.ok(r.checks.every((x: any) => x.pass), k) }
  let c = get('blinker'); c.parts.find((p) => p.ref === 'R3')!.value = 47; assert.match(run('sim.mjs', c).limits.join(), /LED1: peak current/)
  c = get('blinker'); c.parts.find((p) => p.ref === 'C1')!.value = 1e-6; assert.equal(run('sim.mjs', c).checks[0].pass, false)
  c = get('ptt'); c.parts.find((p) => p.ref === 'R1')!.value = 100000; assert.equal(run('sim.mjs', c).checks[0].pass, false)
})
test('board is fully routed, isolated and exported', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'circuit-test-')), r = run('build.mjs', get('ptt'), dir)
  assert.ok(r.gap >= 0.2 && r.isolation >= 3)
  for (const f of ['skema.svg', 'pcb.svg', 'gerber.zip', 'kicad.zip', 'komponen.csv']) assert.ok(fs.statSync(path.join(dir, f)).size > 100, f)
  fs.rmSync(dir, { recursive: true })
})
test('boards with every part are routed', async () => {
  const build = (k: string) => new Promise<any>((resolve, reject) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'circuit-test-')), p = spawn('node', ['engine/build.mjs', dir]); let out = ''; p.stdout.on('data', (d) => { out += d }); p.on('error', reject); p.on('close', () => { fs.rmSync(dir, { recursive: true }); resolve(JSON.parse(out.trim().split('\n').pop()!)) }); p.stdin.end(JSON.stringify(get(k))) })
  // Three at a time: each build needs about 450 MB
  const todo = Object.keys(all), routed: string[] = []
  await Promise.all([1, 2, 3].map(async () => { for (let k; (k = todo.shift()); ) { const r = await build(k); assert.equal(r.error, undefined, k); assert.ok(r.gap >= 0.2, k); if (isolated(get(k))) assert.ok(r.isolation >= 3, k); routed.push(k) } }))
  const used = new Set(routed.map((k) => all[k]).flatMap((c: any) => c.parts.map((p: any) => p.type))); assert.deepEqual(partTypes.filter((t) => !used.has(t)), [], 'a part type without a routed test circuit')
})
test('rules know the limits of the chips', () => {
  const said = (k: string, f: (c: Circuit) => void) => { const c = get(k); f(c); return checkRules(c).join(' ') }, net = (c: Circuit, n: string) => c.nets.find((x) => x.name === n)!
  assert.match(said('sensor', (c) => { c.supplies[0].volts = 6 }), /78L05 needs at least 7 V/)
  assert.match(said('fast', (c) => { c.supplies[1].volts = 9 }), /6N137 needs 4.5 to 5.5 V/)
  assert.match(said('sensor', (c) => { const v = net(c, 'VIN'); v.pins = v.pins.filter((p) => p !== 'U2.VCC'); net(c, 'REF').pins.push('U2.VCC') }), /U2: VCC and GND must be on one supply/)
  assert.match(said('sensor', (c) => { const v = net(c, 'V5'); v.pins = v.pins.filter((p) => p !== 'U1.OUT'); net(c, 'VIN').pins.push('U1.OUT') }), /U1 is shorted/)
  assert.match(said('blinker', (c) => { c.supplies[0].volts = 4.4 }), /NE555 needs at least 4.5 V/)
  assert.match(said('usbttl', (c) => { const g = net(c, 'GND'); g.pins = g.pins.filter((p) => p !== 'U1.TEST'); net(c, 'V3').pins.push('U1.TEST') }), /TEST must all be on the same ground/)
  assert.match(said('usbttl', (c) => { net(c, 'USBDP').pins = ['J1.2', 'U1.DP']; net(c, 'USBDM').pins = ['J1.3', 'U1.DM'] }), /DP goes only to pin 3/)
  assert.match(said('usbttl', (c) => { c.supplies[0].volts = 9 }), /VCC must be on a supply of 4 to 5.25 V/)
  assert.match(said('usbttl', (c) => { net(c, 'CTS').pins.push('U1.CBUS4') }), /CBUS4 must stay open/)
  const low = get('usbttl'), vb = net(low, 'VBUS'); vb.pins = vb.pins.filter((p) => p !== 'U1.VCCIO'); net(low, 'V3').pins.push('U1.VCCIO'); assert.deepEqual(checkRules(low), [], '3.3 V signals are allowed')
  assert.match(said('button', (c) => { net(c, 'BTN').pins.push('SW1.A2') }), /SW1.A2 must stay open/)
  assert.match(said('button', (c) => { const g = net(c, 'GND'); g.pins = g.pins.filter((p) => p !== 'SW1.B'); net(c, 'BTN').pins.push('SW1.B') }), /SW1 does nothing/)
  assert.match(said('button', (c) => { c.parts.find((p) => p.ref === 'D2')!.value = 24 }), /zener voltage/)
  assert.match(said('button', (c) => { c.expect[0].when = [{ signal: 'SW2', level: 'high' }] }), /unknown signal SW2/)
})
test('two inputs are checked together', () => {
  const at = (a: string, b: string, min: number, max: number) => ({ text: a + b, target: 'LED1', when: [{ signal: 'A', level: a }, { signal: 'B', level: b }], min, max, unit: 'mA' })
  const c = circuitSchema.parse({ title: 'AND', summary: 'x', supplies: [{ plus: 'VCC', minus: 'GND', volts: 5 }],
    parts: [{ ref: 'J1', type: 'connector', pins: ['5V', 'A', 'B', 'GND'], purpose: 'x' }, { ref: 'Q1', type: 'npn', purpose: 'x' }, { ref: 'Q2', type: 'npn', purpose: 'x' }, ...[4700, 4700, 330].map((value, i) => ({ ref: 'R' + (i + 1), type: 'resistor', value, purpose: 'x' })), { ref: 'LED1', type: 'led', color: 'green', purpose: 'x' }],
    nets: [{ name: 'VCC', pins: ['J1.1', 'R3.1'] }, { name: 'A', pins: ['J1.2', 'R1.1'] }, { name: 'B', pins: ['J1.3', 'R2.1'] }, { name: 'GND', pins: ['J1.4', 'Q2.E'] }, { name: 'B1', pins: ['R1.2', 'Q1.B'] }, { name: 'B2', pins: ['R2.2', 'Q2.B'] }, { name: 'MID', pins: ['Q1.E', 'Q2.C'] }, { name: 'LA', pins: ['R3.2', 'LED1.A'] }, { name: 'LK', pins: ['LED1.K', 'Q1.C'] }],
    signals: ['A', 'B'].map((n) => ({ name: n, net: n, minus: 'GND', low: 0, high: 5 })), loads: [], notes: [],
    expect: [at('high', 'high', 3, 15), at('high', 'low', 0, 0.1), at('low', 'high', 0, 0.1), at('low', 'low', 0, 0.1), at('low', 'high', 3, 15)] })
  assert.deepEqual(checkRules(c), []); assert.deepEqual(run('sim.mjs', c).checks.map((x: any) => x.pass), [true, true, true, true, false])
})
test('schematic drawing matches the circuit and is readable', () => {
  for (const k of Object.keys(all)) {
    const c = get(k), d: any = drawSchematic(c, 4)
    assert.deepEqual(d.wrong, []); assert.equal(d.messy, 0, k + ' has overlapping text')
    // Every routed wire matters: removing one must be noticed
    for (const w of d.routed) assert.notDeepEqual(readBack(c, { ...d, wires: d.wires.filter((x: unknown) => x !== w) }), [])
  }
})
test('Kenwood CAT interface keeps the serial polarity', () => { const r = run('sim.mjs', get('kenwood')); assert.deepEqual(r.limits, []); assert.equal(r.checks.length, 8); assert.ok(r.checks.every((x: any) => x.pass)); assert.equal(isolated(get('kenwood')), true) })
