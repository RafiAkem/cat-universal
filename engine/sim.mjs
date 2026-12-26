// Simulates checked circuit data in ngspice and measures what the request asked for.
// Circuit JSON on stdin, with an optional "hold" for inputs kept high or low. Result JSON on the last stdout line.
// "node engine/sim.mjs tolerance [runs]" repeats the measurement with parts that differ from their printed values.
import { Simulation } from '../hardware/ngspice.mjs'
import { groups, inputsOf, isOpto } from '../lib/circuit.ts'

let input = ''
for await (const x of process.stdin) input += x
const { hold = {}, ...circuit } = JSON.parse(input), SAMPLES = 1500, LIVE = 300
const out = (o) => process.stdout.write('\n' + JSON.stringify(o) + '\n', () => process.exit(0))
const node = (n) => 'n_' + n.toLowerCase()

// Typical values, not vendor models
const ledModel = { red: [1.8, 2], yellow: [2, 2], green: [2.1, 2], blue: [3, 3], white: [3, 3] }
// The gain gives a transfer ratio of about 160%, the least a CNY17-4 may have
const opto = (name, gain = 0.0032) => `.subckt ${name} A K E C
DL A KI DIR
VS KI K 0
FP C B VS ${gain}
Q1 C B E QPH
RB B E 50Meg
.model DIR D(IS=1e-18 N=1.3 RS=2 CJO=25p)
.model QPH NPN(BF=500 IS=1e-14 VAF=80 CJC=8p CJE=10p TF=0.5n TR=50n)
.ends ${name}`
const t555 = (name, top = 5000) => `.subckt ${name} G TRIG OUT RST CTRL THR DIS VCC
RA VCC CTRL ${top}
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
* Its own use, about 3 mA at 5 V, plus whatever it drives, comes from the supply
BI VCC G I = 0.0006 * V(VCC,G) + (V(OI,OUT) > 0 ? V(OI,OUT) / 10 : 0)
.model SWD SW(VT=0.5 VH=0.1 RON=15 ROFF=100Meg)
.ends ${name}`
// Its ground is called G: ngspice takes the name GND for the common ground, which would undo the isolation
const n137 = (name, on = 0.003) => `.subckt ${name} A K G VO VE VCC
DL A KI DIR
VS KI K 0
BX X 0 V = 1/(1+exp(-(I(VS)-${on})/0.0002))
RX X Y 1k
CX Y 0 50p
SO VO G Y 0 SWO
RVE VE VCC 20k
RVC VCC G 700
.model DIR D(IS=1e-17 N=1.6 RS=3)
.model SWO SW(VT=0.5 VH=0.05 RON=25 ROFF=10Meg)
.ends ${name}`
// Drops out about 1.7 V above its output. What it delivers comes from the input.
const l7805 = (name, v = 5) => `.subckt ${name} O G I
BO X G V = V(I,G) > ${v + 1.7} ? ${v} : (V(I,G) > 1.7 ? V(I,G) - 1.7 : 0)
RX X Y 1k
CX Y G 1n
EO Z G Y G 1
RO Z O 0.4
BI I G I = 0.003 * (V(I,G) > 3 ? 1 : V(I,G) / 3) + (V(Z,O) > 0 ? V(Z,O) / 0.4 : 0)
.ends ${name}`
// One amplifier of an LM358: 1 MHz, 0.5 V/us, output from about 0 V to 1.5 V below the supply
const half = (name, offset = 0) => `.subckt ${name} O N P G VCC
* With both inputs near the supply a real one no longer compares them, and its output drops
BA 0 Y I = min(V(P,G), V(N,G)) > V(VCC,G) - 1.2 ? -5e-4 : 5e-4 * tanh(6.28e-3 * (V(P,N) + ${offset}) / 5e-4)
RY Y 0 16Meg
CY Y 0 1n
* Y may only drift a little past what the output can reach, so it recovers quickly
BC Y 0 I = 2e-3 * (max(V(Y) - V(VCC,G) + 1.5, 0) + min(V(Y), 0))
RP P G 50Meg
RN N G 50Meg
BO X G V = min(max(V(Y), 0.005), max(V(VCC,G) - 1.5, 0.005))
RO X O 40
BI VCC G I = 0.00035 + (V(X,O) > 0 ? V(X,O) / 40 : 0)
.ends ${name}`
const straight = { diode: 'IS=2.52n N=1.752 RS=0.568 CJO=4p TT=20n BV=100', schottky: 'IS=31.7u N=1.373 RS=0.051 CJO=110p BV=40', rectifier: 'IS=7.02n N=1.806 RS=0.034 CJO=10p TT=4u BV=1000' }
/** The netlist. Parts may carry their own vf, gain, transfer and divider; without them they are typical. */
function build(c) {
  const net = {}
  for (const n of c.nets) for (const p of n.pins) net[p] = node(n.name)
  const zero = node(c.supplies[0].minus), L = ['* generated', `V0 ${zero} 0 0`], senses = [], models = []
  const sense = (name, a, b) => { L.push(`VS_${name} ${a} ${b} 0`); senses.push('vs_' + name.toLowerCase()) }
  for (const p of c.parts) {
    const r = p.ref, at = (x) => net[`${r}.${x}`] ?? `open_${r}_${x}`
    if (p.type === 'resistor') L.push(`R${r} ${at(1)} ${at(2)} ${p.value}`)
    // A fitted jumper
    if (p.link) L.push(`R${r} ${at(p.link[0])} ${at(p.link[1])} 0.1`)
    if (p.type === 'capacitor') L.push(`C${r} ${at(1)} ${at(2)} ${p.value}`)
    if (p.type === 'led') {
      const [v0, n] = ledModel[p.color ?? 'red'], v = v0 + (p.vf ?? 0)
      sense(r, at('A'), r + '_x'); L.push(`D${r} ${r}_x ${at('K')} DL_${r}`)
      models.push(`.model DL_${r} D(IS=${(5e-3 / Math.exp(v / (n * 0.02585))).toExponential(3)} N=${n} RS=5 CJO=20p)`)
    }
    if (straight[p.type]) { sense(r, at('A'), r + '_x'); L.push(`D${r} ${r}_x ${at('K')} DM_${r}`); models.push(`.model DM_${r} D(${straight[p.type]})`) }
    // Counted from K to A, the way a zener works
    if (p.type === 'zener') { sense(r, at('K'), r + '_x'); L.push(`D${r} ${at('A')} ${r}_x DZ_${r}`); models.push(`.model DZ_${r} D(IS=1e-14 N=1.1 RS=8 CJO=80p BV=${p.value} IBV=5m NBV=2)`) }
    if (p.type === 'pnp') { sense(r, r + '_x', at('C')); sense(r + 'B', r + '_b', at('B')); L.push(`Q${r} ${r}_x ${r}_b ${at('E')} QBC_${r}`); models.push(`.model QBC_${r} PNP(BF=${p.gain ?? 290} IS=1.8e-14 VAF=50 CJC=7p CJE=13p TF=0.6n TR=100n)`) }
    if (p.type === 'nmos') { sense(r, at('D'), r + '_x'); L.push(`M${r} ${r}_x ${at('G')} ${at('S')} ${at('S')} MN_${r} L=100u W=100u`, `CG${r} ${at('G')} ${at('S')} 40p`, `RG${r} ${at('G')} ${at('S')} 1G`); models.push(`.model MN_${r} NMOS(LEVEL=1 VTO=${p.threshold ?? 2} KP=0.25 LAMBDA=0.01 RS=0.5 RD=0.5)`) }
    if (p.type === 'regulator') { sense(r, r + '_o', at('OUT')); L.push(`X${r} ${r}_o ${at('GND')} ${at('IN')} L05_${r}`); models.push(l7805('L05_' + r, p.output)) }
    if (p.type === 'opamp') { sense(r, r + '_o', at('OUT1')); sense(r + 'B', r + '_p', at('OUT2')); L.push(`X${r}1 ${r}_o ${at('INN1')} ${at('INP1')} ${at('GND')} ${at('VCC')} AMP_${r}`, `X${r}2 ${r}_p ${at('INN2')} ${at('INP2')} ${at('GND')} ${at('VCC')} AMP_${r}`); models.push(half('AMP_' + r, p.offset)) }
    if (p.type === 'fastopto') { sense(r, at('A'), r + '_x'); sense(r + 'C', at('VO'), r + '_c'); L.push(`X${r} ${r}_x ${at('K')} ${at('GND')} ${r}_c ${at('VE')} ${at('VCC')} N137_${r}`); models.push(n137('N137_' + r, p.on)) }
    if (p.type === 'ft232') {
      // Only the serial side and the power: USB traffic cannot be simulated here. Outputs are weak, as in the data sheet.
      const g = at('GND'), io = at('VCCIO'), used = (x) => net[`${r}.${x}`], ohm = p.drive ?? 330, push = (x, on) => L.push(`B${r}${x} ${r}_${x} ${g} V = ${on} ? V(${io},${g}) : 0`, `R${r}${x} ${x === 'TXD' ? r + '_o' : r + '_' + x} ${x === 'TXD' ? r + '_TXD' : at(x)} ${x.startsWith('CBUS') ? 70 : ohm}`)
      sense(r, r + '_o', at('TXD')); sense(r + 'B', r + '_v', at('V3OUT')); L.push(`B${r}V ${r}_w ${g} V = min(3.3, max(V(${at('VCC')},${g}) - 0.2, 0))`, `R${r}V ${r}_w ${r}_v 1`, `B${r}I ${at('VCC')} ${g} I = 0.015 * min(1, max(V(${at('VCC')},${g}) / 4, 0)) + max(V(${r}_w,${r}_v), 0)`)
      for (const x of ['TXD', 'RTS', 'DTR']) if (used(x)) push(x, `V(press_${r}_${x}) > 0.5`)
      if (used('CBUS0')) push('CBUS0', `V(press_${r}_TXD) > 0.5`)
      if (used('CBUS1')) push('CBUS1', `V(${at('RXD')},${g}) > 0.4 * V(${io},${g})`)
      for (const x of ['RXD', 'CTS', 'DSR', 'DCD', 'RI', 'RESET']) if (used(x)) L.push(`R${r}${x} ${at(x)} ${io} 200k`)
      L.push(`R${r}P ${at('DP')} ${at('V3OUT')} 1.5k`, `R${r}M ${at('DM')} ${g} 100k`)
    }
    // The last ohm keeps the wiper from shorting a pin at the end of its travel
    if (p.type === 'trimmer') { const k = p.position ?? 0.5; L.push(`R${r}a ${at('1')} ${at('W')} ${p.value * k + 1}`, `R${r}b ${at('W')} ${at('3')} ${p.value * (1 - k) + 1}`) }
    if (p.type === 'button') { sense(r, at('A'), r + '_x'); L.push(`S${r} ${r}_x ${at('B')} press_${r} 0 SWB_${r}`); models.push(`.model SWB_${r} SW(VT=0.5 VH=0.1 RON=0.1 ROFF=1G)`) }
    if (p.type === 'npn') { sense(r, at('C'), r + '_x'); sense(r + 'B', at('B'), r + '_b'); L.push(`Q${r} ${r}_x ${r}_b ${at('E')} QBC_${r}`); models.push(`.model QBC_${r} NPN(BF=${p.gain ?? 290} IS=1.8e-14 VAF=80 CJC=5p CJE=13p TF=0.6n TR=100n)`) }
    if (p.type === 'optocoupler') { sense(r, at('A'), r + '_x'); sense(r + 'C', at('C'), r + '_c'); L.push(`X${r} ${r}_x ${at('K')} ${at('E')} ${r}_c OPTO_${r}`); models.push(opto('OPTO_' + r, p.transfer)) }
    if (p.type === 'ne555') { sense(r, r + '_o', at('OUT')); L.push(`X${r} ${at('GND')} ${at('TRIG')} ${r}_o ${at('RESET')} ${at('CTRL')} ${at('THRES')} ${at('DISCH')} ${at('VCC')} T555_${r}`); models.push(t555('T555_' + r, p.divider)) }
  }
  // The outside world: supplies, signals and loads. A second ground is only tied loosely, as isolation would.
  c.supplies.forEach((q, i) => {
    L.push(`VSUP${i} sup${i} ${node(q.minus)} PWL(0 0 20u ${q.volts})`, `RSUP${i} sup${i} ${node(q.plus)} 0.05`); senses.push('vsup' + i)
    if (node(q.minus) !== zero) L.push(`RISO${i} ${node(q.minus)} 0 10Meg`)
  })
  const signals = inputsOf(c).map((x) => (x.kind !== 'signal' ? { ...x, low: 0, high: 1 } : c.signals.find((q) => q.name === x.name))).map((q, i) => ({ ...q, T: q.hz ? 1 / q.hz : 0.02 * 2 ** i, held: Object.hasOwn(hold, q.name) ? hold[q.name] : null }))
  signals.forEach((q, i) => L.push(`VSIG${i} ${q.kind ? 'press_' + q.name : 'sg' + i} ${q.kind ? 0 : node(q.minus)} ${q.held ? 'DC ' + q[q.held] : `PULSE(${q.low} ${q.high} ${q.T / 2} 1u 1u ${q.T / 2} ${q.T})`}`, ...(q.kind ? [] : [`RSIG${i} sg${i} ${node(q.net)} 100`])))
  c.loads.forEach((q, i) => L.push(`RLOAD${i} ${node(q.from)} ${node(q.to)} ${q.ohms}`))
  const hz = c.expect.filter((x) => x.unit === 'Hz')
  // A high or low level that comes and goes by itself is only seen when the run covers a few periods of the NE555
  const on = (q) => c.nets.find((n) => n.pins.includes(q))?.pins ?? [], sum = (type, pins) => c.parts.filter((p) => p.type === type && pins.some((q) => q.startsWith(p.ref + '.'))).reduce((a, p) => a + p.value, 0)
  // A trimmer sets the timing like a resistor does
  const own = c.expect.some((x) => x.phase) ? c.parts.filter((p) => p.type === 'ne555').map((p) => 1.4 * sum('capacitor', on(p.ref + '.THRES')) * (sum('resistor', [...on(p.ref + '.THRES'), ...on(p.ref + '.DISCH')]) + sum('trimmer', [...on(p.ref + '.THRES'), ...on(p.ref + '.DISCH')]))) : []
  const end = Math.min(120, Math.max(0.05, ...signals.map((q) => q.T * 4), ...hz.map((x) => 10 / x.min), ...own.map((T) => T * 8)))
  const fastest = Math.min(end, ...signals.map((q) => q.T), ...hz.map((x) => 1 / x.max))
  const step = Math.max(end / 60000, Math.min(end / 3000, fastest / 60))
  L.push(...models, `.save ${[...new Set(Object.values(net))].map((n) => `v(${n})`).join(' ')} ${senses.map((n) => `i(${n})`).join(' ')}`,
    '.options method=gear reltol=0.003', `.tran ${step} ${end} 0 ${step} uic`, '.end')
  return { net, signals, end, text: L.join('\n') }
}

