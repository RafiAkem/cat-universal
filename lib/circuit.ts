// Circuit data written by the AI and the electrical rules it must pass.
// The schematic, PCB, parts list and simulation are all built from this one object.
import { z } from 'zod'

export const partTypes = ['resistor', 'capacitor', 'led', 'diode', 'npn', 'ne555', 'optocoupler', 'connector'] as const
export type PartType = (typeof partTypes)[number]
const text = (n: number) => z.string().trim().min(1).max(n)
const ref = z.string().regex(/^(R|C|LED|D|Q|U|J)[1-9]\d?$/)
const netName = z.string().regex(/^[A-Z][A-Z0-9_]{0,15}$/)

export const circuitSchema = z.object({
  title: text(60),
  summary: text(600),
  supplies: z.array(z.object({ plus: netName, minus: netName, volts: z.number().min(3).max(12), external: z.boolean().nullish(), max_ma: z.number().min(1).max(300).nullish() })).min(1).max(3),
  parts: z.array(z.object({
    ref, type: z.enum(partTypes), value: z.number().positive().nullish(),
    color: z.enum(['red', 'yellow', 'green', 'blue', 'white']).nullish(),
    pins: z.array(text(10)).min(2).max(9).nullish(), style: z.enum(['header', 'db9']).nullish(), link: z.array(z.number().int().min(1).max(9)).length(2).nullish(), purpose: text(120),
  })).min(2).max(30),
  nets: z.array(z.object({ name: netName, pins: z.array(z.string().regex(/^[A-Z]+\d+\.[A-Z0-9]+$/)).min(2).max(30) })).min(2).max(30),
  signals: z.array(z.object({ name: text(30), net: netName, minus: netName, low: z.number().min(-12).max(12), high: z.number().min(0).max(12), hz: z.number().min(0.1).max(20000).nullish() })).max(4),
  loads: z.array(z.object({ name: text(60), from: netName, to: netName, ohms: z.number().min(50).max(1e6) })).max(4),
  expect: z.array(z.object({
    text: text(140), target: z.string().max(20), // All listed conditions hold at once
    when: z.preprocess((v) => (v && !Array.isArray(v) ? [v] : v), z.array(z.object({ signal: text(30), level: z.enum(['high', 'low']) })).max(3).nullish()), phase: z.enum(['high', 'low']).nullish(),
    min: z.number(), max: z.number(), unit: z.enum(['V', 'mA', 'Hz']),
  })).min(1).max(12),
  notes: z.array(text(200)).max(5),
})
export type Circuit = z.infer<typeof circuitSchema>
export type Part = Circuit['parts'][number]

const prefix: Record<PartType, string> = { resistor: 'R', capacitor: 'C', led: 'LED', diode: 'D', npn: 'Q', ne555: 'U', optocoupler: 'U', connector: 'J' }
/** Pins in footprint order. A trailing "?" marks a pin that may stay open. */
const pinMap: Record<Exclude<PartType, 'connector'>, string[]> = {
  resistor: ['1', '2'], capacitor: ['1', '2'], led: ['A', 'K'], diode: ['A', 'K'], npn: ['C', 'B', 'E'],
  ne555: ['GND', 'TRIG', 'OUT', 'RESET', 'CTRL?', 'THRES', 'DISCH?', 'VCC'], optocoupler: ['A', 'K', 'NC?', 'E', 'C', 'B?'],
}
export const pinsOf = (p: Part): string[] => (p.type === 'connector' ? (p.pins ?? []).map((_, i) => String(i + 1)) : pinMap[p.type].map((x) => x.replace('?', '')))
const required = (p: Part) => (p.type === 'connector' ? [] : pinMap[p.type].filter((x) => !x.endsWith('?')))

