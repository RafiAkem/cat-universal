'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import type { Design, Sim, Step } from '../lib/designer'
import type { Job } from '../lib/jobs'

const CircuitBoard = dynamic(() => import('./CircuitBoard'), { ssr: false, loading: () => <div className="view" /> })
const examples = ['LED kedip 1 kali per detik, 5 V', 'Saklar transistor untuk menyalakan LED dari sinyal 3,3 V', 'PTT radio lewat optocoupler dari sinyal 5 V', 'Interface CAT radio Kenwood dari port serial DB9']
const stepText: Record<Step, string> = { design: 'AI merancang rangkaian', simulate: 'Menjalankan simulasi', layout: 'Menyusun PCB dan memeriksa jalurnya', repair: 'AI memperbaiki rangkaian' }
const files = [['gerber.zip', 'Gerber', 'Untuk pesan cetak PCB'], ['kicad.zip', 'Papan KiCad', 'Untuk mengubah PCB'], ['skema.svg', 'Skema SVG', 'Untuk dibagikan'], ['komponen.csv', 'Daftar komponen', 'Untuk belanja']]
const num = (v: number) => String(+v.toFixed(Math.abs(v) < 1 ? 2 : 1)).replace('-0', '0').replace('.', ',')
const colors = ['#9a5b2c', '#1b6e3c', '#7a3fa0', '#b42318', '#0f172a']
const PLAY_SECONDS = 8, ROW = 58

function Scope({ sim, t, setT }: { sim: Sim; t: number; setT: (f: (t: number) => number) => void }) {
  const [playing, setPlaying] = useState(false), [width, setWidth] = useState(0), cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!playing) return
    let id = 0, last = performance.now()
    const tick = (n: number) => { const dt = Math.min(0.1, (n - last) / 1000); last = n; setT((x) => (x + dt / PLAY_SECONDS) % 1); id = requestAnimationFrame(tick) }
    id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id)
  }, [playing, setT])
  useEffect(() => { const c = cv.current!, o = new ResizeObserver(() => setWidth(c.clientWidth)); o.observe(c); return () => o.disconnect() }, [])
  useEffect(() => {
    const c = cv.current!; if (!width) return
    const d = Math.min(2, devicePixelRatio), H = sim.traces.length * ROW, g = c.getContext('2d')!, x0 = 128, w = width - x0 - 14; c.width = width * d; c.height = H * d; g.setTransform(d, 0, 0, d, 0, 0)
    sim.traces.forEach((q, i) => {
      const hi = Math.max(1, ...q.data), lo = Math.min(0, ...q.data), y = (v: number) => i * ROW + 48 - ((v - lo) / (hi - lo)) * 36, n = q.data.length
      g.fillStyle = '#0f172a'; g.font = '600 13px system-ui'; g.fillText(q.name, 14, i * ROW + 26); g.fillStyle = '#5b687b'; g.font = '13px system-ui'; g.fillText(`${num(q.data[Math.min(n - 1, Math.floor(t * n))])} ${q.unit}`, 14, i * ROW + 43)
      if (i) { g.strokeStyle = 'rgba(15,23,42,.1)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, i * ROW); g.lineTo(width, i * ROW); g.stroke() }
      g.strokeStyle = colors[i % colors.length]; g.lineWidth = 1.5; g.beginPath(); q.data.forEach((v, j) => g[j ? 'lineTo' : 'moveTo'](x0 + (j / n) * w, y(v))); g.stroke()
    })
    g.strokeStyle = '#0f172a'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + t * w, 0); g.lineTo(x0 + t * w, H); g.stroke()
  }, [t, sim, width])
  const s = t * sim.end
  return <div className="panel"><div className="bar"><button className="primary" onClick={() => setPlaying(!playing)}>{playing ? 'Jeda' : 'Putar'}</button><input type="range" min={0} max={999} value={Math.round(t * 999)} onChange={(e) => { const v = +e.target.value / 1000; setPlaying(false); setT(() => v) }} aria-label="Posisi simulasi" /><span className="time">{sim.end < 1 ? `${num(s * 1000)} ms` : `${num(s)} detik`}</span></div><canvas ref={cv} style={{ height: sim.traces.length * ROW }} role="img" aria-label="Grafik tegangan dan arus" /></div>
}

