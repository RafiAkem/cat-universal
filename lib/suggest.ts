// Finds board changes that already pass the placement rules. The AI helper only explains them and picks one.
import { pinsOf, type Circuit } from './circuit.ts'
import { checker, fixedToEdge, padsAt, resize, SIZE, type Layout, type Spot } from './placement.ts'

export type Option = { text: string; layout: Layout; moved: number; wire: number }
const GRID = 1.27, ROOM = 1.2, REACH = 60
// Grid steps from nearest to farthest, so a search can stop at the first good places
const steps = Array.from({ length: (2 * REACH + 1) ** 2 }, (_, n) => { const x = ((n % (2 * REACH + 1)) - REACH) * GRID, y = (Math.floor(n / (2 * REACH + 1)) - REACH) * GRID; return [x, y, Math.hypot(x, y)] }).sort((a, b) => a[2] - b[2])

/** Rough copper length: half the box around each net. */
function wireLength(c: Circuit, l: Layout) {
  const at: Record<string, [number, number]> = {}
  for (const p of c.parts) { const s = l.parts.find((x) => x.ref === p.ref)!, pads = padsAt(p, s); pinsOf(p).forEach((x, i) => { at[`${p.ref}.${x}`] = pads[i] }) }
  return c.nets.reduce((a, n) => { const q = n.pins.map((x) => at[x]), xs = q.map((v) => v[0]), ys = q.map((v) => v[1]); return a + Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) }, 0)
}
const put = (l: Layout, s: Spot): Layout => ({ ...l, parts: l.parts.map((x) => (x.ref === s.ref ? s : x)) })
const mm = (v: number) => String(Math.round(Math.abs(v) * 10) / 10).replace('.', ',')
export function describeChange(from: Layout, to: Layout): string {
  const out: string[] = [], dw = to.w - from.w, base = dw || to.h !== from.h
  if (base) out.push(`${dw > 0 ? 'Perbesar' : 'Perkecil'} papan menjadi ${to.w} x ${to.h} mm`)
  for (const s of to.parts) {
    const a = from.parts.find((x) => x.ref === s.ref)!, dx = s.x - a.x, dy = s.y - a.y, way = [Math.abs(dx) > 0.05 && `${mm(dx)} mm ke ${dx > 0 ? 'kanan' : 'kiri'}`, Math.abs(dy) > 0.05 && `${mm(dy)} mm ke ${dy > 0 ? 'atas' : 'bawah'}`].filter(Boolean).join(' dan '), turned = (s.r - a.r + 360) % 360
    if (way || turned) out.push(`${way ? `geser ${s.ref} ${way}` : ''}${way && turned ? ', lalu ' : ''}${turned ? `putar ${way ? '' : s.ref + ' '}${turned} derajat` : ''}`)
  }
  const t = base && out.length > 4 ? `${out[0]}, lalu renggangkan komponennya` : out.join('; '); return t.charAt(0).toUpperCase() + t.slice(1) + '.'
}

export function suggest(c: Circuit, barrier: number | null, l: Layout, stuck: string[] | null): Option[] {
  const check = checker(c, barrier), part = (r: string) => c.parts.find((p) => p.ref === r)!, spot = (x: Layout, r: string) => x.parts.find((s) => s.ref === r)!
  /** The closest free place for one part, preferring short copper. */
  const settle = (x: Layout, ref: string, least = 0): Layout | null => {
    const p = part(ref), s = spot(x, ref); if (fixedToEdge(p)) return null
    const turns = p.type === 'connector' || p.type === 'optocoupler' || p.type === 'ne555' ? [0] : [0, 90, 180, 270], places: [number, Spot][] = []
    for (const gap of [ROOM, undefined]) {
      for (const [dx, dy, d] of steps) {
        if (places.length >= 40) break
        const X = +(s.x + dx).toFixed(2), Y = +(s.y + dy).toFixed(2)
        if (d < least || Math.abs(X) > x.w / 2 || Math.abs(Y) > x.h / 2) continue
        for (const t of turns) { const q = { ref, x: X, y: Y, r: (s.r + t) % 360 }; if (!check(put(x, q), ref, gap).length) places.push([d + (t ? 6 : 0), q]) }
      }
      if (places.length) break
    }
    // Copper length is slower to compute, so it only decides between the nearest places
    let best: Layout | null = null, low = Infinity
    for (const [d, q] of places) { const y = put(x, q), v = d + 0.5 * wireLength(c, y); if (v < low) { low = v; best = y } }
    return best
  }
  /** Moves parts one by one until every rule passes. */
  const repair = (x: Layout, start?: string): Layout | null => {
    let y: Layout | null = x
    for (let n = 0; y && n < c.parts.length + 5; n++) { const bad = check(y); if (!bad.length) return y; const refs: string[] = n === 0 && start ? [start] : bad[0].refs.filter((r) => !fixedToEdge(part(r))); let next: Layout | null = null; for (const r of refs) if ((next = settle(y, r))) break; y = next }
    return y && !check(y).length ? y : null
  }
  const grown = (by: number) => { const w = l.w + by, h = l.h + by; return Math.max(w, h) > SIZE.max ? null : resize(c, l, w, h) }
  /** A bigger board with everything further apart, measured from the isolation line. */
  const spread = (by: number) => { const g = grown(by); if (!g) return null; const m = barrier ?? 0, f = g.w / l.w, k = g.h / l.h; return repair({ ...g, parts: g.parts.map((s, i) => { const p = part(s.ref), old = l.parts[i], y = +(old.y * k).toFixed(2); return p.type === 'connector' && s.x !== old.x ? { ...s, y } : { ...s, x: +(m + (old.x - m) * f).toFixed(2), y } }) }) }

  // One good option is enough when a crowded board makes the search slow, because it holds up the whole server
  const found: (Layout | null)[] = [], began = Date.now(), look = (f: () => Layout | null) => { if (!found.some(Boolean) || Date.now() - began < 700) found.push(f()) }
  if (stuck) {
    const refs = [...new Set(c.nets.filter((n) => stuck.includes(n.name)).flatMap((n) => n.pins.map((q) => q.split('.')[0])))].filter((r) => part(r).type !== 'connector')
    look(() => spread(8)); for (const r of refs.slice(0, 5)) look(() => settle(l, r, 3))
  } else {
    const refs = [...new Set(check(l).flatMap((p) => p.refs))].slice(0, 5), big = grown(6)
    for (const r of refs) look(() => repair(l, r))
    look(() => big && repair(big))
  }
  const before = wireLength(c, l), seen = new Set<string>()
  return found.flatMap((x) => {
    if (!x || check(x).length) return []
    const key = JSON.stringify(x); if (seen.has(key)) return []; seen.add(key)
    const moved = x.parts.reduce((a, s, i) => a + Math.hypot(s.x - l.parts[i].x, s.y - l.parts[i].y) + (s.r !== l.parts[i].r ? 6 : 0), 0)
    return [{ text: describeChange(l, x), layout: x, moved: +moved.toFixed(1), wire: +(wireLength(c, x) - before).toFixed(1) }]
  }).sort((a, b) => (stuck ? 0 : a.moved + a.wire - b.moved - b.wire)).slice(0, 5)
}
