// Simulates checked circuit data in ngspice and measures what the request asked for.
// Circuit JSON on stdin, result JSON on the last stdout line.
import { Simulation } from '../hardware/ngspice.mjs'
import { groups } from '../lib/circuit.ts'

let input = ''
for await (const x of process.stdin) input += x
const c = JSON.parse(input), SAMPLES = 1500
const out = (o) => process.stdout.write('\n' + JSON.stringify(o) + '\n', () => process.exit(0))
const node = (n) => 'n_' + n.toLowerCase()
const net = {}
for (const n of c.nets) for (const p of n.pins) net[p] = node(n.name)
const zero = node(c.supplies[0].minus), L = ['* generated', `V0 ${zero} 0 0`], senses = [], models = new Set()
const sense = (name, a, b) => { L.push(`VS_${name} ${a} ${b} 0`); senses.push('vs_' + name.toLowerCase()) }

// Typical values, not vendor models
const ledModel = { red: [1.8, 2], yellow: [2, 2], green: [2.1, 2], blue: [3, 3], white: [3, 3] }
const OPTO = `.subckt OPTO A K E C
DL A KI DIR
VS KI K 0
FP C B VS 0.0032
Q1 C B E QPH
RB B E 50Meg
.model DIR D(IS=1e-18 N=1.3 RS=2 CJO=25p)
.model QPH NPN(BF=500 IS=1e-14 VAF=80 CJC=8p CJE=10p TF=0.5n TR=50n)
.ends OPTO`
const T555 = `.subckt T555 G TRIG OUT RST CTRL THR DIS VCC
RA VCC CTRL 5k
RB CTRL LOW 5k
RC LOW G 5k
RR RST G 1Meg
RT TRIG G 100Meg
RH THR G 100Meg
BQ QI 0 V = V(RST,G) < 0.7 ? 0 : (V(TRIG,G) < V(LOW,G) ? 1 : (V(THR,G) > V(CTRL,G) ? 0 : (V(Q) > 0.5 ? 1 : 0)))
RQ QI Q 1k
CQ Q 0 1n
BN NQ 0 V = 1 - V(Q)
SD DIS G NQ 0 SWD
BO OS G V = V(Q) > 0.5 ? V(VCC,G) - 1.4 : 0.1
RD OS OD 1k
CD OD G 1n
EO OI G OD G 1
RO OI OUT 10
.model SWD SW(VT=0.5 VH=0.1 RON=15 ROFF=100Meg)
.ends T555`
for (const p of c.parts) {
  const r = p.ref, at = (x) => net[`${r}.${x}`] ?? `open_${r}_${x}`
  if (p.type === 'resistor') L.push(`R${r} ${at(1)} ${at(2)} ${p.value}`)
  // A fitted jumper
  if (p.link) L.push(`R${r} ${at(p.link[0])} ${at(p.link[1])} 0.1`)
  if (p.type === 'capacitor') L.push(`C${r} ${at(1)} ${at(2)} ${p.value}`)
  if (p.type === 'led') {
    const k = p.color ?? 'red', [v, n] = ledModel[k]
    sense(r, at('A'), r + '_x'); L.push(`D${r} ${r}_x ${at('K')} DL_${k}`)
    models.add(`.model DL_${k} D(IS=${(5e-3 / Math.exp(v / (n * 0.02585))).toExponential(3)} N=${n} RS=5 CJO=20p)`)
  }
  if (p.type === 'diode') { sense(r, at('A'), r + '_x'); L.push(`D${r} ${r}_x ${at('K')} D4148`); models.add('.model D4148 D(IS=2.52n N=1.752 RS=0.568 CJO=4p TT=20n BV=100)') }
  if (p.type === 'npn') { sense(r, at('C'), r + '_x'); sense(r + 'B', at('B'), r + '_b'); L.push(`Q${r} ${r}_x ${r}_b ${at('E')} QBC`); models.add('.model QBC NPN(BF=290 IS=1.8e-14 VAF=80 CJC=5p CJE=13p TF=0.6n TR=100n)') }
  if (p.type === 'optocoupler') { sense(r, at('A'), r + '_x'); sense(r + 'C', at('C'), r + '_c'); L.push(`X${r} ${r}_x ${at('K')} ${at('E')} ${r}_c OPTO`); models.add(OPTO) }
  if (p.type === 'ne555') { sense(r, r + '_o', at('OUT')); L.push(`X${r} ${at('GND')} ${at('TRIG')} ${r}_o ${at('RESET')} ${at('CTRL')} ${at('THRES')} ${at('DISCH')} ${at('VCC')} T555`); models.add(T555) }
}
// The outside world: supplies, signals and loads. A second ground is only tied loosely, as isolation would.
c.supplies.forEach((q, i) => {
  L.push(`VSUP${i} sup${i} ${node(q.minus)} PWL(0 0 20u ${q.volts})`, `RSUP${i} sup${i} ${node(q.plus)} 0.05`); senses.push('vsup' + i)
  if (node(q.minus) !== zero) L.push(`RISO${i} ${node(q.minus)} 0 10Meg`)
})
const signals = c.signals.map((q, i) => ({ ...q, T: q.hz ? 1 / q.hz : 0.02 * 2 ** i }))
signals.forEach((q, i) => L.push(`VSIG${i} sg${i} ${node(q.minus)} PULSE(${q.low} ${q.high} ${q.T / 2} 1u 1u ${q.T / 2} ${q.T})`, `RSIG${i} sg${i} ${node(q.net)} 100`))
c.loads.forEach((q, i) => L.push(`RLOAD${i} ${node(q.from)} ${node(q.to)} ${q.ohms}`))
const hz = c.expect.filter((x) => x.unit === 'Hz')
const end = Math.min(120, Math.max(0.05, ...signals.map((q) => q.T * 4), ...hz.map((x) => 10 / x.min)))
const fastest = Math.min(end, ...signals.map((q) => q.T), ...hz.map((x) => 1 / x.max))
const step = Math.max(end / 60000, Math.min(end / 3000, fastest / 60))
L.push(...models, `.save ${[...new Set(Object.values(net))].map((n) => `v(${n})`).join(' ')} ${senses.map((n) => `i(${n})`).join(' ')}`,
  '.options method=gear reltol=0.003', `.tran ${step} ${end} 0 ${step} uic`, '.end')