function Outcome({ id, d }: { id: string; d: Design }) {
  const { circuit: c, sim, built } = d, [t, setT] = useState(0.5), url = (f: string) => `api/circuit/${id}/${f}`
  const leds = useMemo(() => Object.fromEntries(sim.traces.filter((q) => q.unit === 'mA').map((q) => [q.name, q.data[Math.min(q.data.length - 1, Math.floor(t * q.data.length))]])), [sim, t])
  return (
    <div data-testid="result">
      <section><h2>{c.title}</h2><p className="mut">{c.summary}</p>
        <div className="work"><CircuitBoard board={built.board} leds={leds} /><div className="setup"><h2>Hasil simulasi</h2><ul className="tests">{sim.checks.map((x) => <li key={x.text + x.target}><b className={x.pass ? 'ok' : 'bad'}>{x.pass ? 'Lolos' : 'Gagal'}</b> {x.text}<small>{x.target}: {num(x.low) === num(x.high) ? num(x.low) : `${num(x.low)} sampai ${num(x.high)}`} {x.unit}, batas {num(x.min)} sampai {num(x.max)} {x.unit}</small></li>)}</ul>
          <h2>Papan</h2><p>{built.board.w} x {built.board.h} mm, dua lapis. Jarak antar jalur minimal {num(built.gap)} mm.{built.isolation !== null && ` Jarak isolasi ${num(built.isolation)} mm.`}</p></div></div>
      </section>
      <section><h2>Simulasi</h2><Scope sim={sim} t={t} setT={setT} /><p className="mut">Dihitung dengan ngspice memakai model komponen tipikal. Sinyal masukan dan beban di sini adalah model.</p></section>
      <section><h2>Skema</h2><a className="sheet" href={url('skema.svg')} target="_blank"><img src={url('skema.svg')} alt={`Skema ${c.title}`} /></a></section>
      <section><h2>PCB</h2><p className="mut">Hijau terang adalah jalur tembaga. Area besar di belakang adalah ground.</p><a className="sheet pcb" href={url('pcb.svg')} target="_blank"><img src={url('pcb.svg')} alt={`Jalur PCB ${c.title}`} /></a></section>
      <section className="split">
        <div><h2>Komponen</h2><table><thead><tr><th>Komponen</th><th>Jumlah</th><th>Kode dan fungsi</th></tr></thead><tbody>{built.bom.map((b) => <tr key={b.name + b.note}><td>{b.name}<small>{b.note}</small></td><td>{b.refs.length}</td><td>{b.purpose.map((p) => <div key={p}>{p}</div>)}</td></tr>)}</tbody></table></div>
        <div><h2>Unduh</h2><ul className="files">{files.map(([f, n, x]) => <li key={f}><a href={url(f)} download={f}>{n}</a><small>{x}</small></li>)}</ul>
          <h2>Sebelum dirakit</h2><ul className="checks">{c.notes.map((n) => <li key={n}>{n}</li>)}<li>Rangkaian ini baru lolos simulasi. Coba dulu di breadboard.</li><li>Cocokkan urutan kaki komponen dengan datasheet.</li><li>Berkas dihapus dari server setelah sekitar 6 jam. Unduh yang diperlukan.</li></ul></div>
      </section>
    </div>
  )
}

export default function Builder() {
  const [text, setText] = useState(''), [id, setId] = useState(''), [job, setJob] = useState<Job | null>(null), [error, setError] = useState(''), [seconds, setSeconds] = useState(0), [sending, setSending] = useState(false)
  const busy = sending || job?.state === 'busy'
  const send = async () => {
    setSending(true); setError(''); setJob(null); setSeconds(0)
    const r = await fetch('api/circuit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }).catch(() => null), d = await r?.json().catch(() => null)
    if (r?.ok) { setId(d.id); setJob({ state: 'busy', step: 'design', attempt: 1 }) } else setError(d?.error ?? 'Tidak bisa terhubung ke server.')
    setSending(false)
  }
  const waiting = job?.state === 'busy'
  useEffect(() => {
    if (!waiting) return
    let misses = 0, off = false; const start = Date.now(), clock = setInterval(() => setSeconds(Math.round((Date.now() - start) / 1000)), 1000)
    const poll = setInterval(async () => {
      const r = await fetch('api/circuit/' + id).catch(() => null), d = await r?.json().catch(() => null); if (off) return
      if (r?.ok && d) { misses = 0; if (d.state === 'failed') { setError(d.error); setJob(null) } else setJob(d) } else if (r?.status === 404 || ++misses > 5) { setError(d?.error ?? 'Koneksi ke server terputus.'); setJob(null) }
    }, 1500)
    return () => { off = true; clearInterval(clock); clearInterval(poll) }
  }, [waiting, id])
  return (
    <>
      <form className="ask" onSubmit={(e) => { e.preventDefault(); if (!busy) send() }}>
        <label htmlFor="need">Rangkaian apa yang kamu butuhkan?</label>
        <textarea id="need" rows={3} maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="examples"><span>Contoh</span>{examples.map((x) => <button type="button" key={x} disabled={busy} onClick={() => setText(x)}>{x}</button>)}</div>
        <button className="primary" disabled={busy || text.trim().length < 8}>{busy ? 'Membuat...' : 'Buat rangkaian'}</button>
        <p className="mut">Bisa memakai resistor, kapasitor, LED, dioda, transistor NPN, NE555, optocoupler, pin header, dan DB9, untuk DC 3 sampai 12 V. Permintaanmu dikirim ke layanan AI.</p>
        {job?.state === 'busy' && <p className="progress" role="status">{stepText[job.step]}{job.attempt > 1 && `, percobaan ${job.attempt}`}. <span>{seconds} detik</span></p>}
        {error && <p className="bad" role="alert">{error}</p>}
      </form>
      {job?.state === 'done' && <Outcome key={id} id={id} d={job.result} />}
    </>
  )
}
