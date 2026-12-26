// Schematic symbols in the classic hand-drawn style: round optocouplers and transistors, filled diodes, heavy ground bars.
// Every pin sits on a 10 px grid. A symbol is { pins, rects, items, wires, marks, pen }, relative to its own origin.
import { caseOf, describe, isOpto, pinsOf } from '../lib/circuit.ts'

export const textWidth = (s, size) => String(s).length * size * 0.57
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const wrap = (s, n) => String(s).split(/\s+/).reduce((a, w) => { if (a.length && (a.at(-1) + ' ' + w).length <= n) a[a.length - 1] += ' ' + w; else a.push(w); return a }, [])

export function pen() {
  const svg = [], rects = [], texts = []
  return {
    svg, rects, texts,
    line: (p, w = 2, extra = '') => svg.push(`<polyline points="${p.map((q) => q.join()).join(' ')}" fill="none" stroke="#111" stroke-width="${w}" ${extra}/>`),
    poly: (p, fill = '#111') => svg.push(`<polygon points="${p.map((q) => q.join()).join(' ')}" fill="${fill}" stroke="#111" stroke-width="${fill === '#111' ? 0 : 2}"/>`),
    circle: (x, y, r, fill = '#fff') => svg.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="#111" stroke-width="2"/>`),
    box: (x, y, w, h, extra = '') => svg.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#111" stroke-width="2" ${extra}/>`),
    text(s, x, y, { size = 16, anchor = 'start', bold = false, color = '#111' } = {}) {
      const w = textWidth(s, size) * (bold ? 1.06 : 1), x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x
      svg.push(`<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}"${bold ? ' font-weight="700"' : ''} fill="${color}">${esc(s)}</text>`)
      texts.push([x0, y - size * 0.8, x0 + w, y + size * 0.22])
    },
    body: (...r) => rects.push(r),
  }
}
const dirs = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] }
const triangle = (g, x, y, [dx, dy], s = 11) => {
  const k = s * 0.8, at = (a, b) => [x + dx * a - dy * b, y + dy * a + dx * b]
  g.poly([at(-k, -s), at(-k, s), at(k, 0)]); g.line([at(k, -s - 1), at(k, s + 1)], 3)
}
const twoLegs = ['resistor', 'capacitor', 'led', 'diode', 'zener', 'schottky', 'rectifier', 'button']
const short = (p) => { const n = describe(p).name; if (p.type === 'button') return ''; if (p.type === 'zener') return n.replace('Dioda zener ', ''); return p.type === 'resistor' || p.type === 'trimmer' ? n.replace(/^\S+ /, '').replace(' ohm', '') : n.replace(/^\S+ /, '').replace(' 5 mm', '').replace(/^LED /, '') }

