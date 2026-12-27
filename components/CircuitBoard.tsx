'use client'
import { useEffect, useRef } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { explore } from '../lib/explore'
import type { Built } from '../lib/designer'
import { caseOf, type Case, type Part } from '../lib/circuit'

type Board = Built['board']
type Api = { volts: (v: number[] | null, low: number, high: number) => void; mark: (refs: string[]) => void; press: (on: Record<string, boolean>) => void; light: (on: Record<string, number>) => void; flip: () => void; select: (ref: string | null) => void; zoom: (by: number) => void; dispose: () => void }
const mat = (c: string, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.55, ...o })
const mesh = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); return o }
const digits = ['#161616', '#6b3a1e', '#c22d20', '#e8731a', '#f2c418', '#2f8f46', '#2458b8', '#7a3fa0', '#8b9096', '#f4f4f4']
/** Two digits and a multiplier, as printed on a real 5% resistor. */
const bands = (ohm: number) => { const e = Math.floor(Math.log10(ohm) + 1e-9) - 1, n = Math.round(ohm / 10 ** e); return [digits[Math.floor(n / 10)], digits[n % 10], e < 0 ? '#d2a640' : digits[e]] }
const ledColor = { red: '#e5261a', yellow: '#f0b400', green: '#1fae4b', blue: '#2a5fe0', white: '#f2f4f7' }

