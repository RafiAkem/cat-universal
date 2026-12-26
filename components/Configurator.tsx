'use client'
import { useCallback, useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { jumperInfo, radios, signalName, wireColor, type Jumpers } from '../lib/radios'
import Simulator, { type Run } from './Simulator'

const Board = dynamic(() => import('./Board'), { ssr: false, loading: () => <div className="view" /> })
const cache: Record<string, Record<string, Run>> = {}

export default function Configurator() {
  const [id, setId] = useState(radios[0].id), radio = radios.find((r) => r.id === id)!
  const [jumpers, setJumpers] = useState<Jumpers>(radio.jumpers), [runs, setRuns] = useState<{ id: string; data: Record<string, Run> } | null>(null), [failed, setFailed] = useState(false)
  const [leds, setLeds] = useState<[boolean, boolean, boolean]>([false, false, false])
  const onLeds = useCallback((l: [boolean, boolean, boolean]) => setLeds(l), [])
  const pick = (next: string, push = true) => { const r = radios.find((x) => x.id === next); if (!r) return; setId(r.id); setJumpers(r.jumpers); if (push) history.replaceState(null, '', '?radio=' + r.id) }
  useEffect(() => { const q = new URLSearchParams(location.search).get('radio'); if (q) pick(q, false) }, [])
  useEffect(() => {
    let off = false; setFailed(false)
    if (cache[id]) { setRuns({ id, data: cache[id] }); return }
    fetch(`data/sim-${id}.json`).then((r) => { if (!r.ok) throw 0; return r.json() }).then((d) => { cache[id] = d; if (!off) setRuns({ id, data: d }) }).catch(() => !off && setFailed(true))
    return () => { off = true }
  }, [id])
  const run = runs?.id === id ? runs.data[jumpers.join('')] : null, changed = jumpers.some((j, i) => j !== radio.jumpers[i])
  return (
    <>
      <fieldset className="radios"><legend>Radio</legend>{radios.map((r) => <label key={r.id}><input type="radio" name="radio" checked={r.id === id} onChange={() => pick(r.id)} /><span><b>{r.name}</b><small>{r.models}</small></span></label>)}</fieldset>
      <div className="work">
        <Board radio={radio} jumpers={jumpers} leds={leds} />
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
        {run ? <Simulator run={run} radio={radio} onLeds={onLeds} /> : <div className="panel empty">{failed ? 'Data simulasi gagal dimuat. Muat ulang halaman.' : 'Memuat simulasi...'}</div>}
        <p className="mut">Dihitung dengan ngspice pada {radio.baud} baud memakai model komponen tipikal. Arah kirim dan terima diuji terpisah. Radio di sini adalah model, bukan alat asli.</p>
      </section>
      <section className="facts"><div><h3>Perhatikan</h3><p>{radio.warn}</p></div><div><h3>PTT</h3><p>{radio.ptt}</p></div><div><h3>Sumber pinout</h3>{radio.sources.map((s) => <p key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></p>)}</div></section>
    </>
  )
}
