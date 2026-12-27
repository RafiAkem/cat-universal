'use client'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import type { Built, Design, Sim } from '../lib/designer'
import { describe, type Circuit } from '../lib/circuit'
import { kinds, type Info } from '../lib/explain'
import { applyChanges, canChange, none, step, type Changes } from '../lib/whatif'
import type { JobView } from '../app/api/circuit/[id]/route'
import type { Listed } from '../lib/jobs'
import PartInfo from './PartInfo'
import Progress from './Progress'
import { useTextScale } from './TextSize'
import SimLab, { valueOf } from './SimLab'

const CircuitBoard = dynamic(() => import('./CircuitBoard'), { ssr: false, loading: () => <div className="view" /> })
const PcbEditor = dynamic(() => import('./PcbEditor'), { ssr: false, loading: () => <div className="panel empty">Memuat papan...</div> })
const examples = ['LED kedip 1 kali per detik, 5 V', 'Saklar transistor untuk menyalakan LED dari sinyal 3,3 V', 'PTT radio lewat optocoupler dari sinyal 5 V', 'Interface CAT radio Kenwood dari port serial DB9', 'USB ke TTL 5 V dengan IC FT232RL, ada lampu kirim dan terima']
const files = [['skema.svg', 'Gambar skema', 'Untuk dilihat atau dicetak.'], ['komponen.csv', 'Daftar belanja komponen', 'Bisa dibuka di Excel.'], ['gerber.zip', 'Berkas untuk mencetak PCB', 'Berkas Gerber. Kirim ke tempat cetak PCB.'], ['kicad.zip', 'Berkas KiCad', 'Hanya untuk mengubah PCB di komputer dengan program KiCad.']]
const num = (v: number) => String(+v.toFixed(Math.abs(v) < 1 ? 2 : 1)).replace('.', ',')
const colors = ['#94501d', '#17633a', '#7a3fa0', '#b3261e', '#13211c']
const PLAY_SECONDS = 8

type Clock = { sim: Sim; t: number; setT: (f: (t: number) => number) => void; playing: boolean; setPlaying: (on: boolean) => void }
/** Moves through the simulated time. Shown under the board and above the graph, both on the same clock. */
function Player({ sim, t, setT, playing, setPlaying }: Clock) {
  const s = t * sim.end
  return <div className="bar made-play"><button type="button" onClick={() => setPlaying(!playing)}>{playing ? 'Jeda' : 'Jalankan simulasi'}</button><input type="range" min={0} max={999} value={Math.round(t * 999)} onChange={(e) => { const v = +e.target.value / 1000; setPlaying(false); setT(() => v) }} aria-label="Posisi simulasi" /><span className="time">{sim.end < 1 ? `${num(s * 1000)} ms` : `${num(s)} detik`}</span></div>
}
function Scope({ sim, t }: { sim: Sim; t: number }) {
  const [width, setWidth] = useState(0), [font, setFont] = useState(''), cv = useRef<HTMLCanvasElement>(null), size = 17 * useTextScale(), row = Math.round(size * 4.25)
  useEffect(() => { const c = cv.current!, o = new ResizeObserver(() => setWidth(c.clientWidth)); o.observe(c); document.fonts.ready.then(() => setFont(getComputedStyle(document.body).fontFamily)); return () => o.disconnect() }, [])
  useEffect(() => {
    const c = cv.current!; if (!width || !font) return
    const d = Math.min(2, devicePixelRatio), H = sim.traces.length * row, g = c.getContext('2d')!, bold = `700 ${size}px ${font}`, normal = `${size}px ${font}`; c.width = width * d; c.height = H * d; g.setTransform(d, 0, 0, d, 0, 0)
    // As wide as the longest name or value, so the lines do not shift while it plays
    const wide = Math.max(...sim.traces.flatMap((q) => { g.font = bold; const n = g.measureText(q.name).width; g.font = normal; return [n, ...[Math.min(...q.data), Math.max(...q.data)].map((v) => g.measureText(`${num(v)} ${q.unit}`).width)] })), left = Math.min(wide, width * 0.4), x0 = left + 32, w = width - x0 - 16
    sim.traces.forEach((q, i) => {
      const hi = Math.max(1, ...q.data), lo = Math.min(0, ...q.data), y = (v: number) => (i + 0.8) * row - ((v - lo) / (hi - lo)) * row * 0.6, n = q.data.length
      g.fillStyle = '#13211c'; g.font = bold; g.fillText(q.name, 16, (i + 0.42) * row, left); g.font = normal; g.fillText(`${num(q.data[Math.min(n - 1, Math.floor(t * n))])} ${q.unit}`, 16, (i + 0.78) * row, left)
      if (i) { g.strokeStyle = '#d8e0dc'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, i * row); g.lineTo(width, i * row); g.stroke() }
      g.strokeStyle = colors[i % colors.length]; g.lineWidth = 2.5; g.lineJoin = 'round'; g.beginPath(); q.data.forEach((v, j) => g[j ? 'lineTo' : 'moveTo'](x0 + (j / n) * w, y(v))); g.stroke()
    })
    g.strokeStyle = '#13211c'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + t * w, 0); g.lineTo(x0 + t * w, H); g.stroke()
  }, [t, sim, width, row, size, font])
  return <canvas ref={cv} style={{ height: sim.traces.length * row }} role="img" aria-label="Grafik tegangan dan arus" />
}
const Up = () => <a className="made-up" href="#hasil">Kembali ke atas</a>
/** A link to something inside a closed fold opens it first, so the browser can scroll there. */
const unfold = (e: React.MouseEvent) => { const hash = (e.target as Element).closest('a')?.getAttribute('href'), fold = hash?.[0] === '#' && document.getElementById(hash.slice(1))?.closest('details'); if (fold) fold.open = true }

