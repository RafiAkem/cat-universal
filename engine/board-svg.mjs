// Draws the finished board as it will look from the front and the back, from the same data as the Gerber files.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), r = (v) => +v.toFixed(3)
const mask = '#17603f', under = '#2b8a5b', gold = '#d9b25a', silk = '#f4f6f2', drill = '#22282c'

export function boardSvg(json, L) {
  const of = (t) => json.filter((e) => e.type === t), W = L.w, H = L.h, gapY = 17, M = 11, y = (v) => r(H / 2 - v), x = (v) => r(v + W / 2)
  const traces = (layer, color) => of('pcb_trace').flatMap((t) => t.route.slice(1).flatMap((b, i) => { const a = t.route[i]; return a.route_type === 'wire' && b.route_type === 'wire' && a.layer === layer && b.layer === layer ? [`<line x1="${x(a.x)}" y1="${y(a.y)}" x2="${x(b.x)}" y2="${y(b.y)}" stroke="${color}" stroke-width="${a.width}" stroke-linecap="round"/>`] : [] })).join('')
  const ring = (v) => 'M' + v.vertices.map((p) => `${x(p.x)} ${y(p.y)}`).join('L') + 'Z'
  const pours = (layer) => of('pcb_copper_pour').filter((e) => e.layer === layer).map((e) => `<path fill-rule="evenodd" fill="${under}" d="${[e.brep_shape.outer_ring, ...e.brep_shape.inner_rings].map(ring).join('')}"/>`).join('')
  const pads = of('pcb_plated_hole').map((e) => {
    const w = e.rect_pad_width ?? e.outer_width ?? e.outer_diameter, h = e.rect_pad_height ?? e.outer_height ?? e.outer_diameter, t = -(e.rect_ccw_rotation ?? e.ccw_rotation ?? 0), d = e.hole_diameter ?? Math.min(e.hole_width, e.hole_height)
    return `<rect x="${r(x(e.x) - w / 2)}" y="${r(y(e.y) - h / 2)}" width="${w}" height="${h}" rx="${e.rect_pad_width ? 0.1 : Math.min(w, h) / 2}" fill="${gold}"${t ? ` transform="rotate(${t} ${x(e.x)} ${y(e.y)})"` : ''}/><circle cx="${x(e.x)}" cy="${y(e.y)}" r="${r(d / 2)}" fill="${drill}"/>`
  }).join('')
  const surface = (layer) => of('pcb_smtpad').filter((e) => e.layer === layer).map((e) => `<rect x="${r(x(e.x) - e.width / 2)}" y="${r(y(e.y) - e.height / 2)}" width="${e.width}" height="${e.height}" rx=".08" fill="${gold}"${e.ccw_rotation ? ` transform="rotate(${-e.ccw_rotation} ${x(e.x)} ${y(e.y)})"` : ''}/>`).join('')
  const vias = of('pcb_via').map((e) => `<circle cx="${x(e.x)}" cy="${y(e.y)}" r="${e.outer_diameter / 2}" fill="${under}"/><circle cx="${x(e.x)}" cy="${y(e.y)}" r="${e.hole_diameter / 2}" fill="${drill}"/>`).join('')
  const holes = of('pcb_hole').map((e) => `<circle cx="${x(e.x)}" cy="${y(e.y)}" r="${e.hole_diameter / 2}" fill="#fff" stroke="#0e3f2a" stroke-width=".15"/>`).join('')
  const anchor = { center: ['middle', 0.36], center_right: ['end', 0.36], center_left: ['start', 0.36], bottom_center: ['middle', 0], top_center: ['middle', 0.72] }
  const print = of('pcb_silkscreen_path').filter((e) => e.layer === 'top').map((e) => `<polyline points="${e.route.map((p) => `${x(p.x)},${y(p.y)}`).join(' ')}" fill="none" stroke="${silk}" stroke-width="${e.stroke_width}" stroke-linejoin="round" stroke-linecap="round"/>`).join('')
    + of('pcb_silkscreen_text').filter((e) => e.layer === 'top').map((e) => { const [a, dy] = anchor[e.anchor_alignment] ?? anchor.center, p = e.anchor_position, X = x(p.x), Y = y(p.y), s = e.font_size * 1.25; let t = -(e.ccw_rotation ?? 0); return `<text x="${X}" y="${r(Y + dy * s)}" font-size="${r(s)}" text-anchor="${a}" fill="${silk}"${t ? ` transform="rotate(${t} ${X} ${Y})"` : ''}>${esc(e.text)}</text>` }).join('')
  const plate = `<rect width="${W}" height="${H}" rx="1.2" fill="${mask}"/>`, note = (s, X, Y, a = 'start') => `<text x="${X}" y="${Y}" font-size="2" text-anchor="${a}" fill="#334155">${s}</text>`
  const front = `${plate}${pours('top')}${traces('top', under)}${vias}${pads}${surface('top')}${holes}${print}`, back = `<g transform="translate(${W} 0) scale(-1 1)">${plate}${pours('bottom')}${traces('bottom', '#3fa873')}${vias}${pads}${surface('bottom')}${holes}</g>`
  const size = `<g stroke="#64748b" stroke-width=".2"><path fill="none" d="M0 ${H + 1.2}V${H + 4.2}M${W} ${H + 1.2}V${H + 4.2}M0 ${H + 3}H${W}M${W + 1.2} 0H${W + 4.2}M${W + 1.2} ${H}H${W + 4.2}M${W + 3} 0V${H}"/></g>${note(`${W} mm`, W / 2, H + 6, 'middle')}<text transform="translate(${W + 6} ${H / 2}) rotate(-90)" font-size="2" text-anchor="middle" fill="#334155">${H} mm</text>`
  const vw = W + 2 * M, vh = 2 * H + gapY + 12
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${vh}" width="${Math.round(vw * 16)}" height="${Math.round(vh * 16)}" font-family="Arial,Helvetica,sans-serif"><rect width="${vw}" height="${vh}" fill="#fff"/><g transform="translate(${M} 6)">${note('Tampak depan', 0, -2)}${front}${size}</g><g transform="translate(${M} ${6 + H + gapY})">${note('Tampak belakang', 0, -2)}${back}</g></svg>`
}
