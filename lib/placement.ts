// Instant placement rules for the PCB editor. The browser runs them while a part is dragged, and the server runs
// them again before routing. Moving a part never changes the circuit, only the copper that has to connect it.
import { flush, geometry, SMD, turn } from '../engine/place.mjs'
import { caseOf, groups, isolated, isOpto, pinsOf, type Circuit, type Part } from './circuit.ts'

export type Spot = { ref: string; x: number; y: number; r: number }
export type Layout = { w: number; h: number; parts: Spot[] }
export type Problem = { refs: string[]; text: string }
export const SIZE = { min: 30, max: 150 }
const GAP = 0.4, EDGE = 0.5, SCREW = 3, PAD = 0.85, HALF_BARRIER = 1.5

/** Real outline of a part in mm, unrotated, without the room kept for printed text. */
function body(p: Part): [number, number] {
  switch (caseOf(p)) {
    case 'resistor': return [11.8, 2.5]
    case 'glass': return [9.3, 2]
    case 'power': return [12.3, 2.7]
    case 'can': return [6.3, 6.3]
    case 'disc': return [6.6, 2.5]
    case 'led': return [5.8, 5.8]
    case 'to92': return [6.8, 4.8]
    case 'dip8': return [9.3, 10.2]
    case 'dip6': return [9.3, 7.7]
    case 'trimmer': return [9.6, 4.9]
    case 'button': return [8.4, 6.4]
    case 'ssop28': return [8.9, 10.4]
    default: return flush(p) ? (flush(p)!.body as [number, number]) : [p.pins!.length * 2.54, 2.54]
  }
}
export const outline = (p: Part, r: number) => { const [w, h] = body(p); return r % 180 ? { w: h, h: w } : { w, h } }
/** Pad centres on the board, in pin order. */
export const padsAt = (p: Part, s: Spot): [number, number][] => (geometry(p).pads as [number, number][]).map((q) => { const [a, b] = turn(q, s.r); return [s.x + a, s.y + b] })
export const holesOf = (w: number, h: number): [number, number][] => [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([a, b]) => [a * (w / 2 - 3.5), b * (h / 2 - 3.5)])
export const fixedToEdge = (p: Part) => !!flush(p)
/** Size of a surface pad on the board, or null for a pad with a hole. */
export const padSize = (p: Part, r: number) => { const s = caseOf(p) === 'ssop28' ? SMD.ssop28 : null; return s && (r % 180 ? { w: s[1], h: s[0] } : { w: s[0], h: s[1] }) }

/** Changes the board size. Connectors at the left and right edges stay at the edge. */
export function resize(c: Circuit, l: Layout, w: number, h: number): Layout {
  const by = (w - l.w) / 2
  return { w, h, parts: l.parts.map((s) => (c.parts.find((p) => p.ref === s.ref)?.type === 'connector' && Math.abs(s.x) > l.w / 2 - 8 ? { ...s, x: +(s.x + Math.sign(s.x) * by).toFixed(2) } : s)) }
}

/** Prepares the rules for one circuit. "only" limits the check to one part, and "gap" asks for more room between parts. */
export function checker(c: Circuit, barrier: number | null) {
  const { net, group } = groups(c), first = c.parts.find(isOpto), left = barrier !== null && isolated(c) && first ? group(net[first.ref + '.A']) : null
  return (l: Layout, only?: string, gap = GAP) => problemsOf(c, l, { net, group, left, barrier, only, gap })
}
export const checkPlacement = (c: Circuit, barrier: number | null, l: Layout): Problem[] => checker(c, barrier)(l)
type Rules = { net: Record<string, string>; group: (n: string) => string; left: string | null; barrier: number | null; only?: string; gap: number }
function problemsOf(c: Circuit, l: Layout, { net, group, left, barrier, only, gap }: Rules): Problem[] {
  const out: Problem[] = [], holes = holesOf(l.w, l.h)
  const items = l.parts.flatMap((s) => { const p = c.parts.find((x) => x.ref === s.ref); return p ? [{ s, p, o: outline(p, s.r) }] : [] })
  items.forEach(({ s, p, o }, i) => {
    for (let k = 0; k < i; k++) { const b = items[k]; if ((!only || s.ref === only || b.s.ref === only) && Math.abs(s.x - b.s.x) < (o.w + b.o.w) / 2 + gap && Math.abs(s.y - b.s.y) < (o.h + b.o.h) / 2 + gap) out.push({ refs: [b.s.ref, s.ref], text: `${b.s.ref} dan ${s.ref} bertabrakan. Beri jarak di antaranya.` }) }
    if (only && s.ref !== only) return
    const edge = flush(p)?.edge
    if (edge && Math.abs(Math.abs(s.x) - (l.w / 2 - edge)) > 0.01) out.push({ refs: [s.ref], text: `${s.ref} harus tepat di tepi papan supaya kabelnya bisa masuk.` })
    if ((!edge && Math.abs(s.x) + o.w / 2 > l.w / 2 - EDGE) || Math.abs(s.y) + o.h / 2 > l.h / 2 - EDGE) out.push({ refs: [s.ref], text: `${s.ref} keluar dari papan. Geser ke dalam atau perbesar papan.` })
    if (holes.some(([x, y]) => Math.hypot(Math.max(0, Math.abs(x - s.x) - o.w / 2), Math.max(0, Math.abs(y - s.y) - o.h / 2)) < SCREW)) out.push({ refs: [s.ref], text: `${s.ref} menutupi lubang baut.` })
    if (left === null) return
    // Each connected pin must stay on its own side of the isolation line
    const pads = padsAt(p, s), wrong = pinsOf(p).some((x, k) => { const n = net[`${p.ref}.${x}`]; return n && (group(n) === left ? pads[k][0] + PAD > barrier! - HALF_BARRIER : pads[k][0] - PAD < barrier! + HALF_BARRIER) })
    if (wrong) out.push({ refs: [s.ref], text: isOpto(p) ? `${s.ref} harus melintang tepat di garis isolasi.` : `${s.ref} melewati garis isolasi. Kembalikan ke sisinya.` })
  })
  return out
}

/** Reads a layout sent by a browser. Null when it does not describe exactly the parts of this circuit. */
export function readLayout(c: Circuit, raw: any): Layout | null {
  const size = (v: unknown) => Number.isInteger(v) && (v as number) >= SIZE.min && (v as number) <= SIZE.max, near = (v: unknown) => typeof v === 'number' && Math.abs(v) <= SIZE.max
  if (!size(raw?.w) || !size(raw?.h) || !Array.isArray(raw.parts) || raw.parts.length !== c.parts.length) return null
  const parts = c.parts.map((p) => { const s = raw.parts.find((x: any) => x?.ref === p.ref); return s && near(s.x) && near(s.y) && [0, 90, 180, 270].includes(s.r) && (!fixedToEdge(p) || s.r === (s.x > 0 ? 90 : 270)) ? { ref: p.ref, x: +s.x.toFixed(2), y: +s.y.toFixed(2), r: s.r as number } : null })
  return parts.every((s) => s !== null) ? { w: raw.w, h: raw.h, parts } : null
}
