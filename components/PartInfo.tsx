'use client'
import type { Info } from '../lib/explain'

/** Tells what the selected part is. The list reaches every part without a mouse. */
export default function PartInfo({ refs, info, onPick, children }: { refs: string[]; info: Info | null; onPick: (ref: string | null) => void; children?: React.ReactNode }) {
  return (
    <div className="part" data-testid="part">
      <div className="who"><label htmlFor="part-list">Komponen</label><select id="part-list" value={info?.ref ?? ''} onChange={(e) => onPick(e.target.value || null)}><option value="">Pilih...</option>{refs.map((r) => <option key={r}>{r}</option>)}</select></div>
      {info ? <div aria-live="polite"><h3>{info.ref}: {info.name}</h3><p className="does">{info.purpose}</p><p className="mut">{info.what} {info.note && `(${info.note})`}</p>{info.now && <p>{info.now}</p>}{children}
        {!!info.links?.length && <details><summary>Tersambung ke mana?</summary><ul>{info.links.map((l) => <li key={l.pin}><b>{l.pin}</b> {l.to}</li>)}</ul></details>}</div>
        : <p className="mut">Ketuk komponen di papan untuk melihat apa itu dan fungsinya. Geser untuk memutar papan.</p>}
    </div>
  )
}
