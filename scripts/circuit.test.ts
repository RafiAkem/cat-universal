// Offline checks for the circuit builder: rules, simulation limits, and the copper and schematic checkers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { checkRules, circuitSchema, isolated, standardize, tidy, type Circuit } from '../lib/circuit.ts'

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
