// Independent schematic check: follows the drawn wires and labels and compares them with the circuit.
import { pinsOf } from '../lib/circuit.ts'

export function checkSchematic(c, json) {
  const of = (t) => json.filter((e) => e.type === t), comp = Object.fromEntries(of('source_component').map((e) => [e.source_component_id, e.name]))
  const pin = Object.fromEntries(of('source_port').map((e) => [e.source_port_id, [comp[e.source_component_id], e.pin_number]])), netName = Object.fromEntries(of('source_net').map((e) => [e.source_net_id, e.name]))
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 0.02
  const onEdge = (p, e) => { const x = e.to.x - e.from.x, y = e.to.y - e.from.y, l = x * x + y * y, u = l ? Math.max(0, Math.min(1, ((p.x - e.from.x) * x + (p.y - e.from.y) * y) / l)) : 0; return near(p, { x: e.from.x + u * x, y: e.from.y + u * y }) }
  const traces = of('schematic_trace').map((e) => e.edges), labels = of('schematic_net_label').map((e) => ({ at: e.anchor_position ?? e.center, name: netName[e.source_net_id] ?? e.text }))
  // Short stubs carry the net name as text beside the wire
  for (const e of of('schematic_text')) if (e.source_trace_id && Object.values(netName).includes(e.text)) {
    const i = of('schematic_trace').findIndex((t) => t.source_trace_id === e.source_trace_id && t.edges.some((x) => onEdge(e.position, x)))
    if (i >= 0) labels.push({ at: e.position, name: e.text })
  }
  const ports = of('schematic_port').filter((e) => pin[e.source_port_id]?.[1]).map((e) => { const [r, n] = pin[e.source_port_id], p = c.parts.find((z) => z.ref === r); return { at: e.center, name: `${r}.${pinsOf(p)[n - 1]}` } })
  const n = traces.length, up = Array.from({ length: n + labels.length + ports.length }, (_, i) => i), find = (i) => (up[i] === i ? i : (up[i] = find(up[i]))), join = (a, b) => { up[find(a)] = find(b) }
  const touching = (p) => traces.flatMap((t, i) => (t.some((e) => onEdge(p, e)) ? [i] : []))
  // Wires join where an end meets another wire. Plain crossings stay separate.
  traces.forEach((t, i) => { const ends = t.flatMap((e) => [e.from, e.to]).filter((p, _, all) => all.filter((q) => near(p, q)).length === 1); for (const p of ends) for (const k of touching(p)) join(i, k) })
  for (const j of of('schematic_trace').flatMap((e) => e.junctions ?? [])) { const t = touching(j); for (const k of t) join(k, t[0]) }
  labels.forEach((l, i) => { for (const k of touching(l.at)) join(n + i, k); labels.forEach((m, k) => { if (m.name === l.name) join(n + i, n + k) }) })
  ports.forEach((p, i) => { const k = n + labels.length + i; for (const t of touching(p.at)) join(k, t); labels.forEach((l, m) => { if (near(l.at, p.at)) join(k, n + m) }); ports.forEach((q, m) => { if (near(p.at, q.at)) join(k, n + labels.length + m) }) })
  const used = new Set(c.nets.flatMap((x) => x.pins)), islands = {}
  ports.forEach((p, i) => { if (used.has(p.name)) (islands[find(n + labels.length + i)] ??= []).push(p.name) })
  const key = (a) => [...a].sort().join(' '), have = new Set(Object.values(islands).map(key))
  return c.nets.filter((x) => !have.has(key(x.pins))).map((x) => x.name)
}
