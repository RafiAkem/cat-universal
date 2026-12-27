// The instant rules of the PCB editor: every way a move can break the board must be named.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { place } from '../engine/place.mjs'
import { circuitSchema, type Circuit } from '../lib/circuit.ts'
import { checkPlacement, readLayout, resize, type Layout } from '../lib/placement.ts'
import { suggest } from '../lib/suggest.ts'

const all = JSON.parse(fs.readFileSync('eval/circuits.json', 'utf8')), get = (k: string): Circuit => circuitSchema.parse(all[k])
const made = (k: string) => { const c = get(k), L: any = place(c, 11, 1); return { c, barrier: L.barrier as number | null, l: { w: L.w, h: L.h, parts: L.items.map((i: any) => ({ ref: i.p.ref, x: +i.x.toFixed(2), y: +i.y.toFixed(2), r: i.r })) } as Layout } }
const put = (l: Layout, ref: string, to: object): Layout => ({ ...l, parts: l.parts.map((s) => (s.ref === ref ? { ...s, ...to } : s)) })
const said = (m: ReturnType<typeof made>, l: Layout) => checkPlacement(m.c, m.barrier, l).map((p) => p.text).join(' ')

test('boards made by the placer have no problems', () => { for (const k of Object.keys(all)) for (const seed of [11, 18, 25]) { const c = get(k), L: any = place(c, seed, 1); assert.deepEqual(checkPlacement(c, L.barrier, { w: L.w, h: L.h, parts: L.items.map((i: any) => ({ ref: i.p.ref, x: i.x, y: i.y, r: i.r })) }), [], k + seed) } })
test('each fault is named', () => {
  const m = made('ptt'), at = (r: string) => m.l.parts.find((s) => s.ref === r)!
  assert.match(said(m, put(m.l, 'R1', { x: at('LED1').x, y: at('LED1').y })), /R1.*LED1 bertabrakan|LED1.*R1 bertabrakan/)
  assert.match(said(m, put(m.l, 'R2', { x: m.l.w / 2 })), /R2 keluar dari papan/)
  assert.match(said(m, put(m.l, 'R2', { x: m.l.w / 2 - 7, y: m.l.h / 2 - 3.5, r: 0 })), /R2 menutupi lubang baut/)
  assert.match(said(m, put(m.l, 'R1', { x: m.barrier! + 12 })), /R1 melewati garis isolasi/)
  assert.match(said(m, put(m.l, 'U1', { x: m.barrier! + 4 })), /U1 harus melintang/); assert.match(said(m, put(m.l, 'U1', { r: 180 })), /U1 harus melintang/)
})
test('a DB9 stays at the edge, also when the board grows', () => {
  const m = made('kenwood'), db9 = m.c.parts.find((p) => p.style === 'db9')!.ref, s = m.l.parts.find((x) => x.ref === db9)!
  assert.match(said(m, put(m.l, db9, { x: s.x + 5 })), /tepi papan/)
  const big = resize(m.c, m.l, m.l.w + 8, m.l.h + 8); assert.equal(said(m, big), ''); assert.notEqual(big.parts.find((x) => x.ref === db9)!.x, s.x)
})
test('layouts from outside are validated', () => {
  const { c, l } = made('ptt'), bad = (x: any) => assert.equal(readLayout(c, x), null)
  assert.deepEqual(readLayout(c, structuredClone(l)), l); bad(null); bad({ ...l, w: 9999 }); bad({ ...l, w: '55' }); bad({ ...l, parts: l.parts.slice(1) }); bad({ ...l, parts: l.parts.map(() => l.parts[0]) }); bad(put(l, 'R1', { r: 45 })); bad(put(l, 'R1', { x: NaN })); bad(put(l, 'R1', { x: 'a' }))
})
test('every suggested change passes the rules', () => {
  const m = made('ptt'), at = (r: string) => m.l.parts.find((s) => s.ref === r)!
  const faults: [string, Layout][] = [['clash', put(m.l, 'R1', { x: at('LED1').x, y: at('LED1').y })], ['off', put(m.l, 'R2', { x: m.l.w })], ['side', put(m.l, 'R1', { x: m.barrier! + 12 })], ['opto', put(m.l, 'U1', { x: m.barrier! + 9 })], ['pile', { ...m.l, parts: m.l.parts.map((s) => (/^(R|L)/.test(s.ref) ? { ...s, x: 0, y: 0 } : s)) }]]
  for (const [name, l] of faults) { assert.ok(checkPlacement(m.c, m.barrier, l).length, name); const o = suggest(m.c, m.barrier, l, null); assert.ok(o.length, name); for (const x of o) { assert.deepEqual(checkPlacement(m.c, m.barrier, x.layout), [], name); assert.ok(readLayout(m.c, x.layout)); assert.match(x.text, /geser|putar|papan/i) } }
  for (const s of [...faults.flatMap(([, l]) => suggest(m.c, m.barrier, l, null)), ...suggest(m.c, m.barrier, m.l, [m.c.nets[0].name])].flatMap((o) => o.layout.parts)) assert.deepEqual([s.x, s.y], [+s.x.toFixed(2), +s.y.toFixed(2)], 'finer than the built board')
  const s = suggest(m.c, m.barrier, m.l, [m.c.nets[0].name]); assert.ok(s.some((x) => x.layout.w === m.l.w + 8)); for (const x of s) assert.deepEqual(checkPlacement(m.c, m.barrier, x.layout), [])
})
test('suggestions stay fast on the largest boards', () => {
  const c: Circuit = { ...get('blinker'), parts: Array.from({ length: 30 }, (_, i) => ({ ref: 'R' + (i + 1), type: 'resistor', value: 1000, purpose: 'x' }) as any), nets: Array.from({ length: 29 }, (_, i) => ({ name: 'N' + i, pins: [`R${i + 1}.2`, `R${i + 2}.1`] })) }
  const l: Layout = { w: 140, h: 140, parts: c.parts.map((p, i) => ({ ref: p.ref, x: (i % 5) * 4, y: 0, r: 0 })) }, t = process.cpuUsage(), o = suggest(c, null, l, null), used = process.cpuUsage(t), ms = Math.round((used.user + used.system) / 1000)
  assert.ok(o.length); assert.ok(ms < 3000, `${ms} ms of CPU`) // CPU time, so a busy machine does not fail it
})
