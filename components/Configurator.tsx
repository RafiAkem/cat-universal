'use client'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { jumperInfo, radios, signalName, spellFormat, wireColor, type Jumpers } from '../lib/radios'
import { board as parts } from '../lib/explain'
import type { Item } from '../app/page'
import PartInfo from './PartInfo'
import ManualReader from './ManualReader'
import Simulator, { type Run } from './Simulator'
import type { Result } from '../lib/profile'

const Board = dynamic(() => import('./Board'), { ssr: false, loading: () => <div className="view" /> })
const cache: Record<string, Record<string, Run>> = {}

export default function Configurator({ bom }: { bom: Item[] }) {
  const [picked, setPicked] = useState<string | null>(null), item = picked ? bom.find((b) => b.refs.includes(picked)) : null
  const [id, setId] = useState(radios[0].id), [reading, setReading] = useState(false), [custom, setCustom] = useState<Result | null>(null)
  const radio = (id === 'custom' && custom?.radio) || radios.find((r) => r.id === id) || radios[0]
  const [jumpers, setJumpers] = useState<Jumpers>(radio.jumpers), [runs, setRuns] = useState<{ id: string; data: Record<string, Run> } | null>(null), [live, setLive] = useState<{ key: string; run: Run } | null>(null), [failed, setFailed] = useState(false)
  const [leds, setLeds] = useState<[boolean, boolean, boolean]>([false, false, false])
  const onLeds = useCallback((l: [boolean, boolean, boolean]) => setLeds(l), [])
  const pick = (next: string, push = true) => { const r = radios.find((x) => x.id === next); if (!r) return; setReading(false); setId(r.id); setJumpers(r.jumpers); if (push) history.replaceState(null, '', '?radio=' + r.id) }
  useEffect(() => { const q = new URLSearchParams(location.search).get('radio'); if (q) pick(q, false) }, [])
  useEffect(() => {
    if (id === 'custom') return
    let off = false; setFailed(false)
    if (cache[id]) { setRuns({ id, data: cache[id] }); return }
    fetch(`data/sim-${id}.json`).then((r) => { if (!r.ok) throw 0; return r.json() }).then((d) => { cache[id] = d; if (!off) setRuns({ id, data: d }) }).catch(() => !off && setFailed(true))
    return () => { off = true }
  }, [id])
  const liveKey = id === 'custom' && custom ? JSON.stringify({ baud: radio.baud, inverted: custom.inverted, oneWire: custom.oneWire, jumpers }) : ''
  useEffect(() => {
    if (!liveKey) return
    const c = new AbortController(); setFailed(false)
    fetch('api/simulate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: liveKey, signal: c.signal }).then((r) => { if (!r.ok) throw 0; return r.json() }).then((run) => setLive({ key: liveKey, run })).catch(() => { if (!c.signal.aborted) setFailed(true) })
    return () => c.abort()
  }, [liveKey])
  const use = (r: Result) => { setCustom(r); setId('custom'); setJumpers(r.radio!.jumpers); setReading(false); history.replaceState(null, '', location.pathname) }
  const run = liveKey ? (live?.key === liveKey ? live.run : null) : runs?.id === id ? runs.data[jumpers.join('')] : null, changed = jumpers.some((j, i) => j !== radio.jumpers[i]), joined = !radio.jumpers[2] && !!jumpers[2]
  const stage = useRef<HTMLDivElement>(null)
  const show = (ref: string) => { setPicked(ref); const r = stage.current?.getBoundingClientRect(); if (r && (r.top < 0 || r.top > innerHeight / 2)) stage.current!.scrollIntoView({ block: 'start' }) }
  const verdict = !run ? { kind: 'wait', title: failed ? 'Simulasi belum bisa dimuat' : 'Sedang dihitung', text: [failed ? 'Coba lagi sebentar.' : 'Tunggu sebentar.'] }
    : joined || !run.cmdOk || !run.replyOk ? { kind: 'bad', title: 'Pengaturan ini belum cocok', text: [joined && 'Lepas JP3. Radio ini memakai dua jalur data.', !run.cmdOk && 'Radio tidak bisa membaca perintah dari komputer.', !run.replyOk && 'Komputer tidak bisa membaca jawaban dari radio.'].filter(Boolean) as string[] }
      : changed ? { kind: 'wait', title: 'Berbeda dari yang disarankan', text: ['Datanya masih terbaca di simulasi, tapi jumper yang disarankan lebih aman diikuti.'] }
        : { kind: 'good', title: 'Pengaturan ini cocok', text: [`Di simulasi, komputer dan ${radio.name} saling terbaca.`] }
  return (
    <>
      <fieldset className="radios"><legend><span className="step"><i>1</i>Pilih radio</span></legend><div className="choices">{radios.map((r) => <label key={r.id}><input type="radio" name="radio" checked={!reading && r.id === id} onChange={() => pick(r.id)} /><span><b>{r.name}</b><small>{r.models.split(', ').map((m, i) => <Fragment key={m}>{!!i && ', '}{m.includes(' ') ? m : <span className="whole">{m}</span>}</Fragment>)}</small></span></label>)}
        {custom?.radio && <label><input type="radio" name="radio" checked={!reading && id === 'custom'} onChange={() => use(custom)} /><span><b>{custom.radio.name}</b><small>Dari manual</small></span></label>}
        <label><input type="radio" name="radio" checked={reading} onChange={() => setReading(true)} /><span><b>Radio lain</b><small>Dibaca dari buku manual</small></span></label></div></fieldset>
      <div hidden={!reading}><ManualReader onBuiltIn={pick} onUse={use} /></div>
      <div hidden={reading}>
      <div className="work">
        <div className="stage" ref={stage}><Board radio={radio} jumpers={jumpers} leds={leds} picked={picked} onPick={setPicked} />
          <PartInfo refs={Object.keys(parts)} onPick={setPicked} info={picked && parts[picked] ? { ref: picked, name: item?.part ?? '', note: item?.note ?? '', what: parts[picked][0], purpose: parts[picked][1] } : null} /></div>
        <div className="setup">
          <p className="for">Pengaturan untuk <b>{radio.name}</b><small>{radio.models}</small></p>
          <div className="care"><b>Sebelum memasang kabel</b><p>Matikan radio dan cabut USB dari komputer.</p><p>{radio.warn}</p><p>Papan ini baru lolos simulasi, belum dicoba ke radio asli.</p></div>
          <div className="step"><i>2</i><h2>Sambungkan kabel</h2></div>
          <p>Pasang kabel jumper dari deretan P1 ke deretan P2 di papan. Warna kabel boleh berbeda.</p>
          <table className="pins"><thead><tr><th>Dari P1</th><th>Ke P2</th><th>Nama di radio</th></tr></thead><tbody>{radio.patch.map((p) => <tr key={p.pin}><td><i style={{ background: wireColor[p.from] }} />{signalName[p.from]}</td><td>Pin {p.pin}</td><td>{p.note}</td></tr>)}</tbody></table>
          <p className="plug">Colokan di radio: <b>{radio.plug}</b></p>
          <button type="button" className="show" onClick={() => show('P2')}>Tunjukkan P2 di papan</button>
          <div className="step"><i>3</i><h2>Pasang jumper</h2></div>
          <p>Jumper adalah tutup kecil yang menyambungkan dua pin.</p>
          {jumperInfo.map((j, i) => <div className="jumper" key={j.name} role="group" aria-label={`${j.name} ${j.label}`}><h3>{j.name}: {j.label}</h3><button type="button" className="show" aria-label={`Tunjukkan ${j.name} di papan`} onClick={() => show(j.name)}>Tunjukkan</button><small>{j.help}</small>
            <div>{j.options.map(([o, more], v) => <button type="button" key={o} aria-pressed={jumpers[i] === v} onClick={() => setJumpers((x) => x.map((y, k) => (k === i ? v : y)) as Jumpers)}><span>{o}{more && ` (${more})`}</span>{radio.jumpers[i] === v && <small>Disarankan</small>}</button>)}</div></div>)}
          <div className={'result ' + verdict.kind} role="status"><b>{verdict.title}</b>{verdict.text.map((x) => <p key={x}>{x}</p>)}{changed && <button type="button" onClick={() => setJumpers(radio.jumpers)}>Kembalikan ke yang disarankan</button>}</div>
          <div className="step"><i>4</i><h2>Atur program di komputer</h2></div>
          <p>Samakan angka ini di program dan di menu radio.</p>
          <dl className="serial"><div><dt>Baud rate</dt><dd>{radio.baud}</dd></div><div><dt>Format data</dt><dd>{radio.format}{spellFormat(radio.format) && <small>{spellFormat(radio.format)}</small>}</dd></div></dl>
          <button type="button" className="print" onClick={() => window.print()}>Cetak pengaturan ini</button>
        </div>
      </div>
      <section><div className="step"><i>5</i><h2>Lihat simulasinya</h2></div><p className="mut">Tekan Putar untuk melihat komputer bertanya dan radio menjawab.</p>
        {run ? <Simulator run={run} radio={radio} onLeds={onLeds} /> : <div className="panel empty">{failed ? 'Simulasi gagal dimuat. Coba lagi sebentar.' : 'Memuat simulasi...'}</div>}
        <p className="mut">Dihitung dengan ngspice pada {radio.baud} baud memakai model komponen tipikal. Arah kirim dan terima diuji terpisah. Radio di sini adalah model, bukan alat asli.</p>
      </section>
      <section className="facts"><div className="card"><h2>Tombol pancar (PTT)</h2><p>{radio.ptt}</p></div><div className="card"><h2>Sumber urutan pin</h2>{radio.sources.map((s) => <p key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></p>)}{!radio.sources.length && <p>Manual yang kamu masukkan</p>}</div></section>
      </div>
    </>
  )
}
