'use client'
import { useEffect, useState } from 'react'
import { describe, inputsOf, type Circuit } from '../lib/circuit'
import type { Sim } from '../lib/designer'
import { none, type Broken, type Changes, type Tolerance } from '../lib/whatif'

const num = (v: number) => String(+v.toFixed(Math.abs(v) < 1 ? 2 : 1)).replace('.', ',')
const why: Record<Broken['kind'], string> = { current: 'kelebihan arus', power: 'terlalu panas', base: 'mendapat arus basis terlalu besar', output: 'mengeluarkan arus terlalu besar', reverse: 'mendapat tegangan terbalik terlalu besar', supply: 'kelebihan beban' }
const damage = (b: Broken) => `${b.kind === 'supply' ? 'Catu daya ' : ''}${b.ref} ${why[b.kind]}: ${num(b.value)} ${b.unit}, batasnya ${num(b.max)} ${b.unit}.`
export const valueOf = (c: Circuit, ref: string) => describe(c.parts.find((p) => p.ref === ref)!).name.replace(/^(Resistor|Kapasitor|Trimpot|Dioda zener) /, '')

export default function SimLab({ id, base, circuit, sim, busy, error, changes, moving, onChange, onSave }: { id: string; base: Circuit; circuit: Circuit; sim: Sim; busy: boolean; error: string; changes: Changes; moving: boolean; onChange: (c: Changes) => void; onSave: () => Promise<string | null> }) {
  const [real, setReal] = useState<Tolerance | 'busy' | string | null>(null), [saving, setSaving] = useState(''), inputs = inputsOf(base).filter((s) => !s.hz), trimmers = base.parts.filter((p) => p.type === 'trimmer'), values = Object.keys(changes.values), key = JSON.stringify(changes)
  const touched = values.length + Object.keys(changes.volts).length + Object.keys(changes.hold).length + Object.keys(changes.turn).length > 0, broken = sim.broken ?? [], passed = !broken.length && sim.checks.every((x) => x.pass !== false)
  useEffect(() => { setReal(null); setSaving('') }, [key])
  const hold = (name: string, level: 'high' | 'low' | null) => { const { [name]: _, ...rest } = changes.hold; onChange({ ...changes, hold: level ? { ...rest, [name]: level } : rest }) }
  // Held inputs are left out on purpose: the test should cover every state the checks ask for
  const test = async () => {
    setReal('busy')
    const r = await fetch(`api/circuit/${id}/simulate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ values: changes.values, volts: changes.volts, turn: changes.turn, tolerance: true }) }).catch(() => null), d = await r?.json().catch(() => null)
    setReal((now) => (now !== 'busy' ? now : r?.ok ? d : (d?.error ?? 'Tidak bisa terhubung ke server. Coba lagi.')))
  }
  const save = async () => { setSaving('busy'); setSaving((await onSave()) ?? '') }
  return (
    <div className="setup lab" data-testid="lab">
      <h2>Coba rangkaiannya</h2>
      {inputs.map((s) => <div className="knob" key={s.name} role="group" aria-label={`${s.kind === 'button' ? 'Tombol' : 'Masukan'} ${s.name}`}><b>{s.name}</b><div className="pick">{([['Otomatis', null], [{ signal: 'Nyala', button: 'Tekan', chip: 'Tinggi' }[s.kind], 'high'], [{ signal: 'Mati', button: 'Lepas', chip: 'Rendah' }[s.kind], 'low']] as [string, 'high' | 'low' | null][]).map(([label, level]) => <button key={label} aria-pressed={(changes.hold[s.name] ?? null) === level} onClick={() => hold(s.name, level)}>{label}</button>)}</div></div>)}
      {base.supplies.map((s) => { const v = changes.volts[s.plus] ?? s.volts; return <label className="knob" key={s.plus}><b>{s.plus}</b><input type="range" min={3} max={12} step={0.5} value={v} onChange={(e) => { const x = +e.target.value, { [s.plus]: _, ...rest } = changes.volts; onChange({ ...changes, volts: x === s.volts ? rest : { ...rest, [s.plus]: x } }) }} /><span className="time">{num(v)} V</span></label> })}
      {trimmers.map((p) => { const v = changes.turn[p.ref] ?? p.position ?? 0.5; return <label className="knob" key={p.ref}><b>{p.ref}</b><input type="range" min={0} max={1} step={0.02} value={v} onChange={(e) => onChange({ ...changes, turn: { ...changes.turn, [p.ref]: +e.target.value } })} /><span className="time">{Math.round(v * 100)}%</span></label> })}
      {inputs.some((s) => s.kind === 'chip') && <p className="mut">Pin chip USB di sini diatur seolah olah oleh komputer. Lalu lintas USB sendiri tidak disimulasikan.</p>}
      {!values.length && <p className="mut">Ketuk resistor, kapasitor, zener, atau trimpot di papan untuk mengganti nilainya.</p>}
      {values.map((r) => <p key={r}><b>{r}</b> {valueOf(base, r)} menjadi {valueOf(circuit, r)}</p>)}
      {touched && <div className="row"><button onClick={() => onChange(none)}>Kembalikan semua</button>{values.length > 0 && passed && !busy && !error && <button className="primary" disabled={saving === 'busy' || moving} onClick={save}>{saving === 'busy' ? 'Menyimpan...' : moving ? 'Tunggu PCB selesai' : 'Pakai nilai ini'}</button>}</div>}
      {saving && saving !== 'busy' && <p className="bad" role="alert">{saving}</p>}
      {saving === 'busy' && <p className="mut">Skema, PCB, dan berkas unduhan sedang dibuat ulang.</p>}
      <h2>Hasil simulasi</h2>
      <div aria-live="polite" data-testid="outcome" data-busy={busy}>
        {error ? <p className="bad">{error}</p> : busy ? <p className="mut">Menghitung ulang...</p> : <p className={passed ? 'ok' : 'bad'}>{passed ? 'Rangkaian bekerja' : 'Rangkaian ini bermasalah'}</p>}
        {broken.map((b) => <p className="bad" key={b.ref + b.kind}>{damage(b)}</p>)}
      </div>
      <ul className="tests">{sim.checks.map((x) => <li key={x.text + x.target}><b className={x.pass === null ? 'mut' : x.pass ? 'ok' : 'bad'}>{x.pass === null ? 'Tidak diuji' : x.pass ? 'Lolos' : 'Gagal'}</b> {x.text}{!!x.at?.length && ` (${x.at.map((s) => `${s.supply} ${num(s.volts)} V`).join(', ')})`}{x.pass !== null && <small>{x.target}: {num(x.low) === num(x.high) ? num(x.low) : `${num(x.low)} sampai ${num(x.high)}`} {x.unit}, batas {num(x.min)} sampai {num(x.max)} {x.unit}</small>}</li>)}</ul>
      <h2>Uji ketahanan</h2>
      {real && typeof real === 'object' ? <div data-testid="real"><p className={real.passed === real.runs ? 'ok' : 'bad'}>Lolos {real.passed} dari {real.runs} percobaan</p>
        {real.checks.filter((x) => x.passed < real.runs).map((x) => <p key={x.text + x.target}>{x.text}: bisa {num(x.low)} sampai {num(x.high)} {x.unit}, batasnya {num(x.min)} sampai {num(x.max)} {x.unit}.</p>)}{real.broken.map((b) => <p key={b.ref + b.kind}>{damage(b)}</p>)}
        <p className="mut">{real.passed === real.runs ? 'Rangkaian tetap bekerja walau nilai komponennya sedikit meleset.' : 'Dengan komponen yang nilainya meleset, rangkaian ini bisa gagal.'}</p></div>
        : <><p className="mut">Nilai komponen asli selalu sedikit meleset. Uji ini menjalankan rangkaian berkali kali dengan nilai yang berbeda.</p><button onClick={test} disabled={real === 'busy'}>{real === 'busy' ? 'Menguji, bisa 15 detik...' : 'Uji dengan nilai yang meleset'}</button>{typeof real === 'string' && real !== 'busy' && <p className="bad" role="alert">{real}</p>}</>}
    </div>
  )
}
