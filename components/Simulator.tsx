'use client'
import { useEffect, useRef, useState } from 'react'
import type { Radio } from '../lib/radios'
import { useTextScale } from './TextSize'

export type Run = { end: number; t: number[]; cmdOk: boolean; replyOk: boolean; radio: [number, number][]; pc: [number, number][]; sig: Record<string, string> }
const RUN_SECONDS = 9
const unpack = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
export const volts = (b: number) => b / 25 - 2

export default function Simulator({ run, radio, onLeds }: { run: Run; radio: Radio; onLeds: (l: [boolean, boolean, boolean]) => void }) {
  const [t, setT] = useState(run.end), [playing, setPlaying] = useState(false), cv = useRef<HTMLCanvasElement>(null)
  const sig = useRef<Record<string, Uint8Array>>({}), src = useRef<Run | null>(null), [width, setWidth] = useState(0), em = useTextScale(), row = Math.round(54 * em)
  if (src.current !== run) { src.current = run; sig.current = Object.fromEntries(Object.entries(run.sig).map(([k, v]) => [k, unpack(v)])) }
  const hasPtt = radio.patch.some((p) => p.from === 'PTT')
  const at = (k: string) => { const s = sig.current[k]; return volts(s[Math.min(s.length - 1, Math.floor((t / run.end) * s.length))]) }
  useEffect(() => { setT(run.end); setPlaying(false) }, [run])
  useEffect(() => {
    if (!playing) return
    let id = 0, last = performance.now()
    const tick = (n: number) => { const dt = Math.min(0.1, (n - last) / 1000); last = n; setT((x) => { const y = x + (dt / RUN_SECONDS) * run.end; if (y >= run.end) { setPlaying(false); return run.end } return y }); id = requestAnimationFrame(tick) }
    id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id)
  }, [playing, run])
  const tx = at('txd') > 2.5, rx = at('rxd') < 2.5, ptt = hasPtt && at('ptt') < 1
  useEffect(() => { onLeds([tx, rx, ptt]) }, [tx, rx, ptt, onLeds])
  // Drawn text does not change by itself when the typeface arrives late
  const [ready, setReady] = useState(false)
  useEffect(() => { const c = cv.current!, o = new ResizeObserver(() => setWidth(c.clientWidth)); o.observe(c); document.fonts.ready.then(() => setReady(true)); return () => o.disconnect() }, [])
  const rows = [['TXD komputer', 'txd'], ['DATA IN radio', 'din'], ['DATA OUT radio', 'dout'], ['RXD komputer', 'rxd'], ...(hasPtt ? [['PTT', 'ptt']] : [])]
  useEffect(() => {
    const c = cv.current!; if (!width) return
    const d = Math.min(2, devicePixelRatio), H = rows.length * row, font = getComputedStyle(document.body).fontFamily, g = c.getContext('2d')!; c.width = width * d; c.height = H * d; g.setTransform(d, 0, 0, d, 0, 0)
    const x0 = Math.round(142 * em), w = width - x0 - 14
    rows.forEach(([name, k], i) => {
      const s = sig.current[k], y = (b: number) => (i * 54 + 45 - Math.max(-0.3, Math.min(1.1, volts(b) / 5)) * 34) * em
      g.fillStyle = '#13211c'; g.font = `600 ${15 * em}px ${font}`; g.fillText(name, 14, (i * 54 + 24) * em); g.fillStyle = '#465650'; g.font = `${15 * em}px ${font}`; g.fillText(at(k).toFixed(1).replace('-0.0', '0.0').replace('.', ',') + ' V', 14, (i * 54 + 43) * em)
      if (i) { g.strokeStyle = '#d8e0dc'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, i * row); g.lineTo(width, i * row); g.stroke() }
      for (const [col, n] of [['#a9b6b0', s.length], ['#94501d', Math.floor((t / run.end) * s.length)]] as const) { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); for (let j = 0; j < n; j++) g[j ? 'lineTo' : 'moveTo'](x0 + (j / s.length) * w, y(s[j])); g.stroke() }
    })
    g.strokeStyle = '#13211c'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x0 + (t / run.end) * w, 0); g.lineTo(x0 + (t / run.end) * w, H); g.stroke()
  }, [t, run, width, hasPtt, em, row, ready])
  const show = (b: [number, number][]) => { const v = b.filter((x) => x[0] <= t).map((x) => x[1]); return v.length ? (radio.ascii ? v.map((c) => (c > 31 && c < 127 ? String.fromCharCode(c) : `[${c.toString(16).padStart(2, '0')}]`)).join('') : v.map((c) => c.toString(16).padStart(2, '0').toUpperCase()).join(' ')) : '-' }
  const [t1, t2, t3] = run.t, status = t >= run.end ? 'Selesai' : t < t1 ? 'Siaga' : t < t2 ? 'Komputer mengirim perintah' : t < t3 ? 'Radio mengirim jawaban' : hasPtt ? 'Menguji PTT' : 'Selesai'
  return (
    <div className="panel">
      <div className="heard">
        <div><h3>Radio menerima</h3><p className={run.cmdOk ? 'ok sign' : 'bad sign'} data-testid="cmd">{run.cmdOk ? 'Perintah terbaca' : 'Perintah tidak terbaca'}</p><p className="mut">{radio.command}</p><p className="mono" data-testid="radio">{show(run.radio)}</p></div>
        <div><h3>Komputer menerima</h3><p className={run.replyOk ? 'ok sign' : 'bad sign'} data-testid="reply">{run.replyOk ? 'Jawaban terbaca' : 'Jawaban tidak terbaca'}</p><p className="mut">{radio.reply}</p><p className="mono" data-testid="pc">{show(run.pc)}</p></div>
      </div>
      <div className="bar"><button className="primary" onClick={() => { if (!playing && t >= run.end) setT(0); setPlaying(!playing) }}>{playing ? 'Jeda' : 'Putar'}</button><input type="range" min={0} max={1000} value={Math.round((t / run.end) * 1000)} onChange={(e) => { setPlaying(false); setT((+e.target.value / 1000) * run.end) }} aria-label="Posisi simulasi" /><span className="status">{status}</span></div>
      <canvas ref={cv} style={{ height: rows.length * row }} aria-label="Grafik tegangan" role="img" />
    </div>
  )
}