function explain(c: Circuit, ref: string, volts: Record<string, number>, amps: Record<string, number>): Info | null {
  const p = c.parts.find((x) => x.ref === ref); if (!p) return null
  const links = c.nets.flatMap((n) => n.pins.filter((q) => q.startsWith(ref + '.')).map((q) => { const pin = q.split('.')[1]; return { pin: p.type === 'connector' ? `${pin} ${p.pins![+pin - 1]}` : pin, to: `ke ${n.pins.filter((x) => x !== q).map((x) => x.replace('.', ' pin ')).join(', ')}${n.name in volts ? `, sekarang ${num(volts[n.name])} V` : ''}` } }))
  return { ref, ...describe(p), what: kinds[p.type], purpose: p.purpose, links, now: ref in amps ? `Arus di simulasi sekarang ${num(amps[ref])} mA.` : undefined }
}
function Outcome({ id, d, unsaved: atFirst, onAgain }: { id: string; d: Design; unsaved?: boolean; onAgain: () => void }) {
  // The version makes the browser fetch the drawings and files again after the board changed
  const [made, setMade] = useState(d), { circuit: base, built } = made, [version, setVersion] = useState(0), [moving, setMoving] = useState(false), [unsaved, setUnsaved] = useState(!!atFirst), [picked, setPicked] = useState<string | null>(null), [t, setT] = useState(0.5), [playing, setPlaying] = useState(false), url = (f: string) => `api/circuit/${id}/${f}${version ? `?v=${version}` : ''}`
  const [changes, setChanges] = useState<Changes>(none), [tried, setTried] = useState<{ key: string; sim: Sim } | null>(null), [failed, setFailed] = useState('')
  const c = useMemo(() => applyChanges(base, changes)?.circuit ?? base, [base, changes]), key = JSON.stringify(changes), plain = key === JSON.stringify(none) && !!made.sim.live, sim = plain ? made.sim : (tried?.sim ?? made.sim), busy = !plain && tried?.key !== key && !failed
  useEffect(() => {
    if (!playing) return
    let id = 0, last = performance.now()
    const tick = (n: number) => { const dt = Math.min(0.1, (n - last) / 1000); last = n; setT((x) => (x + dt / PLAY_SECONDS) % 1); id = requestAnimationFrame(tick) }
    id = requestAnimationFrame(tick); return () => cancelAnimationFrame(id)
  }, [playing])
  // The server only answers with a new board once it is on disk
  const onBuilt = (b: Built) => { setMade((m) => ({ ...m, built: b })); setVersion((v) => v + 1); setUnsaved(false) }
  useEffect(() => {
    setFailed(''); if (plain) { setTried(null); return }
    const a = new AbortController(); let timer: ReturnType<typeof setTimeout>, tries = 0
    const go = async () => {
      const r = await fetch(`api/circuit/${id}/simulate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: key, signal: a.signal }).catch(() => null), x = await r?.json().catch(() => null)
      if (a.signal.aborted) return
      if (r?.ok) setTried({ key, sim: x }); else if (r?.status === 429 && ++tries < 5) timer = setTimeout(go, 1500); else setFailed(x?.error ?? 'Tidak bisa terhubung ke server. Coba lagi.')
    }
    timer = setTimeout(go, 250); return () => { a.abort(); clearTimeout(timer) }
  }, [key, plain, id])
  const save = async () => {
    const r = await fetch(`api/circuit/${id}/layout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ w: built.board.w, h: built.board.h, parts: built.board.parts.map((q) => ({ ref: q.p.ref, x: q.x, y: q.y, r: q.r })), values: changes.values }) }).catch(() => null), x = await r?.json().catch(() => null)
    if (!r?.ok) return (x?.error as string) ?? 'Tidak bisa terhubung ke server. Coba lagi.'
    setMade((m) => ({ ...m, circuit: x.circuit, sim: x.sim, built: x.built })); setVersion((v) => v + 1); setUnsaved(false); setChanges((k) => ({ ...k, values: {} })); return null
  }
  // What the circuit does at the chosen moment
  const at = (a: number[]) => a[Math.min(a.length - 1, Math.floor(t * a.length))], live = sim.live
  const now = useMemo(() => { const f = (o: Record<string, number[]>) => Object.fromEntries(Object.entries(o).map(([k, a]) => [k, at(a)])); return live ? { volts: f(live.nets), amps: f(live.parts) } : { volts: {}, amps: {} } }, [live, t])
  const leds = useMemo(() => Object.fromEntries(c.parts.filter((p) => p.type === 'led').map((p) => [p.ref, now.amps[p.ref] ?? at(sim.traces.find((q) => q.name === p.ref)?.data ?? [0])])), [c, now, sim])
  const range = useMemo<[number, number]>(() => { const all = live ? Object.values(live.nets).flat() : [0]; return [Math.min(0, ...all), Math.max(1, ...all)] }, [live]), perNet = useMemo(() => (live ? c.nets.map((n) => now.volts[n.name]) : null), [live, c, now]), broken = useMemo(() => (sim.broken ?? []).map((b) => b.ref), [sim])
  // The contacts of a pressed button are at the same voltage
  const pressed = useMemo(() => Object.fromEntries(c.parts.filter((p) => p.type === 'button').map((p) => { const v = (x: string) => now.volts[c.nets.find((n) => n.pins.includes(`${p.ref}.${x}`))?.name ?? ''] ?? 0; return [p.ref, changes.hold[p.ref] ? changes.hold[p.ref] === 'high' : Math.abs(v('A') - v('B')) < 0.05] })), [c, now, changes])
  const part = c.parts.find((p) => p.ref === picked), adjust = (by: 1 | -1) => { const v = step(part!, by), { [part!.ref]: _, ...rest } = changes.values; setChanges({ ...changes, values: v === base.parts.find((p) => p.ref === part!.ref)!.value ? rest : { ...rest, [part!.ref]: v } }) }
  const clock = { sim, t, setT, playing, setPlaying }, top = useRef<HTMLHeadingElement>(null)
  useEffect(() => { top.current?.focus({ preventScroll: true }); top.current?.parentElement?.scrollIntoView({ block: 'start' }) }, [])
  return (
    <div data-testid="result">
      <section className="ready" id="hasil"><p className="ok">Rangkaian selesai dan lolos simulasi</p><h2 ref={top} tabIndex={-1}>{c.title}</h2><p className="made-lead">{c.summary}</p>{unsaved && <p className="bad" role="alert">Penyimpanan server bermasalah. Unduh berkasnya sekarang, karena hasil ini bisa hilang.</p>}
        <nav className="jump" aria-label="Isi hasil" onClick={unfold}><a href="#rakit">Sebelum dirakit</a><a href="#unduh">Unduh</a><a href="#komponen">Komponen</a><a href="#skema">Skema</a><a href="#pcb">Ubah PCB</a><a href="#grafik">Grafik</a></nav>
        <div className="work"><div className="stage"><CircuitBoard board={built.board} leds={leds} volts={perNet} range={range} broken={broken} pressed={pressed} picked={picked} onPick={setPicked} />
          <Player {...clock} />
          <PartInfo refs={c.parts.map((p) => p.ref)} info={picked ? explain(c, picked, now.volts, now.amps) : null} onPick={setPicked}>{part && canChange(part) && <div className="value" role="group" aria-label={`Nilai ${part.ref}`}><button aria-label="Kurangi nilai" onClick={() => adjust(-1)} disabled={step(part, -1) === part.value}>−</button><b data-testid="value">{valueOf(c, part.ref)}</b><button aria-label="Tambah nilai" onClick={() => adjust(1)} disabled={step(part, 1) === part.value}>+</button></div>}</PartInfo></div>
          <SimLab id={id} base={base} circuit={c} sim={sim} busy={busy} error={failed} changes={changes} moving={moving} onChange={setChanges} onSave={save} /></div>
      </section>
      <section className="made-next">
        <div id="rakit"><h2>Sebelum dirakit</h2><div className="care"><b>Rangkaian ini baru lolos simulasi. Coba dulu di breadboard.</b><ul className="checks"><li>Cocokkan urutan kaki komponen dengan datasheet.</li>{c.notes.map((n) => <li key={n}>{n}</li>)}</ul></div></div>
        <div id="unduh"><h2>Unduh berkas</h2><p className="mut">Unduh berkas yang diperlukan.</p><ul className="files big">{files.map(([f, n, x]) => <li key={f}><a href={url(f)} download={f}>{n}</a><small>{x}</small></li>)}</ul></div>
      </section>
      <section id="komponen"><h2>Komponen yang dibeli</h2><div className="card made-list"><table><thead><tr><th>Komponen</th><th>Jumlah</th><th>Kode dan fungsi</th></tr></thead><tbody>{built.bom.map((b) => <tr key={b.name + b.note}><td>{b.name}<small>{b.note}</small></td><td>{b.refs.length}</td><td>{b.purpose.map((p) => <div key={p}>{p}</div>)}</td></tr>)}</tbody></table></div><Up /></section>
      <section id="skema"><h2>Skema</h2><p className="mut">Ketuk gambar untuk membukanya lebih besar.</p><a className="sheet" href={url('skema.svg')} target="_blank"><img src={url('skema.svg')} alt={`Skema ${c.title}`} /></a><Up /></section>
      <section id="pcb"><h2>PCB</h2><p className="mut">Geser komponen untuk mengubah susunannya. Rangkaiannya tetap sama, dan setiap perubahan langsung diperiksa.</p><PcbEditor id={id} circuit={base} built={built} picked={picked} onPick={setPicked} onBuilt={onBuilt} onMoving={setMoving} /></section>
      <section className="made-more"><h2>Rincian teknis</h2>
        <details className="fold"><summary>Gambar jalur tembaga</summary><div><p>Papan dua lapis. Hijau terang adalah jalur tembaga. Area besar di belakang adalah ground.</p><p>Jarak antar jalur minimal {num(built.gap)} mm.{built.isolation !== null && ` Jarak isolasi ${num(built.isolation)} mm.`}</p><a className="sheet pcb" href={url('pcb.svg')} target="_blank"><img src={url('pcb.svg')} alt={`Jalur PCB ${c.title}`} /></a></div></details>
        <details className="fold" id="grafik"><summary>Grafik tegangan dan arus</summary><div><div className="made-scope"><Player {...clock} /><Scope sim={sim} t={t} /></div><p className="mut">Dihitung dengan ngspice memakai model komponen tipikal. Warna jalur di papan mengikuti tegangan pada saat ini. Sinyal masukan dan beban di sini adalah model.{base.signals.some((q) => (q.hz ?? 0) > 500) && ' Sinyalnya terlalu cepat untuk terlihat utuh di papan dan grafik.'}</p></div></details>
        <div className="made-end"><button className="primary" onClick={onAgain}>Buat rangkaian lain</button><Up /></div></section>
    </div>
  )
}

