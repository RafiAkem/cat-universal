'use client'
import { useEffect, useRef } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { explore } from '../lib/explore'
import { wireColor, type Jumpers, type Radio } from '../lib/radios'

type Data = { parts: { n: string; x: number; y: number; r: number }[]; pads: { p: string; x: number; y: number }[]; traces: number[][][]; vias: number[][] }
type Api = { set: (r: Radio, j: Jumpers) => void; led: (tx: boolean, rx: boolean, ptt: boolean) => void; flip: () => void; select: (ref: string | null) => void; zoom: (by: number) => void }

const mat = (c: string, o = {}) => new T.MeshStandardMaterial({ color: c, roughness: 0.55, ...o })
const mesh = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); return o }
const bands: Record<string, string[]> = {
  '390': ['#e8731a', '#f4f4f4', '#6b3a1e'], '1k': ['#6b3a1e', '#161616', '#c22d20'], '2.2k': ['#c22d20', '#c22d20', '#c22d20'], '4.7k': ['#f2c418', '#7a3fa0', '#c22d20'],
  '10k': ['#6b3a1e', '#161616', '#e8731a'], '47k': ['#f2c418', '#7a3fa0', '#e8731a'], '100k': ['#6b3a1e', '#161616', '#f2c418'],
}
const value: Record<string, string> = { R1: '4.7k', R2: '390', R3: '2.2k', R4: '10k', R5: '4.7k', R6: '10k', R7: '4.7k', R8: '47k', R9: '100k', R10: '2.2k', R11: '1k', R12: '1k', R13: '4.7k', R14: '10k', R15: '4.7k', R16: '10k', R17: '390' }