const e24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91]
const e6 = [10, 15, 22, 33, 47, 68]
/** Stocked values: E24 for resistors, E6 for capacitors. */
export const series = (t: PartType) => (t === 'resistor' ? e24 : e6)
export const nearest = (v: number, series: number[]) => {
  const e = Math.floor(Math.log10(v)) - 1
  let best = 0, d = Infinity
  for (const k of [e, e + 1]) for (const m of series) {
    const x = Number((m * 10 ** k).toPrecision(2)), q = Math.abs(Math.log(x / v))
    if (q < d) { d = q; best = x }
  }
  return best
}
/** Tidies harmless format slips before validation, so a repair round is spent on real design faults. */
export function tidy(raw: any): any {
  if (!Array.isArray(raw?.parts) || !Array.isArray(raw?.nets)) return raw
  const cut = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : x)
  const labels = new Map<string, string[]>(raw.parts.filter((p: any) => p?.type === 'connector' && Array.isArray(p.pins)).map((p: any) => [p.ref, p.pins.map(String)]))
  // A connector pin may be named by its label when that label is unique
  const pin = (q: unknown) => { if (typeof q !== 'string') return q; const i = q.indexOf('.'), r = q.slice(0, i), x = q.slice(i + 1), l = labels.get(r); if (!l || /^\d+$/.test(x)) return q; const at = l.indexOf(x); return at >= 0 && at === l.lastIndexOf(x) ? `${r}.${at + 1}` : q }
  // "+5V" and "3V3" are natural names, but SPICE and the PCB tool need plain ones
  const name = (n: unknown) => { if (typeof n !== 'string') return n; const x = n.toUpperCase().replace(/^\+/, '').replace(/[^A-Z0-9_]/g, '_'); return (/^[A-Z]/.test(x) ? x : 'V' + x.replace(/V$/, '')).slice(0, 16) }
  const each = (list: any, keys: string[]) => (Array.isArray(list) ? list.map((o: any) => ({ ...o, ...Object.fromEntries(keys.map((k) => [k, name(o?.[k])])) })) : list)
  const rawNets = new Set(raw.nets.map((n: any) => n?.name))
  return {
    ...raw, title: cut(raw.title, 60), summary: typeof raw.summary === 'string' && raw.summary.length > 600 ? raw.summary.slice(0, 600).replace(/[^.]*$/, '') || cut(raw.summary, 600) : raw.summary, supplies: each(raw.supplies, ['plus', 'minus']), signals: each(raw.signals ?? [], ['net', 'minus']), loads: each(raw.loads ?? [], ['from', 'to']),
    expect: Array.isArray(raw.expect) ? raw.expect.map((x: any) => ({ ...x, target: rawNets.has(x?.target) ? name(x.target) : x?.target })) : raw.expect,
    notes: (Array.isArray(raw.notes) ? raw.notes : []).slice(0, 5).map((n: unknown) => cut(n, 200)),
    parts: raw.parts.map((p: any) => ({ ...p, purpose: cut(p?.purpose, 120), pins: p?.type === 'connector' && Array.isArray(p.pins) ? p.pins.map((l: unknown) => cut(String(l), 10)) : null, style: p?.type === 'connector' ? p.style : null, link: p?.type === 'connector' ? p.link : null, color: p?.type === 'led' ? p.color : null })),
    nets: raw.nets.map((n: any) => ({ ...n, name: name(n?.name), pins: Array.isArray(n?.pins) ? n.pins.map(pin) : n?.pins })),
  }
}
/** Rounds values to ones that shops actually sell. */
export const standardize = (c: Circuit): Circuit => ({
  ...c,
  parts: c.parts.map((p) => (p.value && p.type === 'resistor' ? { ...p, value: nearest(p.value, e24) } : p.value && p.type === 'capacitor' ? { ...p, value: nearest(p.value, e6) } : p)),
})

/** Groups of nets joined by parts. An optocoupler does not join its two sides. */
export function groups(c: Circuit) {
  const up: Record<string, string> = {}, net: Record<string, string> = {}
  const find = (x: string): string => ((up[x] ??= x) === x ? x : (up[x] = find(up[x])))
  for (const n of c.nets) for (const p of n.pins) net[p] = n.name
  for (const p of c.parts) {
    const sets = p.type === 'optocoupler' ? [['A', 'K'], ['C', 'E', 'B']] : p.type === 'connector' ? (p.link ? [p.link.map(String)] : []) : [pinsOf(p)]
    for (const s of sets) { const n = s.map((x) => net[`${p.ref}.${x}`]).filter(Boolean); for (const x of n) up[find(x)] = find(n[0]) }
  }
  for (const s of c.supplies) up[find(s.plus)] = find(s.minus)
  // A bridge between pins of one connector belongs to that connector's side
  for (const n of c.nets) {
    const r = n.pins[0].split('.')[0]
    if (r[0] !== 'J' || !n.pins.every((q) => q.startsWith(r + '.'))) continue
    const other = c.nets.find((x) => x !== n && x.pins.some((q) => q.startsWith(r + '.')) && !x.pins.every((q) => q.startsWith(r + '.')))
    if (other) up[find(n.name)] = find(other.name)
  }
  return { net, group: (n: string) => find(n) }
}
export const isolated = (c: Circuit) => {
  const { net, group } = groups(c), o = c.parts.filter((p) => p.type === 'optocoupler')
  return o.length > 0 && o.every((p) => group(net[p.ref + '.A']) !== group(net[p.ref + '.E']))
}

