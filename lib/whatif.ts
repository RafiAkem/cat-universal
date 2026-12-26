// "What if" changes people try in the simulation: part values, supply voltages and inputs held on or off.
import { checkRules, nearest, series, type Circuit, type Part } from './circuit.ts'

export type Hold = Record<string, 'high' | 'low'>
export type Changes = { values: Record<string, number>; volts: Record<string, number>; hold: Hold }
export const none: Changes = { values: {}, volts: {}, hold: {} }

/** A part or supply that gets more than it can take. The ref of a supply is its plus net. */
export type Broken = { ref: string; kind: 'current' | 'power' | 'base' | 'output' | 'reverse' | 'supply'; value: number; max: number; unit: 'mA' | 'mW' | 'V' }
/** Voltages of every net and current of every part (mA), as n samples spread evenly over the run. */
export type Live = { n: number; nets: Record<string, number[]>; parts: Record<string, number[]> }
/** Result of many runs in which every part differs from its printed value, as real parts do. */
export type Tolerance = { runs: number; passed: number; checks: { text: string; target: string; unit: 'V' | 'mA' | 'Hz'; min: number; max: number; low: number; high: number; passed: number }[]; broken: (Broken & { runs: number })[] }

export const canChange = (p: Part) => (p.type === 'resistor' || p.type === 'capacitor') && !!p.value
const bounds = (p: Part): [number, number] => (p.type === 'resistor' ? [10, 1e7] : [1e-11, 1e-3])
/** The next stocked value up or down, or the same value at the end of the range. */
export function step(p: Part, by: 1 | -1): number {
  const v = p.value!, s = series(p.type), [lo, hi] = bounds(p), k = Math.floor(Math.log10(v) + 1e-9) - 1, all = [k - 1, k, k + 1].flatMap((e) => s.map((m) => Number((m * 10 ** e).toPrecision(2))))
  const next = by > 0 ? all.find((x) => x > v * 1.001) : all.reverse().find((x) => x < v * 0.999)
  return next && next >= lo && next <= hi ? next : v
}

/** Applies changes sent by a browser. Null when they do not fit this circuit. */
export function applyChanges(c: Circuit, raw: any): { circuit: Circuit; hold: Hold } | null {
  const entries = (x: unknown) => (x === undefined ? [] : x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x) : null), values = entries(raw?.values), volts = entries(raw?.volts), hold = entries(raw?.hold)
  if (!values || !volts || !hold) return null
  for (const [ref, v] of values) { const p = c.parts.find((x) => x.ref === ref); if (!p || !canChange(p) || typeof v !== 'number' || !(v >= bounds(p)[0] && v <= bounds(p)[1])) return null }
  for (const [n, v] of volts) if (!c.supplies.some((s) => s.plus === n) || typeof v !== 'number' || !(v >= 3 && v <= 12)) return null
  for (const [n, v] of hold) if (!c.signals.some((s) => s.name === n && !s.hz) || (v !== 'high' && v !== 'low')) return null
  const value = Object.fromEntries(values) as Record<string, number>, volt = Object.fromEntries(volts) as Record<string, number>
  const circuit: Circuit = { ...c, parts: c.parts.map((p) => (Object.hasOwn(value, p.ref) ? { ...p, value: nearest(value[p.ref], series(p.type)) } : p)), supplies: c.supplies.map((s) => (Object.hasOwn(volt, s.plus) ? { ...s, volts: volt[s.plus] } : s)) }
  return checkRules(circuit).length ? null : { circuit, hold: Object.fromEntries(hold) as Hold }
}
