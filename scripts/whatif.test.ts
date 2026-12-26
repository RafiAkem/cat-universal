// Offline checks for trying other values: held inputs, live data, overloads and part tolerances.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { circuitSchema, type Circuit } from '../lib/circuit.ts'
import type { Sim } from '../lib/designer.ts'
import { applyChanges, step, type Hold, type Tolerance } from '../lib/whatif.ts'

const all = JSON.parse(fs.readFileSync('eval/circuits.json', 'utf8')), get = (k: string): Circuit => circuitSchema.parse(structuredClone(all[k]))
const start = <T>(c: Circuit, hold: Hold = {}, ...args: string[]) => new Promise<T>((resolve, reject) => {
  const p = spawn('node', ['engine/sim.mjs', ...args]); let out = '', err = ''
  p.stdout.on('data', (d) => { out += d }); p.stderr.on('data', (d) => { err += d }); p.on('error', reject)
  p.on('close', (code) => { if (code) return reject(new Error(err)); const r = JSON.parse(out.trim().split('\n').pop()!); if (r.error) reject(new Error(r.error)); else resolve(r) })
  p.stdin.end(JSON.stringify({ ...c, hold }))
})
const sim = (c: Circuit, hold?: Hold) => start<Sim>(c, hold), tolerance = (c: Circuit, runs = 24) => start<Tolerance>(c, {}, 'tolerance', String(runs))
const part = (c: Circuit, ref: string) => c.parts.find((p) => p.ref === ref)!
const finite = (x: unknown): boolean => (typeof x === 'object' && x ? Object.values(x).every(finite) : typeof x !== 'number' || Number.isFinite(x))
const passes = (r: Sim) => r.checks.map((x) => x.pass)

