// Draws a schematic from circuit data: places symbols by annealing, routes right-angled wires, then checks the drawing.
import { groups, isolated, pinsOf } from '../lib/circuit.ts'
import { dirs, pen, symbol, textWidth, variants, wrap } from './symbols.mjs'

const G = 10
const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const snap = (v) => Math.round(v / G) * G
const volts = (v) => `+${String(v).replace('.', ',')} V`

function context(c) {
  const { net, group } = groups(c), used = new Set(c.nets.map((n) => n.name)), minus = new Map(), plus = new Map()
  for (const s of c.supplies) {
    if (!minus.has(s.minus)) minus.set(s.minus, minus.size)
    if (used.has(s.plus)) plus.set(s.plus, c.supplies.filter((x) => x.volts === s.volts).length > 1 ? `${volts(s.volts)} ${s.plus}` : volts(s.volts))
  }
  return { net, group, minus, plus, iso: isolated(c) }
}

function arrange(c, ctx, seed) {
  const R = random(seed), { net, group, iso } = ctx, power = (n) => ctx.minus.has(n) || ctx.plus.has(n)
  const cons = c.parts.filter((p) => p.type === 'connector'), first = cons[0], home = first && group(pinsOf(first).map((x) => net[`${first.ref}.${x}`]).find(Boolean))
  const inputs = new Set([...c.signals.map((s) => s.net), ...c.supplies.map((s) => s.plus)])
  const half = (p) => { if (!iso || p.type === 'optocoupler') return 0; const n = pinsOf(p).map((x) => net[`${p.ref}.${x}`]).find(Boolean); return group(n) === home ? -1 : 1 }
  const items = c.parts.map((p) => {
    const h = half(p), con = p.type === 'connector', side = !con ? 0 : iso ? h : p === first || pinsOf(p).some((x) => inputs.has(net[`${p.ref}.${x}`])) ? -1 : 1
    const list = variants(p, iso && p.type === 'optocoupler' ? (group(net[p.ref + '.A']) === home ? -1 : 1) : undefined)
    return { p, half: h, side, list, v: list[0], order: con ? p.pins.map((_, i) => i) : null, x: 0, y: 0, cache: new Map() }
  })
  const by = Object.fromEntries(items.map((i) => [i.p.ref, i]))
  const shape = (i) => { const k = i.v + '|' + (i.order ?? ''); let s = i.cache.get(k); if (!s) i.cache.set(k, (s = symbol(i.p, i.v, ctx, i.side, i.order))); return s }
  const nets = c.nets.filter((n) => !power(n.name)).map((n) => n.pins.map((q) => { const [r, x] = q.split('.'); return [by[r], x] })).filter((n) => n.length > 1)
  // Rough signal order: distance from the left connectors through ordinary nets
  const depth = new Map(items.filter((i) => i.side < 0).map((i) => [i, 0]))
  for (let k = 0; k < items.length; k++) for (const n of nets) { const d = Math.min(...n.map(([i]) => depth.get(i) ?? 99)); if (d < 99) for (const [i] of n) if ((depth.get(i) ?? 99) > d + 1) depth.set(i, d + 1) }
  const span = Math.max(500, 190 * Math.sqrt(items.length) * 1.5), tall = span * 0.7, mid = span * 0.5
  const put = (i) => { i.x = snap(i.side < 0 ? 0 : i.side > 0 ? span : i.p.type === 'optocoupler' && iso ? mid : i.half < 0 ? 100 + R() * (mid - 200) : i.half > 0 ? mid + 100 + R() * (mid - 200) : 120 + R() * (span - 200)); i.y = snap((R() - 0.5) * tall) }
  items.forEach((i) => { i.v = i.list[Math.floor(R() * i.list.length)]; put(i) })
  const box = (i) => { const b = shape(i).bounds; return [i.x + b[0], i.y + b[1], i.x + b[2], i.y + b[3]] }
  const cost = () => {
    let k = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
    const boxes = items.map(box), segs = []
    for (let a = 0; a < items.length; a++) {
      const A = boxes[a], i = items[a]; k += shape(i).penalty
      x0 = Math.min(x0, A[0]); x1 = Math.max(x1, A[2]); y0 = Math.min(y0, A[1]); y1 = Math.max(y1, A[3])
      for (let b = 0; b < a; b++) { const B = boxes[b], w = Math.min(A[2], B[2]) - Math.max(A[0], B[0]) + 26, h = Math.min(A[3], B[3]) - Math.max(A[1], B[1]) + 22; if (w > 0 && h > 0) k += 150 + 6 * Math.min(w, h) }
      if (!i.side && !i.half && !iso) k += 0.12 * Math.abs(i.x - (depth.get(i) ?? 2) * 170)
    }
    // Connectors stay outermost, and with isolation every part keeps to its half
    let left = 1e9, right = -1e9, optoL = 1e9, optoR = -1e9, column = null
    items.forEach((i, a) => { if (!i.side) { left = Math.min(left, boxes[a][0]); right = Math.max(right, boxes[a][2]) } if (iso && i.p.type === 'optocoupler') { optoL = Math.min(optoL, boxes[a][0]); optoR = Math.max(optoR, boxes[a][2]); if (column !== null) k += 3 * Math.abs(i.x - column); column = i.x } })
    items.forEach((i, a) => {
      if (i.side < 0) k += 4 * Math.max(0, boxes[a][2] + 30 - left); if (i.side > 0) k += 4 * Math.max(0, right + 30 - boxes[a][0])
      if (i.half < 0) k += 4 * Math.max(0, boxes[a][2] + 20 - optoL); if (i.half > 0) k += 4 * Math.max(0, optoR + 20 - boxes[a][0])
    })
    for (const n of nets) {
      const q = n.map(([i, x]) => { const s = shape(i).pins[x]; return { x: i.x + s.x, y: i.y + s.y, d: dirs[s.dir] } }), inTree = [q[0]], rest = q.slice(1)
      while (rest.length) {
        let best = 1e9, a, b
        for (const u of inTree) for (const v of rest) { const d = Math.abs(u.x - v.x) + Math.abs(u.y - v.y); if (d < best) { best = d; a = u; b = v } }
        const dx = b.x - a.x, dy = b.y - a.y
        k += best + (dx && dy ? 45 + (Math.min(Math.abs(dx), Math.abs(dy)) < 40 ? 35 : 0) : 0)
        for (const [u, sx, sy] of [[a, dx, dy], [b, -dx, -dy]]) { const f = u.d[0] * sx + u.d[1] * sy; if (f < 0) k += 90; else if (f === 0) k += 30 }
        segs.push([a, b, n]); inTree.push(b); rest.splice(rest.indexOf(b), 1)
      }
    }
    const turn = (a, b, z) => Math.sign((b.x - a.x) * (z.y - a.y) - (b.y - a.y) * (z.x - a.x))
    for (let i = 0; i < segs.length; i++) {
      const [a, b, n] = segs[i]
      for (let j = 0; j < i; j++) { const [p, q, m] = segs[j]; if (m !== n && turn(a, b, p) * turn(a, b, q) < 0 && turn(p, q, a) * turn(p, q, b) < 0) k += 60 }
      // Straight wires must not run through a symbol
      if (a.x === b.x || a.y === b.y) for (const B of boxes) { const X0 = Math.min(a.x, b.x), X1 = Math.max(a.x, b.x), Y0 = Math.min(a.y, b.y), Y1 = Math.max(a.y, b.y); if (a.y === b.y ? a.y > B[1] && a.y < B[3] && X0 < B[0] && X1 > B[2] : a.x > B[0] && a.x < B[2] && Y0 < B[1] && Y1 > B[3]) k += 70 }
    }
    return k + 0.35 * (x1 - x0) + 0.45 * (y1 - y0)
  }
  let cur = cost(), best = cur
  const save = () => items.map((i) => [i.x, i.y, i.v, i.order]); let keep = save()
  const steps = 2600 * Math.max(8, items.length)
  for (let k = 0; k < steps; k++) {
    const f = 1 - k / steps, T = 130 * f * f + 0.4, i = items[Math.floor(R() * items.length)], old = [i.x, i.y, i.v, i.order], roll = R()
    let j = null, oldJ
    if (roll < 0.38 && nets.length) {
      // Line a pin up with the pin it connects to
      const mine = nets.filter((n) => n.some(([q]) => q === i)), n = mine[Math.floor(R() * mine.length)]
      if (n) { const a = n.find(([q]) => q === i), others = n.filter(([q]) => q !== i), b = others[Math.floor(R() * others.length)]; if (b) { const s = shape(i).pins[a[1]], t = shape(b[0]).pins[b[1]]; if (R() < 0.6) i.y = b[0].y + t.y - s.y; else if (!i.side) i.x = b[0].x + t.x - s.x } }
    } else if (roll < 0.7) { const z = 30 + 260 * f; if (!i.side || R() < 0.3) i.x = snap(i.x + (R() - 0.5) * z); i.y = snap(i.y + (R() - 0.5) * z) }
    else if (roll < 0.82 && i.list.length > 1) i.v = i.list[Math.floor(R() * i.list.length)]
    else if (roll < 0.9 && i.order) { const o = [...i.order], a = Math.floor(R() * o.length), b = Math.floor(R() * o.length); [o[a], o[b]] = [o[b], o[a]]; i.order = o }
    else if (roll < 0.95) { j = items[Math.floor(R() * items.length)]; if (j === i || j.side !== i.side || j.half !== i.half) j = null; else { oldJ = [j.x, j.y]; [i.x, j.x] = [j.x, i.x]; [i.y, j.y] = [j.y, i.y] } }
    else put(i)
    const q = cost()
    if (q <= cur || R() < Math.exp((cur - q) / T)) { cur = q; if (q < best) { best = q; keep = save() } } else { [i.x, i.y, i.v, i.order] = old; if (j) [j.x, j.y] = oldJ }
  }
  items.forEach((i, k) => { [i.x, i.y, i.v, i.order] = keep[k]; i.s = shape(i) })
  return { items, cost: best }
}

