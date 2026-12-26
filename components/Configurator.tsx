'use client'
import { useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { jumperInfo, radios, signalName, wireColor, type Jumpers } from '../lib/radios'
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
  const run = liveKey ? (live?.key === liveKey ? live.run : null) : runs?.id === id ? runs.data[jumpers.join('')] : null, changed = jumpers.some((j, i) => j !== radio.jumpers[i])
  return (
    <>
      <fieldset className="radios"><legend>Radio</legend>{radios.map((r) => <label key={r.id}><input type="radio" name="radio" checked={!reading && r.id === id} onChange={() => pick(r.id)} /><span><b>{r.name}</b><small>{r.models}</small></span></label>)}
        {custom?.radio && <label><input type="radio" name="radio" checked={!reading && id === 'custom'} onChange={() => use(custom)} /><span><b>{custom.radio.name}</b><small>Dari manual</small></span></label>}
        <label><input type="radio" name="radio" checked={reading} onChange={() => setReading(true)} /><span><b>Radio lain</b><small>Baca manual dengan AI</small></span></label></fieldset>
      <div hidden={!reading}><ManualReader onBuiltIn={pick} onUse={use} /></div>
      <div hidden={reading}>
      <div className="work">
        <div className="stage"><Board radio={radio} jumpers={jumpers} leds={leds} picked={picked} onPick={setPicked} />
          <PartInfo refs={Object.keys(parts)} onPick={setPicked} info={picked && parts[picked] ? { ref: picked, name: item?.part ?? '', note: item?.note ?? '', what: parts[picked][0], purpose: parts[picked][1] } : null} /></div>
        <div className="setup">
          <h2>Kabel P1 ke P2</h2><p className="mut">{radio.plug}</p>
          <table className="pins"><thead><tr><th>P1</th><th>P2</th><th>Di radio</th></tr></thead><tbody>{radio.patch.map((p) => <tr key={p.pin}><td><i style={{ background: wireColor[p.from] }} />{signalName[p.from]}</td><td>Pin {p.pin}</td><td>{p.note}</td></tr>)}</tbody></table>
          <h2>Jumper</h2>
          {jumperInfo.map((j, i) => <div className="jumper" key={j.name} role="group" aria-label={`${j.name} ${j.label}`}><span><b>{j.name}</b> {j.label}</span><div>{j.options.map((o, v) => <button key={o} aria-pressed={jumpers[i] === v} onClick={() => setJumpers((x) => x.map((y, k) => (k === i ? v : y)) as Jumpers)}>{o}</button>)}</div></div>)}
          {changed && <p className="notice">Berbeda dari setting {radio.name}. <button onClick={() => setJumpers(radio.jumpers)}>Kembalikan</button></p>}
          {!radio.jumpers[2] && !!jumpers[2] && <p className="bad">Lepas JP3. Radio ini memakai dua jalur data.</p>}
          <h2>Di program</h2><p>{radio.baud} baud, {radio.format}. Samakan dengan menu radio.</p>
        </div>
      </div>
      <section><h2>Simulasi</h2>
        {run ? <Simulator run={run} radio={radio} onLeds={onLeds} /> : <div className="panel empty">{failed ? 'Simulasi gagal dimuat. Coba lagi sebentar.' : 'Memuat simulasi...'}</div>}
        <p className="mut">Dihitung dengan ngspice pada {radio.baud} baud memakai model komponen tipikal. Arah kirim dan terima diuji terpisah. Radio di sini adalah model, bukan alat asli.</p>
      </section>
      <section className="facts"><div><h3>Perhatikan</h3><p>{radio.warn}</p></div><div><h3>PTT</h3><p>{radio.ptt}</p></div><div><h3>Sumber pinout</h3>{radio.sources.map((s) => <p key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></p>)}{!radio.sources.length && <p>Manual yang kamu masukkan</p>}</div></section>
      </div>
    </>
  )
}