/** Tells when the menu link took the id out of the address, because the page itself stays open then. */
function Address({ onLeave }: { onLeave: () => void }) {
  const id = useSearchParams().get('id'), was = useRef(id), leave = useRef(onLeave)
  leave.current = onLeave
  useEffect(() => { if (was.current && !id) leave.current(); was.current = id }, [id])
  return null
}
type Saved = { id: string; title: string; at: number }
// Kept in this browser only. Private windows may refuse storage, and then the page simply forgets.
const store = { get<T>(k: string, or: T): T { try { return JSON.parse(localStorage.getItem(k) ?? '') as T } catch { return or } }, set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* not remembered */ } } }
const DRAFT = 'cat-draft', LIST = 'cat-circuits', NEWEST = 3

export default function Builder() {
  const [saved, setSaved] = useState<Saved[]>([]), [shared, setShared] = useState<Listed[] | null>(null), [keepDays, setKeepDays] = useState(30)
  const keep = (f: (l: Saved[]) => Saved[]) => { const l = f(store.get<Saved[]>(LIST, [])).slice(0, 20); store.set(LIST, l); setSaved(l) }
  const [text, setText] = useState(''), [id, setId] = useState(''), [job, setJob] = useState<JobView | null>(null), [error, setError] = useState(''), [refused, setRefused] = useState(false), [sending, setSending] = useState(false), [opening, setOpening] = useState(false), [hint, setHint] = useState(false), [all, setAll] = useState(false), [filled, setFilled] = useState<{ before: string } | null>(null)
  const box = useRef<HTMLTextAreaElement>(null), next = useRef<HTMLButtonElement>(null), busy = sending || job?.state === 'busy' || (!!id && !job)
  // The id in the address brings the result back after a reload or a locked phone
  const remember = (next: string) => { setId(next); history.replaceState(null, '', next ? '?id=' + next : location.pathname) }
  const stop = (message: string, no = false) => { setError(message); setRefused(no); setJob(null); remember('') }
  useEffect(() => { setSaved(store.get<Saved[]>(LIST, [])); const q = new URLSearchParams(location.search).get('id'); if (!q) setText(store.get(DRAFT, '')); if (q && /^[0-9a-f-]{36}$/.test(q)) { setOpening(true); setId(q) } }, [])
  const send = async () => {
    setSending(true); setError(''); setRefused(false); setJob(null)
    const r = await fetch('api/circuit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) }).catch(() => null), d = await r?.json().catch(() => null)
    if (r?.ok) { keep((l) => [{ id: d.id, title: text.trim().slice(0, 80), at: Date.now() }, ...l]); remember(d.id); window.scrollTo({ top: 0 }) } else setError(d?.error ?? 'Tidak bisa terhubung ke server. Periksa internet, lalu coba lagi.')
    setSending(false)
  }
  const write = (x: string) => { setText(x); store.set(DRAFT, x); setHint(false); setFilled(null) }
  const fill = (x: string) => { write(x); setFilled({ before: examples.includes(text) ? (filled?.before ?? '') : text.trim() }) }
  // The next step gets the focus. Focusing the box instead would open the keyboard over the button.
  useEffect(() => { if (filled) { next.current?.focus({ preventScroll: true }); next.current?.parentElement?.scrollIntoView({ block: 'nearest' }) } }, [filled])
  const again = () => { setJob(null); setText(''); setError(''); setOpening(false); setFilled(null); setAll(false); remember(''); window.scrollTo({ top: 0 }) }
  const finished = job?.state === 'done', earlier: (Saved | Listed)[] = shared ?? saved
  // The server knows the circuits of every phone and computer. Without that list, this browser's own is shown.
  useEffect(() => {
    if (id) return
    let off = false; fetch('api/circuit', { cache: 'no-store' }).then((r) => r.json()).then((d) => { if (!off && Array.isArray(d.circuits)) { setShared(d.circuits); setKeepDays(d.keepDays) } }).catch(() => {})
    return () => { off = true }
  }, [id])
  useEffect(() => {
    if (!id || finished) return
    let misses = 0, off = false, timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      const r = await fetch('api/circuit/' + id, { cache: 'no-store' }).catch(() => null), d = (await r?.json().catch(() => null)) as (JobView & { error?: string }) | null; if (off) return
      setOpening(false)
      if (r?.ok && d) {
        misses = 0; setText((t) => t || d.text)
        if (d.state === 'failed') { keep((l) => l.filter((x) => x.id !== id)); return stop(d.error, d.refused) }
        setJob(d)
        if (d.state === 'done') { store.set(DRAFT, ''); keep((l) => [{ id, title: d.result.circuit.title, at: l.find((x) => x.id === id)?.at ?? Date.now() }, ...l.filter((x) => x.id !== id)]); return }
      } else if (r?.status === 404 || r?.status === 401 || ++misses > 20) { if (r?.status === 404) keep((l) => l.filter((x) => x.id !== id)); return stop(d?.error ?? 'Koneksi ke server terputus. Periksa internet, lalu coba lagi.') }
      timer = setTimeout(poll, 1200)
    }
    poll(); return () => { off = true; clearTimeout(timer) }
  }, [id, finished])
  useEffect(() => { document.title = finished ? 'Selesai: ' + job.result.circuit.title : busy ? 'Sedang membuat rangkaian' : 'Buat rangkaian baru' }, [finished, busy, job])
  const address = <Suspense><Address onLeave={() => { if (id) again() }} /></Suspense>
  if (opening) return <>{address}<p className="opening" role="status">Membuka hasil...</p></>
  if (busy) return <>{address}<Progress data={job?.state === 'busy' ? job.progress : null} text={text} /></>
  if (job?.state === 'done') return <>{address}<Outcome key={id} id={id} d={job.result} unsaved={job.unsaved} onAgain={again} /></>
  return <div className="ask-page">{address}
    <form className="ask card" onSubmit={(e) => { e.preventDefault(); if (text.trim().length < 8) { setFilled(null); setHint(true); box.current?.focus() } else send() }}>
      {error && <div className="problem" role="alert"><b>{refused ? 'Rangkaian ini belum bisa dibuat' : 'Belum berhasil'}</b><p>{error}</p><p>{refused ? 'Ubah permintaannya di bawah, lalu coba lagi.' : text ? 'Tulisan di bawah masih tersimpan.' : 'Tulis permintaannya di bawah.'}</p></div>}
      <label htmlFor="need">Rangkaian apa yang dibutuhkan?</label>
      <p>Tulis dengan bahasa biasa, atau ketuk salah satu contoh. Sebutkan tegangannya kalau tahu.</p>
      <textarea id="need" ref={box} rows={3} maxLength={1500} value={text} aria-describedby={hint ? 'hint' : undefined} onChange={(e) => write(e.target.value)} />
      <div className="examples" role="group" aria-labelledby="contoh"><h3 id="contoh">Contoh, ketuk untuk mengisi kotak</h3>{examples.map((x) => <button type="button" key={x} aria-pressed={text === x} onClick={() => fill(x)}>{x}</button>)}</div>
      <div className="ask-go">
        {hint && <p id="hint" className="bad" role="alert">Tulis dulu rangkaian yang dibutuhkan, atau ketuk salah satu contoh.</p>}
        <div role="status">{filled && <p className="ok">Contoh sudah masuk ke kotak. Sekarang tekan tombol di bawah ini.</p>}</div>
        <button className="primary" ref={next}>{error && !refused ? 'Coba lagi' : 'Buat rangkaian'}</button>
        {filled?.before && <button type="button" onClick={() => write(filled.before)}>Kembalikan tulisan saya</button>}
        <p className="mut">Biasanya selesai dalam 30 detik sampai 2 menit.</p>
      </div>
    </form>
    {earlier.length > 0 && <section className="saved" data-testid="saved"><h2>Rangkaian sebelumnya</h2><p className="mut">Ketuk untuk membukanya lagi.{shared && ` ${keepDays ? `Tersimpan ${keepDays} hari.` : 'Tersimpan terus.'} Semua orang yang bisa masuk ke situs ini melihat daftar yang sama.`}</p>{(all ? earlier : earlier.slice(0, NEWEST)).map((x) => <button type="button" className="saved-item" key={x.id} onClick={() => { setError(''); setText(''); setFilled(null); setOpening(true); remember(x.id); window.scrollTo({ top: 0 }) }}><span><b>{x.title}</b><small>{'busy' in x && x.busy ? 'Sedang dibuat' : new Date(x.at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</small></span></button>)}{!all && earlier.length > NEWEST && <button type="button" onClick={() => setAll(true)}>Tampilkan {earlier.length - NEWEST} lainnya</button>}</section>}
    <details className="fold"><summary>Apa saja yang bisa dibuat?</summary><div><p>Rangkaian DC 3 sampai 12 V, maksimal 30 komponen: resistor, kapasitor, trimpot, LED, dioda biasa, schottky, dan zener, transistor NPN dan PNP, MOSFET kecil, NE555, LM358, regulator 5 V, optocoupler biasa dan cepat, tombol, IC USB FT232RL, pin header, soket USB-B, dan DB9.</p><p>Permintaan dikirim ke layanan AI.</p></div></details>
  </div>
}