function build(el: HTMLDivElement, d: Data, onPick: (ref: string | null) => void): Api & { dispose: () => void } {
  const steel = mat('#c9ced3', { metalness: 0.7, roughness: 0.3 }), black = mat('#1d1f22'), gold = mat('#d2a640', { metalness: 0.7, roughness: 0.35 })
  const rod = (r: number, l: number, m: T.Material, x: number, z: number) => { const o = mesh(new T.CylinderGeometry(r, r, l, 20), m, x, 0, z); o.rotation.z = Math.PI / 2; return o }
  const up = (r: number, h: number, m: T.Material, x: number, y: number, z: number) => { const o = mesh(new T.CylinderGeometry(r, r, h, 24), m, x, y, z); o.rotation.x = Math.PI / 2; return o }
  const label = (txt: string, w: number, h: number, fg: string, size = 60) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = Math.round((256 * h) / w); const g = c.getContext('2d')!
    g.fillStyle = fg; g.font = `700 ${size}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 128, c.height / 2)
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
    return new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }))
  }
  const leads = (g: T.Group, p: number, z: number) => { for (const s of [-1, 1]) g.add(rod(0.28, p / 2 - 1.2, steel, s * (p / 4 + 0.6), z), up(0.28, z + 1.5, steel, (s * p) / 2, 0, (z - 1.5) / 2)) }
  const leds: Record<string, T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>> = {}
  const make = (n: string) => {
    const g = new T.Group()
    if (n[0] === 'R') {
      const b = mat('#dcc08c'); leads(g, 10.16, 1.5); g.add(rod(1, 5, b, 0, 1.5), rod(1.2, 1.2, b, -2.5, 1.5), rod(1.2, 1.2, b, 2.5, 1.5), rod(1.24, 0.5, gold, 2.5, 1.5))
      bands[value[n]].forEach((c, i) => g.add(rod(i ? 1.04 : 1.24, 0.5, mat(c), -2.5 + i * 1.25, 1.5)))
    } else if (n === 'D1') { leads(g, 7.62, 1.2); g.add(rod(0.95, 3.8, mat('#c9622b', { transparent: true, opacity: 0.88 }), 0, 1.2), rod(0.98, 0.7, mat('#141414'), 1.2, 1.2)) }
    else if (n[0] === 'U') {
      const k = n < 'U3' ? 4 : 3; g.add(mesh(new T.BoxGeometry(6.3, k * 2.54, 3.2), black, 0, 0, 2.2))
      for (const s of [-1, 1]) for (let i = 0; i < k; i++) { const y = (i - (k - 1) / 2) * 2.54; g.add(mesh(new T.BoxGeometry(0.7, 1.1, 0.25), steel, s * 3.5, y, 2), mesh(new T.BoxGeometry(0.25, 0.7, 3.6), steel, s * 3.81, y, 0.2)) }
      g.add(up(0.45, 0.1, mat('#8b9096'), -2.3, k * 1.27 - 1, 3.82)); const l = label(k === 4 ? '6N137' : 'CNY17-4', 5.6, 1.8, '#d9dde1', 54); l.position.set(0, -0.8, 3.84); g.add(l)
      const led = new T.Mesh(new T.SphereGeometry(0.6, 20, 14), new T.MeshBasicMaterial({ color: '#3a2020' })); led.position.set(0, 1.4, 3.8); g.add(led); leds[n] = led
    } else if (n[0] === 'Q') {
      const s = new T.Shape(); s.absarc(0, 0, 2.4, -0.62, Math.PI + 0.62, false); s.closePath()
      g.add(mesh(new T.ExtrudeGeometry(s, { depth: 4.6, bevelEnabled: false }), black, 0, 0, 3)); for (const i of [-1, 0, 1]) g.add(up(0.25, 4.5, steel, i * 2.54, 0, 1))
    } else if (n === 'C3' || n === 'C4') { g.add(up(2.5, 9, mat('#23405e'), 0, 0, 5), up(2.3, 0.1, steel, 0, 0, 9.55), mesh(new T.BoxGeometry(0.3, 1.8, 8.8), mat('#dfe4e8'), 2.42, 0, 5)) }
    else if (n[0] === 'C') { const o = up(2.5, 1.8, mat('#cf8b3a'), 0, 0, 3.8); o.rotation.set(0, 0, 0); g.add(o); for (const s of [-1, 1]) g.add(up(0.25, 4, steel, s * 2.5, 0, 0.8)) }
    else if (n === 'PS1') { g.add(mesh(new T.BoxGeometry(11.6, 6, 10), mat('#17191c'), 0, 0, 5.4)); const l = label('B0505S-1W', 10.5, 2.6, '#d9dde1', 36); l.position.set(0, 0, 10.45); g.add(l) }
    else { const k = ({ J1: 6, J2: 8, P1: 8, P2: 8, JP1: 3, JP2: 3 } as Record<string, number>)[n] ?? 2; for (let i = 0; i < k; i++) { const x = (i - (k - 1) / 2) * 2.54; g.add(mesh(new T.BoxGeometry(2.5, 2.5, 2.5), black, x, 0, 1.25), mesh(new T.BoxGeometry(0.64, 0.64, 9), gold, x, 0, 3)) } }
    return g
  }
  const ren = new T.WebGLRenderer({ antialias: true, alpha: true }); el.append(ren.domElement)
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(32, 1, 1, 700), board = new T.Group(); cam.up.set(0, 0, 1); scene.add(board, new T.HemisphereLight('#ffffff', '#8a8f96', 2.2))
  for (const [i, x, y, z] of [[2.4, 30, -40, 80], [1.2, -30, 40, -80]]) { const l = new T.DirectionalLight('#fff', i); l.position.set(x, y, z); scene.add(l) }
  board.add(mesh(new T.BoxGeometry(100, 72, 1.6), mat('#1f5a3c', { roughness: 0.7 }), 0, 0, -0.8))
  const silk = (s: string, x: number, y: number, w = 6.5) => { const l = label(s, w, w * 0.4, '#f3f6f2', 76); l.position.set(x, y, 0.12); board.add(l) }
  const copper = mat('#c08a45', { metalness: 0.3 }), white = mat('#f3f6f2')
  for (let y = -34; y < 35; y += 3) board.add(mesh(new T.BoxGeometry(0.35, 1.6, 0.05), white, -14, y, 0.03))
  for (const r of d.traces) for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i]; if (!a[0] || !b[0] || a[3] !== b[3]) continue; const l = Math.hypot(b[1] - a[1], b[2] - a[2]); if (l < 0.01) continue
    const o = mesh(new T.BoxGeometry(l + 0.3, 0.5, 0.08), copper, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, a[3] ? 0.05 : -1.65); o.rotation.z = Math.atan2(b[2] - a[2], b[1] - a[1]); board.add(o)
  }
  for (const p of d.pads) board.add(up(0.85, 1.9, gold, p.x, p.y, -0.8)); for (const v of d.vias) board.add(up(0.4, 1.9, gold, v[0], v[1], -0.8))
  const at = (n: string) => d.pads.find((p) => p.p === n)!
  for (const p of d.parts) {
    const g = make(p.n); g.userData.ref = p.n; g.position.set(p.x, p.y, 0); g.rotation.z = (p.r * Math.PI) / 180; board.add(g)
    if (p.n[0] === 'U') silk(p.n, p.x + (p.n < 'U3' ? 0 : 0), p.y + (p.n < 'U3' ? 6.4 : 5.2)); else if (/^(P1|P2|J1|J2)$/.test(p.n)) silk(p.n, p.x, p.y + (p.n === 'J1' ? 9 : 11.7)); else if (p.n.startsWith('JP')) silk(p.n, p.x, p.y - 2.9)
  }
  for (const [n, a] of [['JP1.N', 'N'], ['JP1.I', 'I'], ['JP2.N', 'N'], ['JP2.I', 'I']]) silk(a, at(n).x, at(n).y + 2.6, 5)
  for (let i = 1; i < 9; i++) silk(String(i), at('P2.R' + i).x + 3, at('P2.R' + i).y, 5)
  silk('PC', -46, -32, 9); silk('RADIO', 42, -32, 12)
  const caps = [0, 1, 2, 3].map(() => { const o = mesh(new T.BoxGeometry(5, 2.5, 5), mat('#b5442a'), 0, 0, 5.4); board.add(o); return o })
  const wires = new T.Group(); board.add(wires)
  const ctl = new OrbitControls(cam, ren.domElement); ctl.enableZoom = false; ctl.enablePan = false; ren.domElement.style.touchAction = 'pan-y'
  let queued = 0; const draw = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; ren.render(scene, cam) }) }
  cam.position.set(0, -70, 120)
  const ex = explore({ canvas: ren.domElement, cam, board, ctl, draw, onPick })
  const size = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; ren.setPixelRatio(Math.min(2, devicePixelRatio)); ren.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); ex.distance(142 * Math.max(1, 1.5 / cam.aspect)) }
  const ro = new ResizeObserver(size); ro.observe(el); ctl.addEventListener('change', draw); size()
  return {
    set(r, j) {
      wires.traverse((o) => { if (o instanceof T.Mesh) o.geometry.dispose() }); wires.clear()
      for (const w of r.patch) {
        const a = at('P1.' + w.from), b = at('P2.R' + w.pin), m = mat(wireColor[w.from]), z = 13 + Math.abs(a.y - b.y) * 0.25
        const c = new T.CubicBezierCurve3(new T.Vector3(a.x, a.y, 7), new T.Vector3(a.x, a.y, z + 3), new T.Vector3(b.x, b.y, z + 3), new T.Vector3(b.x, b.y, 7))
        wires.add(new T.Mesh(new T.TubeGeometry(c, 32, 0.6, 10), m), mesh(new T.BoxGeometry(2.3, 2.3, 6), black, a.x, a.y, 6), mesh(new T.BoxGeometry(2.3, 2.3, 6), black, b.x, b.y, 6))
      }
      for (const [i, n] of ['JP1', 'JP2'].entries()) { const a = at(n + '.COM'), b = at(n + (j[i] ? '.I' : '.N')); caps[i].position.set((a.x + b.x) / 2, a.y, 5.4) }
      for (const [i, n] of ['JP3', 'JP4'].entries()) { const a = at(n + '.A'), b = at(n + '.B'); caps[i + 2].position.set((a.x + b.x) / 2, a.y, 5.4); caps[i + 2].visible = !!j[i + 2] }
      draw()
    },
    led(tx, rx, ptt) { for (const [n, on] of [['U1', tx], ['U2', rx], ['U3', ptt]] as const) leds[n].material.color.set(on ? '#ff3b2f' : '#3a2020'); draw() },
    flip() { board.rotation.y = board.rotation.y ? 0 : Math.PI; ex.zoom(1) },
    select: ex.select, zoom: ex.zoom,
    dispose() { ex.dispose(); ro.disconnect(); cancelAnimationFrame(queued); ctl.dispose(); ren.dispose(); ren.domElement.remove() },
  }
}

export default function Board({ radio, jumpers, leds, picked, onPick }: { radio: Radio; jumpers: Jumpers; leds: [boolean, boolean, boolean]; picked: string | null; onPick: (ref: string | null) => void }) {
  const el = useRef<HTMLDivElement>(null), api = useRef<Api | null>(null), latest = useRef({ radio, jumpers, leds, picked, onPick }); latest.current = { radio, jumpers, leds, picked, onPick }
  useEffect(() => {
    let off = false, made: ReturnType<typeof build> | null = null
    fetch('data/board.json').then((r) => r.json()).then((d) => { if (off || !el.current) return; try { made = build(el.current, d, (r) => latest.current.onPick(r)) } catch { el.current.textContent = 'Tampilan 3D tidak didukung di browser ini.'; return } api.current = made; made.set(latest.current.radio, latest.current.jumpers); made.led(...latest.current.leds); made.select(latest.current.picked) })
    return () => { off = true; made?.dispose(); api.current = null }
  }, [])
  useEffect(() => { api.current?.set(radio, jumpers) }, [radio, jumpers])
  useEffect(() => { api.current?.led(...leds) }, [leds[0], leds[1], leds[2]])
  useEffect(() => { api.current?.select(picked) }, [picked])
  return <div className="view"><div ref={el} className="canvas" role="img" aria-label={`Papan dengan setting ${radio.name}`} /><button className="flip" onClick={() => api.current?.flip()}>Balik papan</button><div className="zoom"><button aria-label="Perbesar" onClick={() => api.current?.zoom(1.5)}>+</button><button aria-label="Perkecil" onClick={() => api.current?.zoom(1 / 1.5)}>−</button></div></div>
}