export function checkRules(c: Circuit): string[] {
  const e: string[] = [], parts = new Map(c.parts.map((p) => [p.ref, p])), names = new Set(c.nets.map((n) => n.name)), seen = new Map<string, string>()
  if (parts.size !== c.parts.length) e.push('Duplicate part references.')
  if (names.size !== c.nets.length) e.push('Duplicate net names.')
  for (const p of c.parts) {
    if (p.ref.replace(/\d+$/, '') !== prefix[p.type]) e.push(`${p.ref}: a ${p.type} must be named ${prefix[p.type]}<number>.`)
    if (p.type === 'resistor' && !(p.value && p.value >= 10 && p.value <= 1e7)) e.push(`${p.ref}: resistor value must be 10 to 10000000 ohm.`)
    if (p.type === 'capacitor' && !(p.value && p.value >= 1e-11 && p.value <= 1e-3)) e.push(`${p.ref}: capacitor value must be 1e-11 to 1e-3 farad.`)
    if (p.type === 'connector' && !p.pins) e.push(`${p.ref}: a connector needs pin labels.`)
    if (p.style === 'db9' && p.pins?.length !== 9) e.push(`${p.ref}: a db9 connector lists all 9 pin labels in order 1 to 9.`)
    if (p.link && (p.link[0] === p.link[1] || p.link.some((k) => k > (p.pins?.length ?? 0)))) e.push(`${p.ref}: link must name two different pins.`)
  }
  for (const n of c.nets) for (const q of n.pins) {
    const [r, pin] = q.split('.'), p = parts.get(r)
    if (!p) e.push(`${n.name}: part ${r} does not exist.`)
    else if (!pinsOf(p).includes(pin)) e.push(`${q}: no such pin. Use ${pinsOf(p).join(', ')}.`)
    else if (p.type === 'optocoupler' && (pin === 'NC' || pin === 'B')) e.push(`${q} must stay open.`)
    if (seen.has(q)) e.push(`${q} is listed twice (${seen.get(q)} and ${n.name}).`)
    seen.set(q, n.name)
  }
  for (const p of c.parts) {
    for (const x of required(p)) if (!seen.has(`${p.ref}.${x}`)) e.push(`${p.ref}.${x} is not connected.`)
    const on = pinsOf(p).map((x) => seen.get(`${p.ref}.${x}`))
    if (pinsOf(p).length === 2 && p.type !== 'connector' && on[0] && on[0] === on[1]) e.push(`${p.ref} is shorted: both pins are on ${on[0]}.`)
    if (p.type === 'connector' && on.every((x) => !x)) e.push(`${p.ref} is not connected to anything.`)
  }
  const external = new Set(c.nets.filter((n) => n.pins.some((q) => q.startsWith('J'))).map((n) => n.name))
  const need = (n: string, what: string) => { if (!names.has(n)) e.push(`${what}: net ${n} does not exist.`); else if (!external.has(n)) e.push(`${what}: net ${n} must reach a connector pin.`) }
  const minus = new Set(c.supplies.map((s) => s.minus)), plus = new Set(c.supplies.map((s) => s.plus))
  if (plus.size !== c.supplies.length || [...plus].some((x) => minus.has(x))) e.push('Supply nets are shorted or reused.')
  for (const s of c.supplies) { if (!s.external) need(s.plus, 'supply'); else if (names.has(s.plus)) e.push(`supply ${s.plus} is external, so it must not be a net on the board.`); need(s.minus, 'supply') }
  const outside = new Set(c.supplies.filter((s) => s.external).map((s) => s.plus))
  for (const s of c.signals) {
    need(s.net, `signal ${s.name}`)
    if (!minus.has(s.minus)) e.push(`signal ${s.name}: minus must be a supply minus net.`)
    if (plus.has(s.net) || minus.has(s.net)) e.push(`signal ${s.name} is on a supply net.`)
    if (s.high <= s.low) e.push(`signal ${s.name}: high must be above low.`)
  }
  if (new Set(c.signals.map((s) => s.name)).size !== c.signals.length || new Set(c.signals.map((s) => s.net)).size !== c.signals.length) e.push('Each signal needs its own name and net.')
  for (const l of c.loads) for (const n of [l.from, l.to]) if (!outside.has(n)) need(n, `load ${l.name}`)
  if (e.length) return [...new Set(e)]

  const { net, group } = groups(c), powered = new Set(c.supplies.map((s) => group(s.minus)))
  for (const s of c.signals) if (group(s.net) !== group(s.minus)) e.push(`signal ${s.name}: ${s.net} and ${s.minus} are on different sides of the isolation.`)
  for (const n of c.nets) if (!powered.has(group(n.name)) && !n.pins.every((q) => q.startsWith('J'))) e.push(`Net ${n.name} has no path to any supply. Declare the supply of that side, even when an external device provides it.`)
  for (const p of c.parts) if (p.type === 'ne555') {
    const s = c.supplies.find((x) => x.plus === net[p.ref + '.VCC'] && x.minus === net[p.ref + '.GND'])
    if (!s) e.push(`${p.ref}: VCC and GND must be on one supply.`); else if (s.volts < 4.5) e.push(`${p.ref}: NE555 needs at least 4.5 V.`)
  }
  for (const x of c.expect) {
    const p = parts.get(x.target)
    if (x.min > x.max) e.push(`"${x.text}": min is above max.`)
    if (x.unit === 'V' && !names.has(x.target)) e.push(`"${x.text}": unit V needs a net name as target.`)
    if (x.unit === 'mA' && !(p && ['led', 'diode', 'resistor', 'npn', 'optocoupler'].includes(p.type))) e.push(`"${x.text}": unit mA needs a part as target.`)
    if (x.unit === 'Hz' && !names.has(x.target) && p?.type !== 'led') e.push(`"${x.text}": unit Hz needs a net or an LED as target.`)
    if (x.unit === 'Hz' && !(x.min > 0 && x.max <= 20000)) e.push(`"${x.text}": Hz range must be above 0 and at most 20000.`)
    if (x.when?.length && x.phase) e.push(`"${x.text}": use when or phase, not both.`)
    for (const w of x.when ?? []) if (!c.signals.some((s) => s.name === w.signal)) e.push(`"${x.text}": unknown signal ${w.signal}.`)
  }
  return [...new Set(e)]
}

