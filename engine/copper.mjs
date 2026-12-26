// Independent copper check: rebuilds connectivity from the copper shapes alone and compares it with the circuit.
import { groups, isolated, pinsOf } from '../lib/circuit.ts'

export function checkCopper(c, json) {
  const { net, group } = groups(c), iso = isolated(c), of = (t) => json.filter((e) => e.type === t)
  const comp = Object.fromEntries(of('source_component').map((e) => [e.source_component_id, e.name]))
  const port = Object.fromEntries(of('source_port').map((e) => [e.source_port_id, [comp[e.source_component_id], e.pin_number]]))
  const pad = Object.fromEntries(of('pcb_port').map((e) => [e.pcb_port_id, port[e.source_port_id]]))
  const pinName = ([r, n]) => `${r}.${pinsOf(c.parts.find((p) => p.ref === r))[n - 1]}`
  // Every shape is a set of rounded segments [a, b, width]. Rectangles use their outline and diagonals.
  const shapes = [], add = (layer, segs, pin, via) => shapes.push({ layer, segs, pin, via })
  const dot = (e, d) => [[[e.x, e.y], [e.x, e.y], d]]
  for (const e of of('pcb_plated_hole')) {
    const w = e.rect_pad_width ?? e.outer_width ?? e.outer_diameter, h = e.rect_pad_height ?? e.outer_height ?? e.outer_diameter, t = ((e.rect_ccw_rotation ?? e.ccw_rotation ?? 0) * Math.PI) / 180
    const at = (x, y) => [e.x + x * Math.cos(t) - y * Math.sin(t), e.y + x * Math.sin(t) + y * Math.cos(t)], m = Math.min(w, h)
    let segs = [[at(-(w - m) / 2, -(h - m) / 2), at((w - m) / 2, (h - m) / 2), m]]
    if (e.rect_pad_width) { const k = [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)]; segs = [...k.map((p, i) => [p, k[(i + 1) % 4], 0]), [k[0], k[2], 0], [k[1], k[3], 0]] }
    add('*', segs, pad[e.pcb_port_id] && pinName(pad[e.pcb_port_id]))
  }
  // Surface pads exist on one side only
  for (const e of of('pcb_smtpad')) { const w = e.width, h = e.height, t = ((e.ccw_rotation ?? 0) * Math.PI) / 180, at = (x, y) => [e.x + x * Math.cos(t) - y * Math.sin(t), e.y + x * Math.sin(t) + y * Math.cos(t)], k = [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)]; add(e.layer, [...k.map((p, i) => [p, k[(i + 1) % 4], 0]), [k[0], k[2], 0], [k[1], k[3], 0]], pinName(pad[e.pcb_port_id])) }
  for (const e of of('pcb_via')) add('*', dot(e, e.outer_diameter), undefined, [e.x, e.y])
  for (const e of of('pcb_trace')) for (let i = 1; i < e.route.length; i++) {
    const a = e.route[i - 1], b = e.route[i]
    if (a.route_type === 'wire' && b.route_type === 'wire' && a.layer === b.layer) add(a.layer, [[[a.x, a.y], [b.x, b.y], a.width]])
  }
  const toSegment = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = x * x + y * y, u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l)) : 0; return Math.hypot(p[0] - a[0] - u * x, p[1] - a[1] - u * y) }
  const turnOf = (a, b, z) => Math.sign((b[0] - a[0]) * (z[1] - a[1]) - (b[1] - a[1]) * (z[0] - a[0]))
  const between = ([a, b, w], [p, q, v]) => {
    const crosses = turnOf(a, b, p) * turnOf(a, b, q) < 0 && turnOf(p, q, a) * turnOf(p, q, b) < 0
    return (crosses ? 0 : Math.min(toSegment(a, p, q), toSegment(b, p, q), toSegment(p, a, b), toSegment(q, a, b))) - (w + v) / 2
  }
  const distance = (x, y) => { let m = Infinity; for (const p of x.segs) for (const q of y.segs) m = Math.min(m, between(p, q)); return m }
  const sameLayer = (p, q) => p.layer === '*' || q.layer === '*' || p.layer === q.layer
  const up = shapes.map((_, i) => i), find = (i) => (up[i] === i ? i : (up[i] = find(up[i])))
  for (let i = 0; i < shapes.length; i++) for (let k = 0; k < i; k++) if (sameLayer(shapes[i], shapes[k]) && distance(shapes[i], shapes[k]) < 0.001) up[find(i)] = find(k)

  // Ground areas: outline edges count as copper edges, and a shape inside an area touches it
  const ring = (v) => v.vertices.map((p, i, all) => [[p.x, p.y], [all[(i + 1) % all.length].x, all[(i + 1) % all.length].y], 0])
  const inside = ([x, y], segs) => { let k = false; for (const [a, b] of segs) if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) k = !k; return k }
  const areas = of('pcb_copper_pour').map((e) => ({ layer: e.layer, segs: [e.brep_shape.outer_ring, ...e.brep_shape.inner_rings].flatMap(ring) }))
  const areaGap = areas.map((A) => shapes.map((s) => (!sameLayer(s, A) ? Infinity : inside(s.segs[0][0], A.segs) ? -1 : distance(s, A))))
  const areaNets = areas.map((_, k) => new Set(shapes.flatMap((s, i) => (areaGap[k][i] < 0.001 ? [find(i)] : []))))

  const islands = {}, netOf = {}
  shapes.forEach((x, i) => { if (x.pin && net[x.pin]) { (islands[find(i)] ??= []).push(x.pin); netOf[find(i)] = net[x.pin] } })
  const key = (a) => [...a].sort().join(' '), have = new Set(Object.values(islands).map(key))
  const broken = c.nets.filter((n) => !have.has(key(n.pins))).map((n) => n.name)
  let gap = 9, barrier = 9
  for (let i = 0; i < shapes.length; i++) for (let k = 0; k < i; k++) if (find(i) !== find(k) && sameLayer(shapes[i], shapes[k])) {
    const g = distance(shapes[i], shapes[k]), a = netOf[find(i)], b = netOf[find(k)]
    if (g < gap) gap = g
    if (iso && a && b && group(a) !== group(b) && g < barrier) barrier = g
  }
  // An area may touch one net only, and that net must be a supply minus
  areas.forEach((A, k) => {
    const touched = [...areaNets[k]].map((i) => netOf[i] ?? '?')
    if (touched.length !== 1 || !c.supplies.some((s) => s.minus === touched[0])) broken.push(`${touched.join(' + ') || 'nothing'} (ground area)`)
    shapes.forEach((_, i) => { const g = areaGap[k][i], n = netOf[find(i)]; if (n === touched[0] || g === Infinity) return; if (g < gap) gap = g; if (iso && n && group(n) !== group(touched[0]) && g < barrier) barrier = g })
    areas.slice(0, k).forEach((B) => { if (B.layer !== A.layer) return; const g = distance(A, B); if (g < gap) gap = g; if (iso && g < barrier) barrier = g })
  })
  // The net index lets the editor hide copper that belongs to a moved part
  const netAt = (i) => c.nets.findIndex((n) => n.name === netOf[find(i)]), vias = shapes.flatMap((x, i) => (x.via ? [[...x.via, netAt(i)]] : []))
  const wires = shapes.map((x, i) => ({ ...x, net: netAt(i) })).filter((x) => x.layer !== '*').map((x) => ({ net: x.net, a: x.segs[0][0], b: x.segs[0][1], width: x.segs[0][2], layer: x.layer }))
  return { broken, gap: +gap.toFixed(3), barrier: iso ? +barrier.toFixed(2) : null, wires, vias }
}