function route(c, ctx, items) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const i of items) { const b = i.s.bounds; x0 = Math.min(x0, i.x + b[0]); y0 = Math.min(y0, i.y + b[1]); x1 = Math.max(x1, i.x + b[2]); y1 = Math.max(y1, i.y + b[3]) }
  x0 = snap(x0) - 60; y0 = snap(y0) - 60; const W = Math.ceil((x1 + 60 - x0) / G) + 1, H = Math.ceil((y1 + 60 - y0) / G) + 1
  const cell = (x, y) => Math.round((y - y0) / G) * W + Math.round((x - x0) / G), blocked = new Uint8Array(W * H), soft = new Uint8Array(W * H)
  for (const i of items) for (const [list, pad] of [[i.s.rects, 2], [i.s.texts, 3]]) for (const r of list) {
    for (let y = Math.ceil((i.y + r[1] - pad - y0) / G); y <= (i.y + r[3] + pad - y0) / G; y++) for (let x = Math.ceil((i.x + r[0] - pad - x0) / G); x <= (i.x + r[2] + pad - x0) / G; x++) if (x >= 0 && y >= 0 && x < W && y < H) { blocked[y * W + x] = 1; for (const o of [1, -1, W, -W]) if (soft[y * W + x + o] !== undefined) soft[y * W + x + o] = 1 }
  }
  const step = [1, W, -1, -W], dirIndex = { R: 0, D: 1, L: 2, U: 3 }, pinAt = new Map()
  for (const i of items) for (const [n, q] of Object.entries(i.s.pins)) { const k = cell(i.x + q.x, i.y + q.y); pinAt.set(k, { net: ctx.net[`${i.p.ref}.${n}`] ?? '', dir: dirIndex[q.dir], done: !!q.done }); }
  const jobs = c.nets.filter((n) => !ctx.minus.has(n.name) && !ctx.plus.has(n.name)).map((n) => ({ name: n.name, pins: n.pins.map((q) => { const [r, x] = q.split('.'), i = items.find((z) => z.p.ref === r), s = i.s.pins[x]; return cell(i.x + s.x, i.y + s.y) }) }))
  const length = (j) => { const xs = j.pins.map((k) => k % W), ys = j.pins.map((k) => Math.floor(k / W)); return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) }
  jobs.sort((a, b) => length(a) - length(b))
  for (let attempt = 0; attempt < 8; attempt++) {
    // use[cell] = { h, v, node }: which net runs across, down, or turns there
    const useH = new Map(), useV = new Map(), node = new Map(), wires = []
    let failed = null, crossings = 0, bends = 0, total = 0
    for (const j of jobs) {
      const tree = new Set([j.pins[0]]), left = new Set(j.pins.slice(1))
      while (left.size) {
        const dist = new Map(), from = new Map(), heap = [], push = (d, s) => { heap.push([d, s]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
        const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = 2 * i + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[i][0] <= heap[m][0]) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } } return t }
        for (const t of tree) for (let d = 0; d < 4; d++) { const p = pinAt.get(t); if (p && p.dir !== d) continue; const s = t * 4 + d; dist.set(s, 0); push(0, s) }
        let goal = null
        while (heap.length) {
          const [d, s] = pop(); if (d > dist.get(s)) continue
          const k = s >> 2, dir = s & 3
          if (left.has(k) && from.has(s)) { goal = s; break }
          for (let nd = 0; nd < 4; nd++) {
            if (nd === (dir + 2) % 4 || (!from.has(s) && nd !== dir)) continue
            // A crossing must be straight, so no turning on a cell another net uses
            const other = (useH.get(k) && useH.get(k) !== j.name) || (useV.get(k) && useV.get(k) !== j.name)
            if (nd !== dir && other) continue
            const n = k + step[nd]; if (n < 0 || n >= W * H || (nd % 2 === 0 && Math.floor(n / W) !== Math.floor(k / W))) continue
            const p = pinAt.get(n)
            if (p) { if (p.net !== j.name || p.dir !== (nd + 2) % 4 || !left.has(n)) continue } else if (blocked[n]) continue
            if (tree.has(n)) continue
            const same = nd % 2 ? useV : useH, across = nd % 2 ? useH : useV; if (same.has(n) || node.has(n)) continue
            let w = 1 + (nd !== dir ? 7 : 0) + (across.has(n) ? 14 : 0) + (soft[n] ? 1.5 : 0)
            for (const o of nd % 2 ? [1, -1] : [W, -W]) if (same.has(n + o) && same.get(n + o) !== j.name) w += 2
            const ns = n * 4 + nd; if (d + w < (dist.get(ns) ?? Infinity)) { dist.set(ns, d + w); from.set(ns, s); push(d + w, ns) }
          }
        }
        if (goal === null) { failed = j; break }
        const path = []; for (let s = goal; s !== undefined; s = from.get(s)) path.unshift(s >> 2)
        left.delete(path.at(-1)); total += path.length
        const corner = [path[0]]
        for (let i = 1; i < path.length; i++) { const v = Math.abs(path[i] - path[i - 1]) === W, m = v ? useV : useH; for (const k of [path[i - 1], path[i]]) m.set(k, j.name); if (i > 1 && path[i] - path[i - 1] !== path[i - 1] - path[i - 2]) { corner.push(path[i - 1]); node.set(path[i - 1], j.name); bends++ } }
        corner.push(path.at(-1)); node.set(path[0], j.name); node.set(path.at(-1), j.name)
        for (const k of path) { tree.add(k); if (useH.has(k) && useV.has(k) && useH.get(k) !== useV.get(k)) crossings++ }
        wires.push(corner.map((k) => [x0 + (k % W) * G, y0 + Math.floor(k / W) * G]))
      }
      if (failed) break
    }
    if (!failed) return { wires, crossings, bends, total }
    jobs.splice(jobs.indexOf(failed), 1); jobs.unshift(failed)
  }
  return null
}

