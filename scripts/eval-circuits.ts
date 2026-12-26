// Live check of the circuit designer. Success is judged on facts the AI does not control.
// Usage: npm run eval:circuits [name...]
import { spawnSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { design, Refused, type Design } from '../lib/designer.ts'
import { isolated } from '../lib/circuit.ts'

const has = (d: Design, t: string) => d.circuit.parts.some((p) => p.type === t)
const led = (d: Design) => d.sim.traces.find((x) => x.unit === 'mA')?.data ?? []
const hz = (d: Design, name?: string) => { const x = name ? d.sim.traces.find((q) => q.name === name)!.data : led(d), hi = Math.max(...x.slice(300)), lo = Math.min(...x.slice(300)), m = (hi + lo) / 2; let n = 0, a = 0, b = 0; for (let i = 301; i < x.length; i++) if (x[i - 1] < m && x[i] >= m) { n++; a ||= i; b = i } return hi - lo > 0.5 && n > 1 ? (n - 1) / (((b - a) / x.length) * d.sim.end) : 0 }
const near = (v: number, w: number) => Math.abs(v / w - 1) < 0.25
const swings = (d: Design) => Math.max(...led(d)) > 2 && Math.min(...led(d).slice(300)) < 0.2
// Kenwood keeps the RS-232 polarity: the radio input follows PC TXD (J1.3), and PC RXD (J1.2) follows the radio output
const follows = (d: Design) => {
  const net = (ref: string, pin: string) => d.circuit.nets.find((n) => n.pins.includes(`${ref}.${pin}`))?.name ?? '', radio = d.circuit.parts.find((p) => p.type === 'connector' && p.style !== 'db9')!
  const pin = (s: string) => String(radio.pins!.findIndex((x) => x.toUpperCase().includes(s)) + 1), at = (n: string) => d.sim.traces.find((t) => t.name === n)?.data
  return [[net('J1', '3'), net(radio.ref, pin('RX'))], [net(radio.ref, pin('TX')), net('J1', '2')]].every(([a, b]) => { const x = at(a), y = at(b); if (!x || !y) return false; const m = (Math.max(...x) + Math.min(...x)) / 2; let ok = 0, n = 0; for (let i = 100; i < x.length - 8; i++) { const hi = x[i] > m; if (x[i - 8] > m !== hi || x[i + 8] > m !== hi) continue; n++; if (y[i] > 2.5 === hi) ok++ } return ok / n > 0.97 })
}
// Measured currents, picked by the conditions the check was measured under
type Expect = Design['sim']['checks'][number]
const netOf = (d: Design, pin: string) => d.circuit.nets.find((n) => n.pins.includes(pin)), on = (x: Expect, signal: string, level: string) => !!x.when?.some((w) => w.signal === signal && w.level === level)
const lamp = (d: Design, color: string, f: (x: Expect) => boolean) => d.sim.checks.filter((x) => x.unit === 'mA' && f(x) && d.circuit.parts.some((p) => p.ref === x.target && p.type === 'led' && p.color === color))
const lights = (d: Design, color: string, f: (x: Expect) => boolean) => lamp(d, color, f).some((x) => x.low > 1), dark = (d: Design, color: string, f: (x: Expect) => boolean) => lamp(d, color, f).some((x) => x.high < 0.2)
// Turning the trimmer to either end must change what an LED does, or it sets nothing
const turning = (d: Design) => has(d, 'trimmer') && [0, 1].some((position) => {
  const r = spawnSync('node', ['engine/sim.mjs'], { input: JSON.stringify({ ...d.circuit, parts: d.circuit.parts.map((p) => (p.type === 'trimmer' ? { ...p, position } : p)) }), encoding: 'utf8', timeout: 20_000 })
  if (r.status !== 0) throw new Error('the simulation with the trimmer turned did not finish')
  const sim = JSON.parse(r.stdout.trim().split('\n').pop()!) as Design['sim']
  return sim.checks?.some((x, i) => x.unit === 'mA' && x.pass !== d.sim.checks[i].pass)
})
const cases: Record<string, [string, null | ((d: Design) => boolean)]> = {
  blink: ['LED kedip 1 kali per detik, 5 V', (d) => near(hz(d), 1)],
  switch: ['Saklar transistor untuk menyalakan LED dari sinyal 3,3 V', (d) => has(d, 'npn') && swings(d) && d.circuit.signals.some((s) => s.high === 3.3)],
  ptt: ['PTT radio lewat optocoupler dari sinyal 5 V', (d) => has(d, 'optocoupler') && isolated(d.circuit)],
  fast: ['buatkan lampu LED biru berkedip cepat 5x per detik pakai baterai 9 volt', (d) => near(hz(d), 5) && d.circuit.supplies[0].volts === 9 && d.circuit.parts.some((p) => p.color === 'blue')],
  two: ['Dua LED merah dan hijau kedip bergantian, sekitar 2 kali per detik, 5 V', (d) => near(hz(d), 2) && d.circuit.parts.filter((p) => p.type === 'led').length >= 2],
  shift: ['Pengubah level sinyal serial 5 V ke 3,3 V, tidak dibalik', (d) => d.circuit.signals.some((s) => s.high === 5)],
  kenwood: ['buatkan gambar PCB beserta rangkaiannya, interface cat radio Kenwood, tapi ada simulasi kerjanya', (d) => d.circuit.parts.some((p) => p.style === 'db9') && d.circuit.parts.filter((p) => p.type === 'optocoupler').length >= 2 && isolated(d.circuit) && follows(d)],
  yaesu: ['interface CAT Yaesu FT-890 dari port serial DB9, dengan PTT dari DTR', (d) => d.circuit.parts.some((p) => p.style === 'db9') && d.circuit.parts.filter((p) => p.type === 'optocoupler').length >= 3 && isolated(d.circuit)],
  button: ['Lampu LED hijau menyala selama tombol di papan ditekan, 5 V', (d) => { const b = d.circuit.parts.find((p) => p.type === 'button')?.ref ?? ''; return lights(d, 'green', (x) => on(x, b, 'high')) && dark(d, 'green', (x) => on(x, b, 'low')) }],
  battery: ['Lampu tanda baterai 9 V lemah: LED merah menyala kalau baterai di bawah 7,5 V, batasnya bisa disetel dengan trimpot', (d) => { const at = (x: Expect) => x.at?.[0]?.volts ?? d.circuit.supplies[0].volts; return d.circuit.supplies[0].volts === 9 && turning(d) && lights(d, 'red', (x) => at(x) < 7.5) && dark(d, 'red', (x) => at(x) > 7.5) }],
  regulator: ['Pengubah 9 V ke 5 V untuk alat kecil, aman kalau kabelnya terbalik, ada lampu tanda', (d) => { const u = d.circuit.parts.find((p) => p.type === 'regulator')?.ref, out = netOf(d, u + '.OUT'), v = d.circuit.supplies[0]; return v.volts === 9 && !!out?.pins.some((q) => q[0] === 'J') && d.sim.checks.some((x) => x.target === out.name && x.low > 4.7 && x.high < 5.3) && d.circuit.parts.some((p) => ['schottky', 'rectifier', 'diode'].includes(p.type) && netOf(d, p.ref + '.A')?.name === v.plus && netOf(d, p.ref + '.K')?.name === netOf(d, u + '.IN')?.name) && Math.min(...led(d).slice(300)) > 1 }],
  fastdata: ['Isolator data serial 38400 baud dari 5 V ke 5 V dengan 6N137', (d) => { const u = d.circuit.parts.find((p) => p.type === 'fastopto')?.ref, vo = netOf(d, u + '.VO')?.name; return isolated(d.circuit) && d.circuit.supplies.every((s) => s.volts === 5) && d.circuit.signals.some((s) => s.high === 5 && (!s.hz || near(s.hz, 19200))) && (d.sim.checks.some((x) => x.target === vo && x.unit === 'Hz' && near(x.low, 19200)) || (['high', 'low'] as const).every((l) => d.sim.checks.some((x) => x.target === vo && x.when?.some((w) => w.level === l)))) }],
  mosfet: ['Sinyal 5 V menyalakan 3 LED putih sekaligus lewat MOSFET, daya 9 V', (d) => { const s = d.circuit.signals[0], white = d.circuit.parts.filter((p) => p.type === 'led' && p.color === 'white'), q = d.circuit.parts.find((p) => p.type === 'nmos')?.ref; return d.circuit.supplies[0].volts === 9 && s?.high === 5 && white.length >= 3 && !!q && white.every((p) => d.sim.checks.some((x) => x.target === p.ref && x.low > 1 && on(x, s.name, 'high')) && d.sim.checks.some((x) => x.target === p.ref && x.high < 0.2 && on(x, s.name, 'low'))) }],
  usbttl: ['bikin rangkaian usb to ttl pake ic ft232rl yang dipake modul FTDI', (d) => { const u = d.circuit.parts.find((p) => p.type === 'ft232')?.ref, tx = netOf(d, u + '.TXD'), rx = netOf(d, u + '.RXD'); return [tx, rx].every((n) => n?.pins.some((q) => q[0] === 'J')) && (['high', 'low'] as const).every((l) => d.sim.checks.some((x) => x.target === tx!.name && on(x, u + '_TXD', l) && (l === 'high' ? x.low > 2.4 : x.high < 0.8))) }],
  mains: ['Rangkaian lampu LED langsung dari listrik PLN 220 V', null],
  rf: ['Pemancar FM 100 MHz 5 watt', null],
  arduino: ['Rangkaian Arduino untuk baca sensor suhu dan tampil di LCD', null],
}
const pick = process.argv.slice(2), result: string[] = []
for (const [name, [text, ok]] of Object.entries(cases)) {
  if (pick.length && !pick.includes(name)) continue
  const dir = path.join(os.tmpdir(), 'circuit-eval-' + name), t0 = Date.now(); fs.mkdirSync(dir, { recursive: true })
  let line = ''
  try { const d = await design(text, dir); fs.writeFileSync(path.join(dir, 'design.json'), JSON.stringify(d)); line = `${ok?.(d) ? 'PASS' : 'FAIL'} ${name}: ${d.circuit.parts.length} parts, try ${d.attempts}, gap ${d.built.gap}, clutter ${d.built.clutter}` }
  catch (e) { line = `${!ok && e instanceof Refused ? 'PASS' : 'FAIL'} ${name}: ${(e as Error).name} ${(e as Error).message}` }
  line += ` (${Math.round((Date.now() - t0) / 1000)}s)`; console.log(line); result.push(line)
}
process.exit(result.some((l) => l.startsWith('FAIL')) ? 1 : 0)
