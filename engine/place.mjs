// Places parts on the board by simulated annealing: short wires, no overlaps, connectors on the edges.
// With isolation, each side keeps to its half and optocouplers sit on the barrier.
import { caseOf, groups, isolated, isOpto, pinsOf } from '../lib/circuit.ts'

const P = 2.54
export const isElko = (p) => p.type === 'capacitor' && p.value >= 0.99e-6
// KiCad DSUB-9_Socket_Horizontal, P2.77x2.84 mm, seen from above with the opening towards -y. Origin is the body centre.
export const DB9 = { edge: 6.17, holes: [[-12.5, 2.95], [12.5, 2.95]], pads: [...[0, 1, 2, 3, 4].map((i) => [5.54 - 2.77 * i, 4.37]), ...[0, 1, 2, 3].map((i) => [4.155 - 2.77 * i, 1.53])] }
// KiCad USB_B_OST_USB-B1HSxx_Horizontal, turned the same way. The two large holes hold the metal shell.
export const USBB = { edge: 8.25, shell: [[-6.02, 2.05], [6.02, 2.05]], pads: [[1.25, 6.76], [-1.25, 6.76], [-1.25, 4.76], [1.25, 4.76]] }
/** Connectors that must sit at the board edge, with the size of their body. */
export const flush = (p) => (p.style === 'db9' ? { ...DB9, body: [30.8, 12.34], w: 32, h: 12.34 } : p.style === 'usb' ? { ...USBB, body: [15.6, 16.5], w: 17.6, h: 16.5 } : null)
/** Pad size of surface parts: KiCad SSOP-28_5.3x10.2mm_P0.65mm. */
export const SMD = { ssop28: [1.9, 0.4] }
/** Pad positions in footprint order (unrotated) and body size with clearance, in mm. */
export function geometry(p) {
  const two = (x) => [[-x / 2, 0], [x / 2, 0]]
  const dip = (k) => Array.from({ length: 2 * k }, (_, i) => (i < k ? [-3.81, ((k - 1) / 2 - i) * P] : [3.81, (i - k - (k - 1) / 2) * P]))
  switch (caseOf(p)) {
    case 'resistor': return { pads: two(10.16), w: 13, h: 5.8 }
    // DO-41, for diodes up to 1 A
    case 'power': return { pads: two(10.16), w: 13.4, h: 7 }
    case 'glass': return { pads: two(7.62), w: 10.6, h: 6.4 }
    case 'can': return { pads: two(2.5), w: 8.4, h: 10 }
    case 'disc': return { pads: two(5), w: 8, h: 6.6 }
    case 'led': return { pads: two(P), w: 8.6, h: 9.4 }
    case 'to92': return { pads: [[-P, 0], [0, 0], [P, 0]], w: 8.8, h: 9 }
    case 'dip8': return { pads: dip(4), w: 11, h: 12.4 }
    // Bourns 3296W, screw on top
    case 'trimmer': return { pads: [[P, 0], [0, 0], [-P, 0]], w: 11.4, h: 9.4 }
    // 6 x 6 mm push button: legs on one line are joined inside
    case 'button': return { pads: [[-3.25, 2.25], [3.25, 2.25], [-3.25, -2.25], [3.25, -2.25]], w: 10, h: 10.6 }
    case 'ssop28': return { pads: Array.from({ length: 28 }, (_, i) => (i < 14 ? [-3.5, 4.225 - 0.65 * i] : [3.5, -4.225 + 0.65 * (i - 14)])), w: 15, h: 14.5 }
    case 'dip6': return { pads: dip(3), w: 11, h: 10 }
    default: { const f = flush(p); if (f) return { pads: f.pads, w: f.w, h: f.h }; const k = p.pins.length; return { pads: Array.from({ length: k }, (_, i) => [(i - (k - 1) / 2) * P, 0]), w: k * P + 2, h: 10.5 } }
  }
}
export const turn = ([x, y], r) => (r === 90 ? [-y, x] : r === 180 ? [-x, -y] : r === 270 ? [y, -x] : [x, y])
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const snap = (v) => Math.round(v / 1.27) * 1.27