const sim = new Simulation()
await sim.start()
/** Every saved voltage and current by name, or null when ngspice did not reach the end. */
async function solve({ text, end }) {
  sim.setNetList(text)
  let raw = null
  try { raw = await sim.runSim() } catch { /* the caller reports it */ }
  const d = {}
  for (const x of raw?.data ?? []) d[x.name.toLowerCase().replace(/^[vi]\((.*)\)$/, '$1').replace(/#branch$/, '')] = x.values
  const t = d.time
  return !t || t.length < 50 || t[t.length - 1] < end * 0.98 ? null : d
}

function measure(c, { net, signals, end }, d) {
  const t = d.time
  const parts = Object.fromEntries(c.parts.map((p) => [p.ref, p])), V = (q) => d[net[q]], S = (n) => d['vs_' + n.toLowerCase()]
  const amps = (r) => { const p = parts[r]; if (p.type === 'trimmer') { const w = V(r + '.W'), k = p.position ?? 0.5, a = V(r + '.1'), b = V(r + '.3'); return Array.from(w, (x, i) => Math.max(Math.abs(a[i] - x) / (p.value * k + 1), Math.abs(x - b[i]) / (p.value * (1 - k) + 1))) } if (p.type !== 'resistor') return S(r); const a = V(r + '.1'), b = V(r + '.2'); return Array.from(a, (x, i) => Math.abs(x - b[i]) / p.value) }
  const mA = (r) => Array.from(amps(r), (v) => v * 1e3)
  // Voltages are measured against the minus of the supply on the same side
  const { group } = groups(c), base = (n) => d[node((c.supplies.find((q) => group(q.minus) === group(n)) ?? c.supplies[0]).minus)]
  const volts = (n) => { const a = d[node(n)], b = base(n); return Array.from(a, (x, i) => x - b[i]) }
  const peak = (a) => { let m = 0; for (let i = 0; i < a.length; i++) if (t[i] > 1e-4 && Math.abs(a[i]) > m) m = Math.abs(a[i]); return m }
  // Charging the capacitors at power on is not an overload
  const later = (a) => { let m = 0; for (let i = 0; i < a.length; i++) if (t[i] > end * 0.1 && Math.abs(a[i]) > m) m = Math.abs(a[i]); return m }
  const above = (a, b) => { let m = 0; for (let i = 0; i < t.length; i++) if (t[i] > 1e-4 && a[i] - b[i] > m) m = a[i] - b[i]; return m }
  const mean = (f) => { let e = 0; for (let i = 1; i < t.length; i++) e += f(i) * (t[i] - t[i - 1]); return e / t[t.length - 1] }
  const limits = [], broken = [], over = (r, kind, what, v, max, unit) => { if (v > max) { const value = +v.toPrecision(3); limits.push(`${r}: ${what} is ${value} ${unit}, the limit is ${max} ${unit}.`); broken.push({ ref: r, kind, value, max, unit }) } }
  for (const p of c.parts) {
    const r = p.ref
    if (p.type === 'resistor') { const i = amps(r); over(r, 'power', 'average power', mean((k) => i[k] ** 2 * p.value) * 1e3, 200, 'mW') }
    if (p.type === 'led') over(r, 'current', 'peak current', peak(mA(r)), 20, 'mA')
    if (p.type === 'diode') over(r, 'current', 'peak current', peak(mA(r)), 150, 'mA')
    if (p.type === 'schottky' || p.type === 'rectifier') over(r, 'current', 'peak current', peak(mA(r)), 1000, 'mA')
    if (p.type === 'zener') { const a = V(r + '.K'), b = V(r + '.A'), i = amps(r); over(r, 'power', 'average power', mean((k) => Math.abs((a[k] - b[k]) * i[k])) * 1e3, 400, 'mW') }
    if (p.type === 'nmos') { const a = V(r + '.D'), b = V(r + '.S'), i = amps(r); over(r, 'current', 'drain current', peak(mA(r)), 200, 'mA'); over(r, 'power', 'average power', mean((k) => Math.abs((a[k] - b[k]) * i[k])) * 1e3, 300, 'mW') }
    if (p.type === 'regulator') { const a = V(r + '.IN'), b = V(r + '.OUT'), i = amps(r); over(r, 'output', 'output current', later(i) * 1e3, 100, 'mA'); over(r, 'power', 'average power', mean((k) => Math.abs((a[k] - b[k]) * i[k])) * 1e3, 500, 'mW') }
    if (p.type === 'opamp') over(r, 'output', 'output current', Math.max(peak(mA(r)), peak(S(r + 'B')) * 1e3), 20, 'mA')
    if (p.type === 'fastopto') { over(r, 'current', 'LED current', peak(mA(r)), 20, 'mA'); over(r, 'output', 'output current', peak(S(r + 'C')) * 1e3, 13, 'mA') }
    if (p.type === 'ft232') { over(r, 'output', 'TXD output current', peak(mA(r)), 10, 'mA'); over(r, 'supply', '3.3 V output current', later(S(r + 'B')) * 1e3, 50, 'mA') }
    if (p.type === 'trimmer') { const i = amps(r); over(r, 'power', 'average power', mean((k) => i[k] ** 2 * p.value) * 1e3, 250, 'mW') }
    if (p.type === 'button') over(r, 'current', 'peak current', peak(mA(r)), 50, 'mA')
    if (p.type === 'npn' || p.type === 'pnp') {
      const a = V(r + '.C'), b = V(r + '.E'), i = amps(r)
      over(r, 'current', 'collector current', peak(mA(r)), 80, 'mA'); over(r, 'base', 'base current', peak(S(r + 'B')) * 1e3, 10, 'mA'); over(r, 'power', 'average power', mean((k) => Math.abs((a[k] - b[k]) * i[k])) * 1e3, 300, 'mW')
      over(r, 'reverse', 'reverse base voltage', p.type === 'npn' ? above(b, V(r + '.B')) : above(V(r + '.B'), b), 5, 'V')
    }
    if (p.type === 'optocoupler') { over(r, 'current', 'LED current', peak(mA(r)), 40, 'mA'); over(r, 'output', 'output current', peak(S(r + 'C')) * 1e3, 50, 'mA') }
    if (p.type === 'ne555') over(r, 'output', 'output current', peak(mA(r)), 100, 'mA')
    if (p.type === 'capacitor' && (p.printed ?? p.value) >= 0.99e-6) over(r, 'reverse', 'reverse voltage on an electrolytic', above(V(r + '.2'), V(r + '.1')), 0.5, 'V')
    if (p.type === 'led' || isOpto(p)) over(r, 'reverse', 'reverse LED voltage', above(V(r + '.K'), V(r + '.A')), 5, 'V')
  }
  c.supplies.forEach((q, i) => over(q.plus, 'supply', 'supply current', peak(d['vsup' + i]) * 1e3, q.max_ma ?? 300, 'mA'))

  const pick = (a, n = SAMPLES) => { const o = []; let i = 0; for (let j = 0; j < n; j++) { while (i < t.length - 1 && t[i + 1] <= (j / n) * end) i++; o.push(+a[i].toFixed(3)) } return o }
  const checks = c.expect.map((x) => {
    const when = x.when ?? [], named = when.map((w) => ({ ...w, q: signals.find((z) => z.name === w.signal) }))
    if (named.some((w) => w.q.held && w.q.held !== w.level)) return { ...x, pass: null, low: 0, high: 0 }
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
    const inputs = when.length ? signals.filter((q) => !q.held && (!q.hz || named.some((w) => w.q === q))) : [], shortest = Math.min(...inputs.map((q) => q.T)), longest = Math.max(...inputs.map((q) => q.T))
    for (let i = 0; i < t.length; i++) {
      if (!inputs.length) { if (t[i] < end * 0.5) continue }
      else if (t[i] < longest || inputs.some((q) => { const p = t[i] % (q.T / 2); return p < 0.33 * shortest || p > q.T / 2 - 0.005 * shortest }) || named.some((w) => !w.q.held && ((t[i] / w.q.T) % 1 >= 0.5) !== (w.level === 'high'))) continue
      take(a[i])
    }
    // Nothing was measured, for example because one input is asked to be high and low at once
    if (low > high) return { ...x, pass: false, low: 0, high: 0 }
    // For something that oscillates by itself, "phase" picks its high or low level and ignores the edges
    if (x.phase) {
      const v = pick(a).slice(SAMPLES / 2).sort((p, q) => p - q), at = (f) => v[Math.floor(f * (v.length - 1))], mid = (at(0.02) + at(0.98)) / 2, part = v.filter((y) => (x.phase === 'high' ? y >= mid : y <= mid))
      low = part[Math.floor(part.length * 0.1)]; high = part[Math.floor((part.length - 1) * 0.9)]
    }
    // Leakage and rounding are not faults
    const slack = x.unit === 'mA' ? 0.02 : 0.01
    return { ...x, pass: low >= x.min - slack && high <= x.max + slack, low, high }
  })
  return { limits, broken, checks: checks.map((x) => ({ ...x, low: +x.low.toPrecision(4), high: +x.high.toPrecision(4) })), volts, mA, pick, known: (n) => !!d[node(n)] }
}

function report(c, b, d) {
  const { limits, broken, checks, volts, mA, pick, known } = measure(c, b, d), parts = new Set(c.parts.map((p) => p.ref))
  const show = [...new Set([...c.signals.map((q) => q.net), ...c.expect.filter((x) => !parts.has(x.target)).map((x) => x.target)])].slice(0, 5)
  // A net that only joins connector pins has no voltage here, and nothing measures the current of a capacitor
  const live = {
    n: LIVE, nets: Object.fromEntries(c.nets.filter((n) => known(n.name)).map((n) => [n.name, pick(volts(n.name), LIVE)])),
    parts: Object.fromEntries(c.parts.filter((p) => p.type !== 'connector' && p.type !== 'capacitor').map((p) => [p.ref, pick(mA(p.ref), LIVE)])),
  }
  return {
    end: b.end, limits, broken, checks, live,
    traces: [...show.map((n) => ({ name: n, unit: 'V', data: pick(volts(n)) })), ...c.parts.filter((p) => p.type === 'led').map((p) => ({ name: p.ref, unit: 'mA', data: pick(mA(p.ref)) }))],
  }
}

/** The circuit with real parts. Supplies stay exact: expectations are written for them. at(kind) gives 0 for the lowest value a part may have and 1 for the highest. */
function vary(c, at) {
  const off = (kind, by) => 1 + by * (2 * at(kind) - 1), within = (kind, low, high) => low + (high - low) * at(kind)
  const real = {
    resistor: (p) => ({ value: p.value * off('r', 0.05) }),
    capacitor: (p) => ({ value: p.value * off('c', p.value >= 0.99e-6 ? 0.2 : 0.1), printed: p.value }),
    led: () => ({ vf: within('f', -0.15, 0.15) }),
    npn: () => ({ gain: within('g', 200, 450) }),
    pnp: () => ({ gain: within('g', 200, 450) }),
    // The data sheet really allows this much
    nmos: () => ({ threshold: within('g', 3, 0.8) }),
    zener: (p) => ({ value: p.value * off('z', 0.05) }),
    regulator: () => ({ output: within('z', 4.8, 5.2) }),
    opamp: () => ({ offset: within('t', -0.007, 0.007) }),
    fastopto: () => ({ on: within('g', 0.005, 0.002) }),
    trimmer: (p) => ({ value: p.value * off('r', 0.1) }),
    ft232: () => ({ drive: within('g', 600, 200) }),
    optocoupler: () => ({ transfer: within('g', 0.0032, 0.0064) }),
    // Moves the timing by about 2%, as the data sheet allows
    ne555: () => ({ divider: 5000 * off('t', 0.03) }),
  }
  return { ...c, parts: c.parts.map((p) => ({ ...p, ...real[p.type]?.(p) })) }
}

async function tolerance(c, total = 24, budget = 15_000) {
  // Always the same random numbers, so the same circuit gets the same answer
  let seed = 1
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32 }
  // The kinds that are high while the rest is low: all low, all high, resistors against the rest, strongest and weakest drive
  const corners = ['', 'rcfgtz', 'r', 'cfgtz', 'g', 'rcfz']
  const checks = new Map(), broken = new Map()
  let runs = 0, passed = 0
  for (; runs < total && (!runs || performance.now() < budget); runs++) {
    const high = corners[runs - 1], one = runs ? vary(c, high === undefined ? random : (kind) => +high.includes(kind)) : c, b = build(one), d = await solve(b)
    if (!d) { if (!runs) return null; continue }
    const m = await others(one, measure(one, b, d))
    if (!m) { if (!runs) return null; continue }
    if (!m.broken.length && m.checks.every((x) => x.pass !== false)) passed++
    m.checks.forEach((x, i) => {
      if (x.pass === null) return
      const o = checks.get(i)
      checks.set(i, { text: x.text, target: x.target, unit: x.unit, min: x.min, max: x.max, low: Math.min(x.low, o?.low ?? x.low), high: Math.max(x.high, o?.high ?? x.high), passed: (o?.passed ?? 0) + +x.pass })
    })
    for (const x of m.broken) { const k = x.ref + x.kind, o = broken.get(k); broken.set(k, { ...x, value: Math.max(x.value, o?.value ?? 0), runs: (o?.runs ?? 0) + 1 }) }
  }
  return { runs, passed, checks: [...checks.values()], broken: [...broken.values()] }
}

/** Adds the checks that belong to other supply voltages. Each distinct set of voltages is one more run. */
async function others(c, m) {
  const sets = new Map()
  c.expect.forEach((x, i) => { if (x.at?.length) { const k = JSON.stringify(x.at); sets.set(k, [...(sets.get(k) ?? []), i]) } })
  for (const [k, list] of sets) {
    const at = JSON.parse(k), one = { ...c, expect: list.map((i) => c.expect[i]), supplies: c.supplies.map((q) => ({ ...q, volts: at.find((x) => x.supply === q.plus)?.volts ?? q.volts })) }, b = build(one), d = await solve(b)
    if (!d) return null
    const r = measure(one, b, d); list.forEach((i, n) => { m.checks[i] = r.checks[n] })
    r.broken.forEach((x, n) => { if (!m.broken.some((y) => y.ref === x.ref && y.kind === x.kind)) { m.broken.push(x); m.limits.push(r.limits[n]) } })
  }
  return m
}
const single = async () => { const b = build(circuit), d = await solve(b); return d && others(circuit, report(circuit, b, d)) }
out((await (process.argv[2] === 'tolerance' ? tolerance(circuit, Number(process.argv[3]) || 24) : single())) ?? { error: 'The simulation did not finish. Look for floating or shorted nodes.' })