const onSegment = (p, a, b) => Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]) && (a[0] === b[0] || a[1] === b[1])
/** Reads the drawing back: wires join only at ends and pins, equal supply symbols are one net. Returns the nets that differ from the circuit. */
export function readBack(c, d) {
  const pts = [...d.pins.map((p) => ({ id: p.id, at: [p.x, p.y] })), ...d.marks.map((m) => ({ mark: m.net, at: [m.x, m.y] }))], W = d.wires, up = Array.from({ length: W.length + pts.length }, (_, i) => i), find = (i) => (up[i] === i ? i : (up[i] = find(up[i]))), join = (a, b) => { up[find(a)] = find(b) }
  const touching = (p) => W.flatMap((w, i) => (w.slice(1).some((q, k) => onSegment(p, w[k], q)) ? [i] : []))
  W.forEach((w, i) => { for (const e of [w[0], w.at(-1)]) for (const k of touching(e)) join(i, k) })
  pts.forEach((p, i) => { for (const k of touching(p.at)) join(W.length + i, k); pts.forEach((q, k) => { if ((p.at[0] === q.at[0] && p.at[1] === q.at[1]) || (p.mark && p.mark === q.mark)) join(W.length + i, W.length + k) }) })
  const used = new Set(c.nets.flatMap((n) => n.pins)), islands = {}
  pts.forEach((p, i) => { if (p.id && used.has(p.id)) (islands[find(W.length + i)] ??= []).push(p.id) })
  const key = (a) => [...a].sort().join(' '), have = new Set(Object.values(islands).map(key))
  return c.nets.filter((n) => !have.has(key(n.pins))).map((n) => n.name)
}
/** Counts texts that touch other texts, symbols or wires. */
export function clutter(d) {
  let n = 0; const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
  d.texts.forEach((t, i) => {
    for (let k = 0; k < i; k++) if (hit(t.r, d.texts[k].r)) n++
    for (const b of d.bodies) if (b.ref !== t.ref && hit(t.r, b.r)) n++
    for (const w of d.routed) if (w.slice(1).some((q, k) => hit(t.r, [Math.min(q[0], w[k][0]) - 1, Math.min(q[1], w[k][1]) - 1, Math.max(q[0], w[k][0]) + 1, Math.max(q[1], w[k][1]) + 1]))) n++
  })
  d.bodies.forEach((a, i) => { for (let k = 0; k < i; k++) if (d.bodies[k].ref !== a.ref && hit(a.r, d.bodies[k].r)) n++ })
  return n
}