export const STRIP = 6
export function place(c, seed, gap) {
  const R = random(seed), iso = isolated(c), { net, group } = groups(c)
  const middle = (i) => iso && isOpto(i.p)
  const leftGroup = iso ? group(net[c.parts.find(isOpto).ref + '.A']) : null
  const side = (p) => { if (!iso || isOpto(p)) return 0; const n = pinsOf(p).map((x) => net[`${p.ref}.${x}`]).find(Boolean); return group(n) === leftGroup ? -1 : 1 }
  const items = c.parts.map((p) => ({ p, g: geometry(p), x: 0, y: 0, r: 0, side: side(p), edge: 0 }))
  const area = items.reduce((a, i) => a + (i.g.w + gap) * (i.g.h + gap), 0), W = Math.max(34, Math.sqrt(area * 2.1 * 1.35)), H = Math.max(24, W / 1.35)
  const count = { '-1': 0, 1: 0 }
  for (const i of items) if (i.p.type === 'connector') { i.edge = i.side || (count[-1] <= count[1] ? -1 : 1); count[i.edge]++; i.r = flush(i.p) && i.edge > 0 ? 90 : 270 }
  const dims = (i) => (i.r % 180 ? [i.g.h + gap, i.g.w + gap] : [i.g.w + gap, i.g.h + gap])
  const put = (i) => {
    if (i.edge) { i.x = i.edge * (W / 2 - (flush(i.p)?.edge ?? 3)); i.y = snap((R() - 0.5) * (H - dims(i)[1])); return }
    if (middle(i)) { i.x = 0; i.r = group(net[i.p.ref + '.A']) === leftGroup ? 0 : 180; i.y = snap((R() - 0.5) * H * 0.8); return }
    if (!['dip8', 'ssop28'].includes(caseOf(i.p))) i.r = [0, 90, 180, 270][Math.floor(R() * 4)]
    i.x = snap(i.side ? i.side * (6 + R() * (W / 2 - 10)) : (R() - 0.5) * W); i.y = snap((R() - 0.5) * H)
  }
  items.forEach(put)
  const nets = c.nets.map((n) => n.pins.map((q) => { const [r, x] = q.split('.'), i = items.find((z) => z.p.ref === r); return [i, pinsOf(i.p).indexOf(x)] }))
  const cost = () => {
    let k = 0
    for (const n of nets) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
      for (const [i, x] of n) { const q = turn(i.g.pads[x], i.r), X = i.x + q[0], Y = i.y + q[1]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y) }
      k += (x1 - x0 + y1 - y0) * (n.length > 4 ? 0.5 : 1)
    }
    for (let a = 0; a < items.length; a++) {
      const A = items[a], [w, h] = dims(A)
      k += 60 * (Math.max(0, Math.abs(A.x) + w / 2 - W / 2 - (A.edge ? 3 : 0)) + Math.max(0, Math.abs(A.y) + h / 2 - H / 2))
      if (A.side) k += 60 * Math.max(0, w / 2 + 5 - A.side * A.x)
      for (let b = 0; b < a; b++) { const B = items[b], [v, z] = dims(B), X = (w + v) / 2 - Math.abs(A.x - B.x), Y = (h + z) / 2 - Math.abs(A.y - B.y); if (X > 0 && Y > 0) k += 30 + 25 * Math.min(X, Y) }
    }
    return k
  }
  let cur = cost(), best = cur, keep = items.map((i) => [i.x, i.y, i.r])
  const n = 5000 * Math.max(6, items.length)
  for (let k = 0; k < n; k++) {
    const T = 60 * (1 - k / n) ** 2 + 0.05, i = items[Math.floor(R() * items.length)], old = [i.x, i.y, i.r], roll = R()
    let j = null, oldJ
    if (i.edge || middle(i)) i.y = snap(i.y + (R() - 0.5) * 14)
    else if (roll < 0.15) {
      j = items[Math.floor(R() * items.length)]
      if (j === i || j.edge || middle(j) || j.side !== i.side) j = null
      else { oldJ = [j.x, j.y]; [i.x, j.x] = [j.x, i.x]; [i.y, j.y] = [j.y, i.y] }
    } else if (roll < 0.75) { const z = 2 + 18 * (1 - k / n); i.x = snap(i.x + (R() - 0.5) * z); i.y = snap(i.y + (R() - 0.5) * z) } else put(i)
    const q = cost()
    if (q <= cur || R() < Math.exp((cur - q) / T)) { cur = q; if (q < best) { best = q; keep = items.map((z) => [z.x, z.y, z.r]) } } else { [i.x, i.y, i.r] = old; if (j) [j.x, j.y] = oldJ }
  }
  items.forEach((i, k) => { [i.x, i.y, i.r] = keep[k] })
  // Crop the board to its contents and centre it
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
  for (const i of items) { const [w, h] = dims(i); x0 = Math.min(x0, i.x - w / 2); x1 = Math.max(x1, i.x + w / 2); y0 = Math.min(y0, i.y - h / 2); y1 = Math.max(y1, i.y + h / 2) }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  for (const i of items) { i.x = +(i.x - cx).toFixed(3); i.y = +(i.y - cy).toFixed(3) }
  // Strips above and below hold the mounting holes and the printed title. DB9 and USB sockets sit flush with the board edge.
  const w = Math.max(38, Math.ceil(x1 - x0 + 3)), h = Math.ceil(y1 - y0 + 3) + 2 * STRIP
  for (const i of items) if (flush(i.p)) i.x = +(i.edge * (w / 2 - flush(i.p).edge)).toFixed(3)
  return { items, w, h, barrier: iso ? -cx : null, holes: [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([a, b]) => [a * (w / 2 - 3.5), b * (h / 2 - 3.5)]) }
}