const sim = new Simulation()
await sim.start()
sim.setNetList(L.join('\n'))
let raw = null
try { raw = await sim.runSim() } catch { /* reported below */ }
const d = {}
for (const x of raw?.data ?? []) d[x.name.toLowerCase().replace(/^[vi]\((.*)\)$/, '$1').replace(/#branch$/, '')] = x.values
const t = d.time
if (!t || t.length < 50 || t[t.length - 1] < end * 0.98) out({ error: 'The simulation did not finish. Look for floating or shorted nodes.' })
else {
  const parts = Object.fromEntries(c.parts.map((p) => [p.ref, p])), V = (q) => d[net[q]], S = (n) => d['vs_' + n.toLowerCase()]
  const amps = (r) => { const p = parts[r]; if (p.type !== 'resistor') return S(r); const a = V(r + '.1'), b = V(r + '.2'); return Array.from(a, (x, i) => Math.abs(x - b[i]) / p.value) }
  const mA = (r) => Array.from(amps(r), (v) => v * 1e3)
  // Voltages are measured against the minus of the supply on the same side
  const { group } = groups(c), base = (n) => d[node((c.supplies.find((q) => group(q.minus) === group(n)) ?? c.supplies[0]).minus)]
  const volts = (n) => { const a = d[node(n)], b = base(n); return Array.from(a, (x, i) => x - b[i]) }
  const peak = (a) => { let m = 0; for (let i = 0; i < a.length; i++) if (t[i] > 1e-4 && Math.abs(a[i]) > m) m = Math.abs(a[i]); return m }
  const above = (a, b) => { let m = 0; for (let i = 0; i < t.length; i++) if (t[i] > 1e-4 && a[i] - b[i] > m) m = a[i] - b[i]; return m }
  const mean = (f) => { let e = 0; for (let i = 1; i < t.length; i++) e += f(i) * (t[i] - t[i - 1]); return e / t[t.length - 1] }
  const limits = [], over = (r, what, v, max, unit) => { if (v > max) limits.push(`${r}: ${what} is ${+v.toPrecision(3)} ${unit}, the limit is ${max} ${unit}.`) }
  for (const p of c.parts) {
    const r = p.ref
    if (p.type === 'resistor') { const i = amps(r); over(r, 'average power', mean((k) => i[k] ** 2 * p.value) * 1e3, 200, 'mW') }
    if (p.type === 'led') over(r, 'peak current', peak(mA(r)), 20, 'mA')
    if (p.type === 'diode') over(r, 'peak current', peak(mA(r)), 150, 'mA')
    if (p.type === 'npn') {
      const a = V(r + '.C'), b = V(r + '.E'), i = amps(r)
      over(r, 'collector current', peak(mA(r)), 80, 'mA'); over(r, 'base current', peak(S(r + 'B')) * 1e3, 10, 'mA'); over(r, 'average power', mean((k) => Math.abs((a[k] - b[k]) * i[k])) * 1e3, 300, 'mW')
      over(r, 'reverse base voltage', above(b, V(r + '.B')), 5, 'V')
    }
    if (p.type === 'optocoupler') { over(r, 'LED current', peak(mA(r)), 40, 'mA'); over(r, 'output current', peak(S(r + 'C')) * 1e3, 50, 'mA') }
    if (p.type === 'ne555') over(r, 'output current', peak(mA(r)), 100, 'mA')
    if (p.type === 'capacitor' && p.value >= 0.99e-6) over(r, 'reverse voltage on an electrolytic', above(V(r + '.2'), V(r + '.1')), 0.5, 'V')
    if (p.type === 'led' || p.type === 'optocoupler') over(r, 'reverse LED voltage', above(V(r + '.K'), V(r + '.A')), 5, 'V')
  }
  c.supplies.forEach((q, i) => over(q.plus, 'supply current', peak(d['vsup' + i]) * 1e3, q.max_ma ?? 300, 'mA'))

  const pick = (a) => { const o = []; let i = 0; for (let j = 0; j < SAMPLES; j++) { while (i < t.length - 1 && t[i + 1] <= (j / SAMPLES) * end) i++; o.push(+a[i].toFixed(3)) } return o }
  const checks = c.expect.map((x) => {
    const a = parts[x.target] ? mA(x.target) : volts(x.target)
    let low = Infinity, high = -Infinity
    const take = (v) => { if (v < low) low = v; if (v > high) high = v }
    if (x.unit === 'Hz') {
      const from = end * 0.25, edges = []
      for (let i = 0; i < t.length; i++) if (t[i] > from) take(a[i])
      const swing = high - low, up = low + swing * 0.6, down = low + swing * 0.4
      let on = true
      for (let i = 0; i < t.length; i++) if (t[i] > from) { if (!on && a[i] > up) { on = true; edges.push(t[i]) } else if (on && a[i] < down) on = false }
      const f = swing > 0.5 && edges.length > 2 ? (edges.length - 1) / (edges.at(-1) - edges[0]) : 0
      return { ...x, pass: f >= x.min && f <= x.max, low: f, high: f }
    }
    // State checks skip the first period and use samples where every on/off input has settled
    const when = x.when ?? [], named = when.map((w) => ({ ...w, q: signals.find((z) => z.name === w.signal) }))
    const inputs = when.length ? signals.filter((q) => !q.hz || named.some((w) => w.q === q)) : [], shortest = Math.min(...inputs.map((q) => q.T)), longest = Math.max(...inputs.map((q) => q.T))
    for (let i = 0; i < t.length; i++) {
      if (!when.length) { if (t[i] < end * 0.5) continue }
      else if (t[i] < longest || inputs.some((q) => { const p = t[i] % (q.T / 2); return p < 0.33 * shortest || p > q.T / 2 - 0.005 * shortest }) || named.some((w) => ((t[i] / w.q.T) % 1 >= 0.5) !== (w.level === 'high'))) continue
      take(a[i])
    }
    // For something that oscillates by itself, "phase" picks its high or low level and ignores the edges
    if (x.phase) {
      const v = pick(a).slice(SAMPLES / 2).sort((p, q) => p - q), at = (f) => v[Math.floor(f * (v.length - 1))], mid = (at(0.02) + at(0.98)) / 2, part = v.filter((y) => (x.phase === 'high' ? y >= mid : y <= mid))
      low = part[Math.floor(part.length * 0.1)]; high = part[Math.floor((part.length - 1) * 0.9)]
    }
    // Leakage and rounding are not faults
    const slack = x.unit === 'mA' ? 0.02 : 0.01
    return { ...x, pass: low >= x.min - slack && high <= x.max + slack, low, high }
  })
  const show = [...new Set([...c.signals.map((q) => q.net), ...c.expect.filter((x) => !parts[x.target]).map((x) => x.target)])].slice(0, 5)
  out({
    end, limits, checks: checks.map((x) => ({ ...x, low: +x.low.toPrecision(4), high: +x.high.toPrecision(4) })),
    traces: [...show.map((n) => ({ name: n, unit: 'V', data: pick(volts(n)) })), ...c.parts.filter((p) => p.type === 'led').map((p) => ({ name: p.ref, unit: 'mA', data: pick(mA(p.ref)) }))],
  })
}