export function drawSchematic(c, seeds = c.parts.length > 16 ? 5 : c.parts.length > 11 ? 7 : 10) {
  const ctx = context(c); let best = null
  for (let s = 0; s < seeds; s++) {
    const a = arrange(c, ctx, 101 + s * 37), r = route(c, ctx, a.items); if (!r) continue
    const move = (i, [x, y]) => [i.x + x, i.y + y], rect = (i, q) => [i.x + q[0], i.y + q[1], i.x + q[2], i.y + q[3]]
    const d = {
      items: a.items, routed: r.wires, wires: [...r.wires, ...a.items.flatMap((i) => i.s.wires.map((w) => w.map((q) => move(i, q))))],
      pins: a.items.flatMap((i) => Object.entries(i.s.pins).map(([n, q]) => ({ id: `${i.p.ref}.${n}`, x: i.x + q.x, y: i.y + q.y }))), marks: a.items.flatMap((i) => i.s.marks.map((m) => ({ net: m.net, x: i.x + m.x, y: i.y + m.y }))),
      texts: a.items.flatMap((i) => i.s.texts.map((t) => ({ ref: i.p.ref, r: rect(i, t) }))), bodies: a.items.flatMap((i) => i.s.rects.map((t) => ({ ref: i.p.ref, r: rect(i, t) }))),
    }
    const wrong = readBack(c, d), messy = clutter(d), xs = d.bodies.flatMap((b) => [b.r[0], b.r[2]]), ys = d.bodies.flatMap((b) => [b.r[1], b.r[3]])
    const score = wrong.length * 1e6 + messy * 400 + r.crossings * 45 + r.bends * 9 + r.total + ((Math.max(...xs) - Math.min(...xs)) + 1.3 * (Math.max(...ys) - Math.min(...ys))) * 0.08 + a.items.reduce((q, i) => q + i.s.penalty, 0) * 0.5
    if (!best || score < best.score) best = { ...d, score, wrong, messy, crossings: r.crossings, bends: r.bends }
  }
  if (!best) return { wrong: c.nets.map((n) => n.name), messy: 0, svg: '' }
  return { ...best, svg: sheet(c, ctx, best) }
}