test('a held input stays where it is and only its own checks run', async () => {
  const [on, off, one, both] = await Promise.all([sim(get('ptt'), { PTT_IN: 'high' }), sim(get('ptt'), { PTT_IN: 'low' }), sim(get('kenwood'), { PC_TXD: 'high' }), sim(get('kenwood'), { PC_TXD: 'low', RAD_TXD: 'high' })])
  assert.deepEqual(passes(on), [true, null]); assert.deepEqual(passes(off), [null, true])
  assert.deepEqual([on.checks[1].low, on.checks[1].high], [0, 0])
  assert.ok(on.live!.nets.PTT.slice(10).every((v) => v < 0.5)); assert.ok(off.live!.nets.PTT.slice(10).every((v) => Math.abs(v - 5) < 0.1))
  assert.deepEqual(passes(one), [null, null, true, true, null, null, true, true])
  assert.deepEqual(passes(both), [null, null, null, null, true, true, null, null])
  for (const r of [on, off, one, both]) assert.ok(finite(r))
})
test('a frequency is still measured while an input is held', async () => {
  const c = get('blinker')
  c.parts[0].pins!.push('IN'); c.parts.push({ ref: 'R4', type: 'resistor', value: 10000, purpose: 'x' })
  c.nets.push({ name: 'IN', pins: ['J1.3', 'R4.1'] }); c.nets.find((n) => n.name === 'GND')!.pins.push('R4.2'); c.signals.push({ name: 'IN', net: 'IN', minus: 'GND', low: 0, high: 5 })
  const next = applyChanges(c, { hold: { IN: 'high' } })!, r = await sim(next.circuit, next.hold)
  assert.deepEqual(passes(r), [true]); assert.ok(Math.abs(r.checks[0].low - 1) < 0.1)
})
test('live data covers every net and part', async () => {
  for (const [k, r] of await Promise.all(['blinker', 'ptt', 'kenwood'].map(async (k) => [k, await sim(get(k))] as const))) {
    const c = get(k), live = r.live!
    // A bridge between connector pins touches no part, so it has no voltage
    assert.deepEqual(Object.keys(live.nets).sort(), c.nets.filter((n) => !n.pins.every((p) => p[0] === 'J')).map((n) => n.name).sort())
    assert.deepEqual(Object.keys(live.parts).sort(), c.parts.filter((p) => !['connector', 'capacitor'].includes(p.type)).map((p) => p.ref).sort())
    assert.equal(live.n, 300)
    for (const a of [...Object.values(live.nets), ...Object.values(live.parts)]) assert.ok(a.length === live.n && a.every(Number.isFinite))
    for (const p of c.parts) if (p.type === 'resistor') assert.ok(live.parts[p.ref].every((v) => v >= 0))
    assert.deepEqual(r.broken, []); assert.ok(finite(r))
  }
})
test('changed values reach the simulation and overloads name the part', async () => {
  const c = get('blinker'), r3 = part(c, 'R3')
  assert.equal(step(r3, 1), 360); assert.equal(step(r3, -1), 300); assert.equal(step({ ...r3, value: 10 }, -1), 10)
  const ptt = get('ptt'), max = structuredClone(ptt); max.supplies[0].max_ma = 1
  const [led, supply, heavy] = await Promise.all([sim(applyChanges(c, { values: { R3: 47 } })!.circuit), sim(max), sim(applyChanges(ptt, { values: { R1: 10, R3: 10 }, volts: { V5: 12 } })!.circuit)])
  assert.deepEqual(led.broken!.map((x) => [x.ref, x.kind, x.max, x.unit]), [['LED1', 'current', 20, 'mA']]); assert.ok(led.broken![0].value > 20)
  assert.deepEqual(supply.broken!.map((x) => [x.ref, x.kind]), [['V5', 'supply']])
  assert.ok(heavy.broken!.some((x) => x.ref === 'R3' && x.kind === 'power' && x.unit === 'mW'))
  // Every sentence for the AI has its twin for the page, in the same order
  for (const r of [led, supply, heavy]) assert.deepEqual(r.limits.map((x) => [x.split(':')[0], x.match(/is (\S+) (\w+), the limit is (\S+)/)!.slice(1)]), r.broken!.map((x) => [x.ref, [String(x.value), x.unit, String(x.max)]]))
})
test('changes that do not fit are refused', () => {
  const c = get('ptt'), wave = get('ptt'); wave.signals[0].hz = 100
  const bad = [{ values: { R9: 100 } }, { values: { U1: 100 } }, { values: { R1: 1 } }, { values: { R1: 1e9 } }, { values: { R1: NaN } }, { values: { R1: '100' } }, { values: [100] }, { values: null }, { volts: { V5: 24 } }, { volts: { GND: 5 } }, { volts: { V5: NaN } }, { hold: { PTT_IN: 'on' } }, { hold: { X: 'high' } },
    ...['values', 'volts', 'hold'].flatMap((k) => ['__proto__', 'constructor'].map((n) => JSON.parse(`{"${k}":{"${n}":${k === 'hold' ? '"high"' : 5}}}`)))]
  for (const x of bad) assert.equal(applyChanges(c, x), null, JSON.stringify(x))
  assert.equal(applyChanges(wave, { hold: { PTT_IN: 'high' } }), null)
  assert.equal(part(applyChanges(c, { values: { R1: 400 } })!.circuit, 'R1').value, 390); assert.equal(part(c, 'R1').value, 390)
  assert.deepEqual(applyChanges(c, {}), { circuit: c, hold: {} })
})
test('part tolerances give the same finite answer every time', async () => {
  // Leaves no room for a 20 percent capacitor
  const tight = get('blinker'); tight.expect[0].min = 0.95; tight.expect[0].max = 1.02
  // 18 mA with typical parts, more than 20 mA with some real ones
  const hot = get('blinker'); part(hot, 'R3').value = 75
  const names = ['blinker', 'ptt', 'kenwood'], jobs = await Promise.all([...names, ...names].map((k) => tolerance(get(k), 8))), [t, h] = await Promise.all([tolerance(tight), tolerance(hot)])
  names.forEach((k, i) => {
    const r = jobs[i]
    assert.deepEqual(r, jobs[i + 3], k); assert.ok(finite(r)); assert.equal(r.checks.length, get(k).expect.length); assert.deepEqual(r.broken, [])
    assert.ok(r.runs === 8 && r.passed > 0 && r.passed <= r.runs); for (const x of r.checks) assert.ok(x.low <= x.high && x.passed >= r.passed && x.passed <= r.runs)
  })
  assert.ok(t.passed > 0 && t.passed < t.runs)
  assert.equal(h.broken.length, 1); assert.ok(h.broken[0].ref === 'LED1' && h.broken[0].value > 20 && h.broken[0].runs > 0 && h.broken[0].runs < h.runs && h.passed < h.runs)
})
test('an NE555 loads its supply, and a slow blinker is watched long enough', async () => {
  const c = get('blinker'); c.supplies[0].max_ma = 4; assert.match(JSON.stringify((await sim(c)).broken), /"kind":"supply"/)
  const d = get('blinker'); d.expect = [{ text: 'mati', target: 'LED1', phase: 'low', min: 0, max: 0.1, unit: 'mA' }, { text: 'nyala', target: 'LED1', phase: 'high', min: 3, max: 15, unit: 'mA' }] as any; const r = await sim(d); assert.ok(r.end > 5); assert.deepEqual(r.checks.map((x: any) => x.pass), [true, true])
})