function build(el: HTMLDivElement, d: Board, onPick: (ref: string | null) => void): Api {
  const steel = mat('#c9ced3', { metalness: 0.7, roughness: 0.3 }), black = mat('#1d1f22'), gold = mat('#d2a640', { metalness: 0.7, roughness: 0.35 }), copper = mat('#c08a45', { metalness: 0.3 }), white = mat('#f3f6f2')
  const rod = (r: number, l: number, m: T.Material, x: number, z: number) => { const o = mesh(new T.CylinderGeometry(r, r, l, 20), m, x, 0, z); o.rotation.z = Math.PI / 2; return o }
  const up = (r: number, h: number, m: T.Material, x: number, y: number, z: number) => { const o = mesh(new T.CylinderGeometry(r, r, h, 24), m, x, y, z); o.rotation.x = Math.PI / 2; return o }
  const label = (txt: string, w: number, h: number, fg: string, size: number) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = Math.round((256 * h) / w); const g = c.getContext('2d')!
    g.fillStyle = fg; g.font = `700 ${size}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 128, c.height / 2, 250)
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
    return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }))
  }
  const leads = (g: T.Group, p: number, z: number) => { for (const s of [-1, 1]) g.add(rod(0.28, p / 2 - 1.2, steel, s * (p / 4 + 0.6), z), up(0.28, z + 1.5, steel, (s * p) / 2, 0, (z - 1.5) / 2)) }
  const lamps: Record<string, T.MeshStandardMaterial> = {}
  const caps: Record<string, T.Object3D> = {}
  const make = (p: Part) => {
    const g = new T.Group(), box = caseOf(p)
    if (p.type === 'resistor') {
      const b = mat('#dcc08c'); leads(g, 10.16, 1.5); g.add(rod(1, 5, b, 0, 1.5), rod(1.2, 1.2, b, -2.5, 1.5), rod(1.2, 1.2, b, 2.5, 1.5), rod(1.24, 0.5, gold, 2.5, 1.5))
      bands(p.value!).forEach((c, i) => g.add(rod(i ? 1.04 : 1.24, 0.5, mat(c), -2.5 + i * 1.25, 1.5)))
    } else if (box === 'power') { leads(g, 10.16, 1.5); g.add(rod(1.35, 5.2, black, 0, 1.5), rod(1.38, 0.8, mat('#c9ced3'), 1.8, 1.5)) }
    else if (p.type === 'zener') { leads(g, 7.62, 1.2); g.add(rod(0.95, 3.8, mat('#d98a3a', { transparent: true, opacity: 0.9 }), 0, 1.2), rod(0.98, 0.7, mat('#22355e'), 1.2, 1.2)) }
    else if (p.type === 'trimmer') {
      g.add(mesh(new T.BoxGeometry(9.5, 4.8, 10), mat('#2458b8'), 0, 0, 5.4), up(1.1, 0.8, gold, 3.4, 0, 10.6), mesh(new T.BoxGeometry(1.8, 0.35, 0.3), black, 3.4, 0, 10.95)); for (const i of [-1, 0, 1]) g.add(up(0.25, 3, steel, i * 2.54, 0, -0.6))
    } else if (p.type === 'button') {
      const cap = up(1.75, 2.4, mat('#d8362a'), 0, 0, 4.6); caps[p.ref] = cap; g.add(mesh(new T.BoxGeometry(6, 6, 3.4), black, 0, 0, 1.8), mesh(new T.BoxGeometry(6, 6, 0.25), steel, 0, 0, 3.55), cap); for (const x of [-3.25, 3.25]) for (const y of [-2.25, 2.25]) g.add(mesh(new T.BoxGeometry(0.4, 0.8, 4), steel, x, y, 0))
    } else if (p.type === 'diode') { leads(g, 7.62, 1.2); g.add(rod(0.95, 3.8, mat('#c9622b', { transparent: true, opacity: 0.88 }), 0, 1.2), rod(0.98, 0.7, mat('#141414'), 1.2, 1.2)) }
    else if (box === 'dip8' || box === 'dip6') {
      const k = box === 'dip8' ? 4 : 3; g.add(mesh(new T.BoxGeometry(6.3, k * 2.54, 3.2), black, 0, 0, 2.2))
      for (const s of [-1, 1]) for (let i = 0; i < k; i++) { const y = (i - (k - 1) / 2) * 2.54; g.add(mesh(new T.BoxGeometry(0.7, 1.1, 0.25), steel, s * 3.5, y, 2), mesh(new T.BoxGeometry(0.25, 0.7, 3.6), steel, s * 3.81, y, 0.2)) }
      g.add(up(0.45, 0.1, mat('#8b9096'), -2.3, k * 1.27 - 1, 3.82)); const l = label({ ne555: 'NE555', opamp: 'LM358', fastopto: '6N137' }[p.type as string] ?? 'CNY17-4', 5.6, 1.8, '#d9dde1', 54); l.position.set(0, -0.4, 3.84); g.add(l)
    } else if (box === 'ssop28') {
      g.add(mesh(new T.BoxGeometry(5.3, 10.2, 1.7), black, 0, 0, 1.05), up(0.4, 0.05, mat('#8b9096'), -1.7, 4.2, 1.92)); const l = label('FT232RL', 4.8, 1.6, '#d9dde1', 54); l.position.set(0, 0, 1.94); g.add(l)
      for (const s of [-1, 1]) for (let i = 0; i < 14; i++) g.add(mesh(new T.BoxGeometry(1.3, 0.3, 0.18), steel, s * 3.2, 4.225 - 0.65 * i, 0.2))
    } else if (p.style === 'usb') {
      const shell = mat('#c3c8cd', { metalness: 0.75, roughness: 0.35 }); g.add(mesh(new T.BoxGeometry(12.1, 16.2, 10.8), shell, 0, 0, 5.5), mesh(new T.BoxGeometry(8.6, 0.3, 8), mat('#22252a'), 0, -8.1, 5.6), mesh(new T.BoxGeometry(5.6, 0.4, 3.2), mat('#e9ecef'), 0, -8.2, 5.8))
    } else if (box === 'to92') {
      const s = new T.Shape(); s.absarc(0, 0, 2.4, -0.62, Math.PI + 0.62, false); s.closePath()
      g.add(mesh(new T.ExtrudeGeometry(s, { depth: 4.6, bevelEnabled: false }), black, 0, 0, 3)); for (const i of [-1, 0, 1]) g.add(up(0.25, 4.5, steel, i * 2.54, 0, 1))
    } else if (p.type === 'led') {
      const c = ledColor[p.color ?? 'red'], m = mat(c, { transparent: true, opacity: 0.85, emissive: c, emissiveIntensity: 0, roughness: 0.25 }), dome = mesh(new T.SphereGeometry(2.5, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), m, 0, 0, 8.6); dome.rotation.x = Math.PI / 2
      lamps[p.ref] = m; g.add(up(2.5, 5, m, 0, 0, 6.1), up(2.9, 1, m, 0, 0, 3.6), dome); for (const s of [-1, 1]) g.add(up(0.25, 4.5, steel, s * 1.27, 0, 1))
    } else if (p.type === 'capacitor' && p.value! >= 0.99e-6) { g.add(up(3, 10, mat('#23405e'), 0, 0, 5.4), up(2.7, 0.1, steel, 0, 0, 10.45), mesh(new T.BoxGeometry(0.3, 2, 9.6), mat('#dfe4e8'), 2.9, 0, 5.4)) }
    else if (p.type === 'capacitor') { const o = mesh(new T.CylinderGeometry(2.6, 2.6, 1.8, 24), mat('#cf8b3a'), 0, 0, 3.8); g.add(o); for (const s of [-1, 1]) g.add(up(0.25, 4, steel, s * 2.5, 0, 0.8)) }
    else if (p.style === 'db9') {
      const shell = mat('#b9bfc6', { metalness: 0.75, roughness: 0.35 }), body = mesh(new T.BoxGeometry(30.8, 9, 10), mat('#2a2d31'), 0, 1.4, 5), s = new T.Shape(); s.moveTo(-8.3, 9.2); s.lineTo(8.3, 9.2); s.lineTo(7, 1.4); s.lineTo(-7, 1.4); s.closePath()
      const nose = mesh(new T.ExtrudeGeometry(s, { depth: 6, bevelEnabled: false }), shell, 0, -3.4, 0); nose.rotation.x = Math.PI / 2; g.add(body, mesh(new T.BoxGeometry(30.8, 0.8, 12.5), shell, 0, -3.5, 6.2), nose)
      for (const x of [-12.5, 12.5]) { const o = mesh(new T.CylinderGeometry(2.4, 2.4, 5, 6), steel, x, -6.2, 5.3); g.add(o) }
    } else { const k = p.pins!.length; for (let i = 0; i < k; i++) { const x = (i - (k - 1) / 2) * 2.54; g.add(mesh(new T.BoxGeometry(2.5, 2.5, 2.5), black, x, 0, 1.25), mesh(new T.BoxGeometry(0.64, 0.64, 9), gold, x, 0, 3)) } }
    return g
  }
  const ren = new T.WebGLRenderer({ antialias: true, alpha: true }); el.append(ren.domElement)
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(32, 1, 1, 900), board = new T.Group(); cam.up.set(0, 0, 1); scene.add(board, new T.HemisphereLight('#ffffff', '#8a8f96', 2.2))
  for (const [i, x, y, z] of [[2.4, 30, -40, 80], [1.2, -30, 40, -80]]) { const l = new T.DirectionalLight('#fff', i); l.position.set(x, y, z); scene.add(l) }
  board.add(mesh(new T.BoxGeometry(d.w, d.h, 1.6), mat('#1f5a3c', { roughness: 0.7 }), 0, 0, -0.8))
  if (d.barrier !== null) for (let y = -d.h / 2 + 2; y < d.h / 2 - 1; y += 3) board.add(mesh(new T.BoxGeometry(0.35, 1.6, 0.05), white, d.barrier, y, 0.03))
  // One material per net, so its copper can show the voltage
  const nets = new Map<number, T.MeshStandardMaterial>(), metal = (n: number | undefined) => { if (n === undefined || n < 0) return copper; if (!nets.has(n)) nets.set(n, copper.clone()); return nets.get(n)! }
  for (const [x1, y1, x2, y2, top, w, net] of d.traces) { const l = Math.hypot(x2 - x1, y2 - y1); if (l < 0.01) continue; const o = mesh(new T.BoxGeometry(l + w * 0.6, w, 0.08), metal(net), (x1 + x2) / 2, (y1 + y2) / 2, top ? 0.05 : -1.65); o.rotation.z = Math.atan2(y2 - y1, x2 - x1); board.add(o) }
  for (const [x, y, w, h] of d.smd ?? []) board.add(mesh(new T.BoxGeometry(w, h, 0.09), gold, x, y, 0.05))
  for (const p of d.pads) board.add(up(0.8, 1.9, gold, p[0], p[1], -0.8)); for (const v of d.vias) board.add(up(0.45, 1.9, gold, v[0], v[1], -0.8))
  for (const [x, y] of d.holes) board.add(up(3, 1.64, gold, x, y, -0.8), up(1.6, 1.7, mat('#e8edf0'), x, y, -0.8))
  const height: Partial<Record<Case, number>> = { resistor: 2.5, glass: 2.2, power: 2.6, disc: 3.3, led: 3.6, to92: 3.3, dip8: 6.2, dip6: 5, trimmer: 3.6, button: 4.4, ssop28: 6.3 }
  for (const q of d.parts) {
    const g = make(q.p); g.userData.ref = q.p.ref; g.position.set(q.x, q.y, 0); g.rotation.z = (q.r * Math.PI) / 180; board.add(g)
    const side = q.r % 180 !== 0, n = q.p.type === 'connector' ? (q.p.pins!.length * 2.54) / 2 + 1.4 : (height[caseOf(q.p)] ?? 3)
    const elko = q.p.type === 'capacitor' && q.p.value! >= 0.99e-6, off = elko ? 4 : n, l = label(q.p.ref, 5, 2, '#f3f6f2', 80), sideways = side && ['resistor', 'glass', 'power', 'disc', 'to92', 'trimmer'].includes(caseOf(q.p))
    l.position.set(q.x + (sideways ? off : 0), q.y + (sideways ? 0 : off), 0.12); if (sideways) l.rotation.z = Math.PI / 2; board.add(l)
  }
  const ctl = new OrbitControls(cam, ren.domElement); ctl.enableZoom = false; ctl.enablePan = false; ren.domElement.style.touchAction = 'pan-y'
  let queued = 0; const draw = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; ren.render(scene, cam) }) }
  cam.position.set(0, -60, 100)
  const ex = explore({ canvas: ren.domElement, cam, board, ctl, draw, onPick })
  const size = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; ren.setPixelRatio(Math.min(2, devicePixelRatio)); ren.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); ex.distance(2.05 * Math.max(d.h + 8, (d.w + 8) / cam.aspect)) }
  const ro = new ResizeObserver(size); ro.observe(el); ctl.addEventListener('change', draw); size()
  const cold = new T.Color('#2f6bff'), hot = new T.Color('#ffc21a')
  return {
    volts(v, low, high) { for (const [n, m] of nets) { if (v && v[n] !== undefined) { m.color.lerpColors(cold, hot, Math.max(0, Math.min(1, (v[n] - low) / (high - low || 1)))); m.emissive.copy(m.color); m.emissiveIntensity = 0.45 } else { m.color.copy(copper.color); m.emissiveIntensity = 0 } } draw() },
    mark: ex.mark,
    press(on) { for (const [n, o] of Object.entries(caps)) o.position.z = on[n] ? 3.9 : 4.6; draw() },
    light(on) { for (const [n, m] of Object.entries(lamps)) m.emissiveIntensity = Math.min(1.6, (on[n] ?? 0) / 5); draw() },
    flip() { board.rotation.y = board.rotation.y ? 0 : Math.PI; ex.zoom(1) },
    select: ex.select, zoom: ex.zoom,
    dispose() { ex.dispose(); ro.disconnect(); cancelAnimationFrame(queued); ctl.dispose(); scene.traverse((o) => { if (o instanceof T.Mesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose() } }); ren.dispose(); ren.domElement.remove() },
  }
}
export default function CircuitBoard({ board, leds, volts, range, broken, pressed, picked, onPick }: { pressed: Record<string, boolean>; board: Board; leds: Record<string, number>; volts: number[] | null; range: [number, number]; broken: string[]; picked: string | null; onPick: (ref: string | null) => void }) {
  const el = useRef<HTMLDivElement>(null), api = useRef<Api | null>(null), latest = useRef({ leds, volts, range, broken, pressed, picked, onPick }); latest.current = { leds, volts, range, broken, pressed, picked, onPick }
  useEffect(() => {
    try { api.current = build(el.current!, board, (r) => latest.current.onPick(r)); const now = latest.current; api.current.light(now.leds); api.current.volts(now.volts, ...now.range); api.current.mark(now.broken); api.current.press(now.pressed); api.current.select(latest.current.picked) } catch (e) { console.error(e); el.current!.textContent = 'Tampilan 3D tidak didukung di browser ini.' }
    return () => { api.current?.dispose(); api.current = null }
  }, [board])
  useEffect(() => { api.current?.light(leds); api.current?.volts(volts, ...range) }, [leds, volts, range])
  useEffect(() => { api.current?.mark(broken) }, [broken])
  useEffect(() => { api.current?.press(pressed) }, [pressed])
  useEffect(() => { api.current?.select(picked) }, [picked])
  const v = (x: number) => String(+x.toFixed(1)).replace('.', ',')
  return <div className="view">{volts && <p className="scale" title="Warna jalur mengikuti tegangan"><span>{v(range[0])} V</span><i /><span>{v(range[1])} V</span></p>}<div ref={el} className="canvas" role="img" aria-label="Papan PCB baru dalam 3D" /><button className="flip" onClick={() => api.current?.flip()}>Balik papan</button><div className="zoom"><button aria-label="Perbesar" onClick={() => api.current?.zoom(1.5)}>+</button><button aria-label="Perkecil" onClick={() => api.current?.zoom(1 / 1.5)}>−</button></div></div>
}