/** All ways a part may be drawn. */
export function variants(p, side) {
  if (twoLegs.includes(p.type)) return [0, 1, 2, 3]
  switch (p.type) {
    case 'npn': case 'pnp': case 'nmos': return [0, 1]
    case 'trimmer': return [0, 1, 2, 3]
    case 'fastopto': return side === undefined ? [0, 1] : side < 0 ? [0] : [1]
    case 'optocoupler': return side === undefined ? [0, 1, 2, 3] : side < 0 ? [0, 1] : [2, 3]
    default: return [0]
  }
}
/** ctx: { net, minus: Map(net -> index), plus: Map(net -> label) }. order is the row order of connector pins. */
export function symbol(p, variant, ctx, side = -1, order = null) {
  const g = pen(), pins = {}, value = short(p), wires = [], marks = []
  let penalty = 0
  const pin = (name, x, y, dir) => { pins[name] = { x, y, dir } }
  if (twoLegs.includes(p.type)) {
    const vertical = variant < 2, flip = variant % 2, legs = p.type === 'button' ? ['A', 'B'] : pinsOf(p), [first, second] = flip ? [...legs].reverse() : legs, L = p.type === 'resistor' ? 40 : 30
    const at = (a, b) => (vertical ? [b, a] : [a, b]), dir = (vertical ? [0, 1] : [1, 0]).map((v) => (flip ? -v : v))
    pin(first, ...at(-L, 0), vertical ? 'U' : 'L'); pin(second, ...at(L, 0), vertical ? 'D' : 'R')
    if (p.type === 'resistor') {
      g.line([at(-L, 0), at(-26, 0)]); g.line([at(26, 0), at(L, 0)])
      if (vertical) g.box(-9, -26, 18, 52); else g.box(-26, -9, 52, 18)
      g.body(...(vertical ? [-10, -L + 1, 10, L - 1] : [-L + 1, -10, L - 1, 10]))
    } else if (p.type === 'capacitor') {
      g.line([at(-L, 0), at(-5, 0)]); g.line([at(5, 0), at(L, 0)]); g.line([at(-5, -15), at(-5, 15)], 3); g.line([at(5, -15), at(5, 15)], 3)
      if (p.value >= 0.99e-6) { const [x, y] = at(flip ? 17 : -17, -14); g.text('+', x, y + 5, { anchor: 'middle' }) }
      g.body(...(vertical ? [-16, -L + 1, 16, L - 1] : [-L + 1, -16, L - 1, 16]))
    } else if (p.type === 'button') {
      g.line([at(-L, 0), at(-14, 0)]); g.line([at(14, 0), at(L, 0)]); g.circle(...at(-11, 0), 3); g.circle(...at(11, 0), 3); g.line([at(-14, -9), at(14, -9)]); g.line([at(0, -9), at(0, -17)]); g.line([at(-6, -17), at(6, -17)])
      g.body(...(vertical ? [-19, -L + 1, 5, L - 1] : [-L + 1, -19, L - 1, 5]))
    } else {
      g.line([at(-L, 0), at(L, 0)]); triangle(g, 0, 0, dir)
      // Bent ends on the bar mark a zener or a schottky diode
      const bar = (a, b) => (vertical ? [-b * dir[1], a * dir[1]] : [a * dir[0], b * dir[0]])
      if (p.type === 'zener') { g.line([bar(9, -12), bar(15, -12)]); g.line([bar(9, 12), bar(3, 12)]) }
      if (p.type === 'schottky') { g.line([bar(9, -12), bar(14, -12), bar(14, -8)]); g.line([bar(9, 12), bar(4, 12), bar(4, 8)]) }
      g.body(...(vertical ? [-13, -L + 1, 13, L - 1] : [-L + 1, -13, L - 1, 13]))
      if (p.type === 'led') {
        for (const o of [-7, 5]) { const [x, y] = vertical ? [-15, o] : [o, -15]; g.line([[x, y], [x - 11, y - 11]], 1.5); g.poly([[x - 14, y - 14], [x - 5, y - 11], [x - 11, y - 5]]) }
        g.body(...(vertical ? [-31, -22, -13, 8] : [-22, -31, 8, -13]))
      }
    }
    const tx = p.type === 'capacitor' ? 22 : 17
    if (vertical) { g.text(p.ref, tx, -4, { bold: true }); g.text(value, tx, 14) }
    else if (p.type === 'led') { g.text(p.ref, 0, 32, { bold: true, anchor: 'middle' }); g.text(value, 0, 49, { anchor: 'middle' }) }
    else { g.text(p.ref, 0, p.type === 'capacitor' ? -22 : -17, { bold: true, anchor: 'middle' }); g.text(value, 0, p.type === 'capacitor' ? 34 : 28, { anchor: 'middle' }) }
  } else if (p.type === 'trimmer') {
    const m = variant % 2 ? -1 : 1, [t, b] = variant < 2 ? ['1', '3'] : ['3', '1']
    pin(t, 0, -40, 'U'); pin(b, 0, 40, 'D'); pin('W', m * 40, 0, m > 0 ? 'R' : 'L')
    g.line([[0, -40], [0, -26]]); g.line([[0, 26], [0, 40]]); g.box(-9, -26, 18, 52); g.line([[m * 40, 0], [m * 18, 0]]); g.poly([[m * 10, 0], [m * 20, -6], [m * 20, 6]])
    g.text(t, 5, -30, { size: 13 }); g.text(b, 5, 39, { size: 13 }); g.text(p.ref, -m * 17, -4, { bold: true, anchor: m > 0 ? 'end' : 'start' }); g.text(value, -m * 17, 14, { anchor: m > 0 ? 'end' : 'start' })
    g.body(-10, -39, 10, 39); g.body(m > 0 ? 10 : -39, -7, m > 0 ? 39 : -10, 7)
  } else if (p.type === 'pnp' || p.type === 'nmos') {
    const m = variant ? -1 : 1, fet = p.type === 'nmos', [l, t, b] = fet ? ['G', 'D', 'S'] : ['B', 'E', 'C']
    g.circle(0, 0, 26); pin(l, -m * 40, 0, m > 0 ? 'L' : 'R'); pin(t, m * 10, -40, 'U'); pin(b, m * 10, 40, 'D')
    if (fet) {
      g.line([[-m * 40, 0], [-m * 13, 0]]); g.line([[-m * 13, -13], [-m * 13, 13]], 3); for (const y of [-12, 0, 12]) g.line([[-m * 7, y - 4], [-m * 7, y + 4]], 3)
      g.line([[-m * 7, -12], [m * 10, -12], [m * 10, -40]]); g.line([[-m * 7, 12], [m * 10, 12], [m * 10, 40]]); g.line([[-m * 7, 0], [m * 10, 0], [m * 10, 12]]); g.poly([[-m * 5, 0], [m * 4, -5], [m * 4, 5]])
    } else {
      g.line([[-m * 40, 0], [-m * 9, 0]]); g.line([[-m * 9, -15], [-m * 9, 15]], 4); g.line([[-m * 9, -6], [m * 10, -19], [m * 10, -40]]); g.line([[-m * 9, 6], [m * 10, 19], [m * 10, 40]]); g.poly([[-m * 8, -7], [m * 4, -9], [-m * 1, -18]])
    }
    g.text(p.ref, m * 32, -3, { bold: true, anchor: m > 0 ? 'start' : 'end' }); g.text(value, m * 32, 15, { anchor: m > 0 ? 'start' : 'end' })
    g.body(-27, -27, 27, 27); g.body(m > 0 ? -39 : 27, -6, m > 0 ? -27 : 39, 6); g.body(m * 10 - 5, -39, m * 10 + 5, 39)
  } else if (p.type === 'npn') {
    const m = variant ? -1 : 1
    g.circle(0, 0, 26); pin('B', -m * 40, 0, m > 0 ? 'L' : 'R'); pin('C', m * 10, -40, 'U'); pin('E', m * 10, 40, 'D')
    g.line([[-m * 40, 0], [-m * 9, 0]]); g.line([[-m * 9, -15], [-m * 9, 15]], 4); g.line([[-m * 9, -6], [m * 10, -19], [m * 10, -40]]); g.line([[-m * 9, 6], [m * 10, 19], [m * 10, 40]])
    g.poly([[m * 10, 19], [-m * 1, 18], [m * 5, 9]])
    g.text(p.ref, m * 32, -3, { bold: true, anchor: m > 0 ? 'start' : 'end' }); g.text('BC547B', m * 32, 15, { anchor: m > 0 ? 'start' : 'end' })
    g.body(-27, -27, 27, 27); g.body(m > 0 ? -39 : 27, -6, m > 0 ? -27 : 39, 6); g.body(m * 10 - 5, -39, m * 10 + 5, 39)
  } else if (p.type === 'optocoupler') {
    const m = variant < 2 ? 1 : -1, down = variant % 2 === 0, X = (v) => v * m, T = -30, B = 30, [t, b] = down ? ['A', 'K'] : ['K', 'A'], no = { A: 1, K: 2, E: 4, C: 5 }, out = m > 0 ? 'L' : 'R', far = m > 0 ? 'R' : 'L'
    g.circle(0, 0, 46); pin(t, X(-70), T, out); pin(b, X(-70), B, out); pin('C', X(70), T, far); pin('E', X(70), B, far)
    g.line([[X(-70), T], [X(-20), T], [X(-20), B], [X(-70), B]]); triangle(g, X(-20), 0, [0, down ? 1 : -1], 10)
    g.line([[X(13), -19], [X(13), 19]], 4); g.line([[X(13), -7], [X(29), T], [X(70), T]]); g.line([[X(13), 7], [X(29), B], [X(70), B]]); g.poly([[X(29), B], [X(18), 21], [X(25), 13]])
    for (const o of [-8, 4]) { g.line([[X(-7), o], [X(5), o + 6]], 1.5); g.poly([[X(9), o + 8], [X(0), o + 8], [X(4), o + 1]]) }
    g.text(no[t], X(-58), T - 6, { size: 13, anchor: 'middle' }); g.text(no[b], X(-58), B + 16, { size: 13, anchor: 'middle' }); g.text(5, X(58), T - 6, { size: 13, anchor: 'middle' }); g.text(4, X(58), B + 16, { size: 13, anchor: 'middle' })
    g.text(p.ref, 0, -54, { bold: true, anchor: 'middle' }); g.text('CNY17-4', 0, 64, { anchor: 'middle' }); g.body(-69, -47, 69, 47)
  } else if (p.type === 'ft232') {
    // Only pins that are used are drawn, so the drawing stays readable
    const used = (n) => ctx.net[`${p.ref}.${n}`], left = [['DP', 15, 'D+'], ['DM', 16, 'D-'], ['V3OUT', 17, '3V3OUT'], ['RESET', 19, 'RESET']].filter((q) => used(q[0])), right = [['TXD', 1], ['RXD', 5], ['RTS', 3], ['CTS', 11], ['DTR', 2], ['DSR', 9], ['DCD', 10], ['RI', 6], ['CBUS0', 23], ['CBUS1', 22]].filter((q) => used(q[0]))
    const n = Math.max(left.length, right.length), half = 20 * n + 30, y = (i) => -20 * (n - 1) - ((n - 1) % 2 ? 10 : 0) + 40 * i
    g.box(-100, -half, 200, 2 * half); g.body(-119, -half - 19, 119, half + 19)
    const row = (name, no, x, y, d, s) => { pin(name, x, y, d); const [dx, dy] = dirs[d]; g.line([[x, y], [x - dx * 20, y - dy * 20]]); if (dx) { g.text(no, x - dx * 10, y - 6, { size: 13, anchor: 'middle' }); g.text(s, x - dx * 26, y + 5, { size: 14, anchor: dx < 0 ? 'start' : 'end' }) } else { g.text(no, x + 4, y - dy * 6 + (dy > 0 ? 0 : 10), { size: 12 }); g.text(s, x, dy > 0 ? half - 6 : -half + 16, { size: 12, anchor: 'middle' }) } }
    left.forEach(([a, no, s], i) => row(a, no, -120, y(i), 'L', s)); right.forEach(([a, no], i) => row(a, no, 120, y(i), 'R', a))
    row('VCC', 20, -40, -half - 20, 'U', 'VCC'); row('VCCIO', 4, 40, -half - 20, 'U', 'VCCIO')
    for (const [i, [a, no, s]] of [['GND', 7, 'GND'], ['GND2', 18, 'GND'], ['GND3', 21, 'GND'], ['AGND', 25, 'AGND'], ['TEST', 26, 'TEST']].entries()) row(a, no, -80 + 40 * i, half + 20, 'D', s)
    g.text(p.ref, 0, -8, { bold: true, anchor: 'middle' }); g.text('FT232RL', 0, 12, { anchor: 'middle' })
  } else if (p.type === 'regulator' || p.type === 'opamp' || p.type === 'fastopto') {
    // A box with numbered pins. The optocoupler may be mirrored so its LED faces its own side.
    const m = p.type === 'fastopto' && variant ? -1 : 1, near = m > 0 ? 'L' : 'R', far = m > 0 ? 'R' : 'L'
    const [w, t, rows] = p.type === 'regulator' ? [50, 30, [['IN', 3, -70, 0, 'L', 'IN'], ['OUT', 1, 70, 0, 'R', 'OUT'], ['GND', 2, 0, 50, 'D', 'GND']]]
      : p.type === 'opamp' ? [60, 90, [['INP1', 3, -80, -60, 'L', '1+'], ['INN1', 2, -80, -20, 'L', '1-'], ['INP2', 5, -80, 20, 'L', '2+'], ['INN2', 6, -80, 60, 'L', '2-'], ['OUT1', 1, 80, -40, 'R', 'OUT1'], ['OUT2', 7, 80, 40, 'R', 'OUT2'], ['VCC', 8, 0, -110, 'U', 'VCC'], ['GND', 4, 0, 110, 'D', 'GND']]]
        : [60, 110, [['A', 2, -m * 80, -30, near, 'A'], ['K', 3, -m * 80, 30, near, 'K'], ['VCC', 8, m * 80, -90, far, 'VCC'], ['VE', 7, m * 80, -30, far, 'VE'], ['VO', 6, m * 80, 30, far, 'VO'], ['GND', 5, m * 80, 90, far, 'GND']]]
    g.box(-w, -t, 2 * w, 2 * t); g.body(-w - 19, -t - (p.type === 'opamp' ? 19 : 1), w + 19, t + (p.type === 'fastopto' ? 1 : 19))
    for (const [n, no, x, y, d, s] of rows) {
      pin(n, x, y, d); const [dx, dy] = dirs[d]; g.line([[x, y], [x - dx * 20, y - dy * 20]])
      if (dx) { g.text(no, x - dx * 10, y - 6, { size: 13, anchor: 'middle' }); g.text(s, x - dx * 26, y + 5, { size: 14, anchor: dx < 0 ? 'start' : 'end' }) } else { g.text(no, x + 6, y - dy * 6 + (dy > 0 ? 0 : 10), { size: 13 }); g.text(s, x, dy > 0 ? t - 6 : -t + 16, { size: 14, anchor: 'middle' }) }
    }
    if (p.type === 'fastopto') { triangle(g, -m * 18, 0, [0, 1], 9); g.line([[-m * 18, -16], [-m * 18, 16]]); for (const o of [-8, 4]) { g.line([[-m * 5, o], [m * 7, o + 6]], 1.5); g.poly([[m * 11, o + 8], [m * 2, o + 8], [m * 6, o + 1]]) } }
    if (p.type === 'regulator') { g.text(p.ref, -w, -t - 24, { bold: true }); g.text(value, -w, -t - 7) }
    else { g.text(p.ref, p.type === 'opamp' ? 12 : 0, p.type === 'opamp' ? -6 : -62, { bold: true, anchor: 'middle' }); g.text(value, p.type === 'opamp' ? 12 : 0, p.type === 'opamp' ? 14 : 70, { anchor: 'middle' }) }
  } else if (p.type === 'ne555') {
    g.box(-60, -80, 120, 160); g.body(-79, -99, 79, 99)
    for (const [n, no, x, y, d, s] of [['DISCH', 7, -80, -50, 'L', 'DIS'], ['THRES', 6, -80, 0, 'L', 'THR'], ['TRIG', 2, -80, 50, 'L', 'TRIG'], ['OUT', 3, 80, 0, 'R', 'OUT'], ['RESET', 4, -30, -100, 'U', 'RST'], ['VCC', 8, 30, -100, 'U', 'VCC'], ['GND', 1, -30, 100, 'D', 'GND'], ['CTRL', 5, 30, 100, 'D', 'CTRL']]) {
      pin(n, x, y, d); const [dx, dy] = dirs[d]
      g.line([[x, y], [x - dx * 20, y - dy * 20]])
      if (dx) { g.text(no, x - dx * 10, y - 6, { size: 13, anchor: 'middle' }); g.text(s, x - dx * 26, y + 5, { size: 14, anchor: dx < 0 ? 'start' : 'end' }) } else { g.text(no, x + 6, y - dy * 6 + (dy > 0 ? 0 : 10), { size: 13 }); g.text(s, x, dy > 0 ? 72 : -62, { size: 14, anchor: 'middle' }) }
    }
    g.text(p.ref, 4, -26, { bold: true, anchor: 'middle' }); g.text('NE555', 10, -8 + 32, { anchor: 'middle' })
  } else {
    // Connector: terminals face the circuit. Rows may be reordered, the printed numbers stay true.
    const m = side < 0 ? 1 : -1, n = p.pins.length, rows = order ?? p.pins.map((_, i) => i), X = (v) => v * m, W = Math.max(70, ...p.pins.map((s) => textWidth(s, 15) + 34)), y0 = -20 * (n - 1) - ((n - 1) % 2 ? 10 : 0), db9 = p.style === 'db9'
    const x0 = X(-24), x1 = X(-24 - W), top = y0 - 24, end = y0 + 40 * (n - 1) + 24
    if (db9) g.poly([[x1, top + 4], [x0, top + 20 - 10], [x0, end - 10], [x1, end - 4]].map(([x, y], i) => [x, i === 0 ? y - 12 : i === 3 ? y + 12 : y]), '#fff'); else g.box(Math.min(x0, x1), top, W, end - top)
    rows.forEach((k, i) => {
      const y = y0 + 40 * i; pin(String(k + 1), 0, y, m > 0 ? 'R' : 'L')
      g.line([[0, y], [X(-30), y]]); g.circle(X(-36), y, 5); g.text(k + 1, X(-11), y - 6, { size: 13, anchor: 'middle' }); g.text(p.pins[k], X(-48), y + 5, { size: 15, bold: true, anchor: m > 0 ? 'end' : 'start' })
    })
    if (p.link) { const [a, b] = p.link.map((k) => y0 + 40 * rows.indexOf(k - 1)); g.line([[X(-36), Math.min(a, b) + 6], [X(-36), Math.max(a, b) - 6]], 4) }
    g.text(p.ref, x1, top - (db9 ? 14 : 8), { bold: true, anchor: m > 0 ? 'start' : 'end' })
    wrap(p.purpose, 22).slice(0, 3).forEach((s, i) => g.text(s, x1, end + (db9 ? 26 : 18) + i * 17, { size: 14, anchor: m > 0 ? 'start' : 'end' }))
    g.body(Math.min(x1, X(-1)), top - 8, Math.max(x1, X(-1)), end + 8)
  }
  // Open pins get a cross. Supply pins get a local ground or arrow symbol.
  const open = p.type === 'optocoupler' ? [] : pinsOf(p).filter((n) => pins[n] && !ctx.net[`${p.ref}.${n}`])
  for (const n of open) { const { x, y } = pins[n]; g.line([[x - 5, y - 5], [x + 5, y + 5]]); g.line([[x - 5, y + 5], [x + 5, y - 5]]); g.body(x - 6, y - 6, x + 6, y + 6) }
  for (const [n, q] of Object.entries(pins)) {
    const net = ctx.net[`${p.ref}.${n}`]; if (!net) continue
    const minus = ctx.minus.get(net), plus = ctx.plus.get(net)
    if (minus === undefined && plus === undefined) continue
    const want = plus !== undefined ? 'U' : 'D'; let [x, y] = [q.x, q.y]
    if (q.dir === 'L' || q.dir === 'R') { const dx = dirs[q.dir][0] * (plus !== undefined ? 30 : 20); g.line([[x, y], [x + dx, y]]); wires.push([[x, y], [x + dx, y]]); g.body(Math.min(x, x + dx), y - 4, Math.max(x, x + dx), y + 4); x += dx; penalty += p.type === 'connector' || isOpto(p) ? 0 : 25 }
    else if (q.dir !== want) { const dy = dirs[q.dir][1] * 10, dx = caseOf(p) === 'to92' && q.x ? Math.sign(q.x) * 40 : 40, w = [[x, y], [x, y + dy], [x + dx, y + dy]]; g.line(w); wires.push(w); g.body(Math.min(x, x + dx), y + dy - 4, Math.max(x, x + dx), y + dy + 4); x += dx; y += dy; penalty += 250 }
    marks.push({ net, x, y }); q.done = true
    if (plus !== undefined) { g.line([[x, y], [x, y - 12]]); g.poly([[x - 7, y - 10], [x + 7, y - 10], [x, y - 22]]); g.text(plus, x, y - 27, { size: 13, anchor: 'middle' }); g.body(x - 8, y - 23, x + 8, y - 1) }
    else if (minus === 0) { g.line([[x, y], [x, y + 9]]); g.line([[x - 13, y + 9], [x + 13, y + 9]], 4); g.body(x - 14, y + 1, x + 14, y + 12) }
    else { g.line([[x, y], [x, y + 8]]); g.poly([[x - 11, y + 8], [x + 11, y + 8], [x, y + 21]], '#fff'); g.body(x - 12, y + 1, x + 12, y + 22) }
  }
  // A supply label must not land on the ground bar of the row above it
  for (const a of marks) if (ctx.plus.has(a.net)) for (const b of marks) if (ctx.minus.has(b.net) && b.y < a.y && a.y - b.y < 60 && Math.abs(a.x - b.x) < 40) penalty += 300
  const all = [...g.rects, ...g.texts], bounds = [Math.min(...all.map((r) => r[0])), Math.min(...all.map((r) => r[1])), Math.max(...all.map((r) => r[2])), Math.max(...all.map((r) => r[3]))]
  return { pins, svg: g.svg, rects: g.rects, texts: g.texts, bounds, wires, marks, penalty }
}
export { dirs }