const si = (v: number) => (v >= 1e6 ? +(v / 1e6).toPrecision(3) + 'M' : v >= 1e3 ? +(v / 1e3).toPrecision(3) + 'k' : String(+v.toPrecision(3))).replace('.', ',')
const farad = (v: number) => {
  const [k, u] = v >= 0.99e-6 ? [1e6, 'uF'] as const : v >= 0.99e-9 ? [1e9, 'nF'] as const : [1e12, 'pF'] as const
  return String(+(v * k).toPrecision(3)).replace('.', ',') + ' ' + u
}
const color = { red: 'merah', yellow: 'kuning', green: 'hijau', blue: 'biru', white: 'putih' }
export function describe(p: Part): { name: string; note: string } {
  switch (p.type) {
    case 'resistor': return { name: `Resistor ${si(p.value!)} ohm`, note: '1/4 W, 5%' }
    case 'capacitor': return { name: `Kapasitor ${farad(p.value!)}`, note: p.value! >= 0.99e-6 ? 'Elko, 25 V, kaki 2,5 mm' : 'Keramik, 50 V, kaki 5 mm' }
    case 'led': return { name: `LED ${color[p.color ?? 'red']} 5 mm`, note: 'Kaki panjang adalah A' }
    case 'diode': return { name: 'Dioda 1N4148', note: 'Pita menandai K' }
    case 'npn': return { name: 'Transistor BC547B', note: 'TO-92, kaki C-B-E' }
    case 'ne555': return { name: 'IC NE555', note: 'DIP-8' }
    case 'optocoupler': return { name: 'Optocoupler CNY17-4', note: 'DIP-6' }
    case 'connector': return { name: p.style === 'db9' ? 'Konektor DB9 betina, siku' : `Pin header 1x${p.pins!.length}`, note: p.pins!.map((x, i) => `${i + 1} ${x}`).join(', ') }
  }
}