function sheet(c, ctx, d) {
  const g = pen(), all = [...d.bodies, ...d.texts].map((b) => b.r), pts = d.wires.flat(), min = (k, l) => Math.min(...all.map((r) => r[k]), ...pts.map((p) => p[k])), max = (k) => Math.max(...all.map((r) => r[k + 2]), ...pts.map((p) => p[k]))
  const M = 40, x0 = min(0), y0 = min(1), x1 = max(0), y1 = max(1), W = Math.max(900, x1 - x0 + 2 * M), dx = Math.round((W - (x1 - x0)) / 2 - x0), top = ctx.iso ? 112 : 92, dy = Math.round(top - y0), foot = y1 + dy + 46
  g.text(c.title, M, 48, { size: 26, bold: true })
  const body = []
  if (ctx.iso) {
    const o = d.items.filter((i) => i.p.type === 'optocoupler').sort((a, b) => a.y - b.y), x = o[0].x, stops = [y0 - 14, ...o.flatMap((i) => [i.y - 72, i.y + 72]), y1 + 14]
    for (let i = 0; i < stops.length; i += 2) if (stops[i + 1] - stops[i] > 8) body.push(`<line x1="${x}" y1="${stops[i]}" x2="${x}" y2="${stops[i + 1]}" stroke="#111" stroke-width="1.5" stroke-dasharray="7 6"/>`)
    const name = (h) => d.items.filter((i) => i.side === h).map((i) => i.p.ref).join(', ')
    g.text(`SISI ${name(-1)}`, M, 78, { size: 15, color: '#555' }); g.text(`SISI ${name(1)}`, W - M, 78, { size: 15, anchor: 'end', color: '#555' }); g.text('batas isolasi', x + dx, 78, { size: 13, anchor: 'middle', color: '#555' })
  }
  const wire = pen(); d.routed.forEach((w) => wire.line(w))
  // A dot marks every point where three or more branches meet
  const ends = [...d.wires.flatMap((w) => [w[0], w.at(-1)]), ...d.pins.map((p) => [p.x, p.y])], seen = new Set()
  for (const p of ends) {
    const k = p.join(); if (seen.has(k)) continue; seen.add(k)
    let n = d.pins.some((q) => q.x === p[0] && q.y === p[1]) ? 1 : 0
    for (const w of d.wires) w.slice(1).forEach((q, i) => { if (onSegment(p, w[i], q)) n += k === w[i].join() || k === q.join() ? 1 : 2 })
    if (n >= 3) wire.circle(p[0], p[1], 4, '#111')
  }
  body.push(...wire.svg, ...d.items.map((i) => `<g transform="translate(${i.x} ${i.y})">${i.s.svg.join('')}</g>`))
  // Notes on the left, title block on the right
  const two = ctx.minus.size > 1, bw = Math.min(430, W * 0.42), room = Math.floor((W - 2 * M - bw - 40) / 8.2)
  const notes = [...(two ? ['Garis tebal dan segitiga adalah dua ground berbeda. Jangan disambung.'] : ['Semua garis tebal adalah ground dan saling tersambung.']), ...(c.parts.some((p) => p.type === 'resistor') ? ['Resistor 1/4 W, 5%.'] : []), ...(c.parts.some((p) => p.type === 'optocoupler') ? ['CNY17-4: kaki 3 dan 6 tidak dipakai.'] : []), ...c.notes]
  let y = foot; for (const n of notes) for (const s of wrap(n, room)) { g.text(s, M, y, { size: 15 }); y += 21 }
  const lines = [...wrap(c.summary, Math.floor((bw - 28) / 7.7)).slice(0, 9), 'Lolos simulasi, belum dirakit'], bh = 40 + lines.length * 20 + 10, bx = W - M - bw
  g.box(bx, foot - 18, bw, bh); g.line([[bx, foot + 16], [W - M, foot + 16]]); let ts = 17; while (textWidth(c.title, ts) * 1.06 > bw - 28) ts--
  g.text(c.title, bx + 14, foot + 5, { size: ts, bold: true }); lines.forEach((s, i) => g.text(s, bx + 14, foot + 38 + i * 20, { size: 14 }))
  const Ht = Math.round(Math.max(y, foot + bh) + 20), w = Math.round(W)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${Ht}" width="${w}" height="${Ht}" font-family="Arial,Helvetica,sans-serif"><rect width="${w}" height="${Ht}" fill="#fff"/><g transform="translate(${dx} ${dy})">${body.join('')}</g>${g.svg.join('')}</svg>`
}
