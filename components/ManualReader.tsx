'use client'
import { useState } from 'react'
import type { Result } from '../lib/profile'

// Phone photos are large, so shrink them before upload
async function shrink(f: File): Promise<string> {
  const img = await createImageBitmap(f), k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.88)
}
export default function ManualReader({ onBuiltIn, onUse }: { onBuiltIn: (id: string) => void; onUse: (r: Result) => void }) {
  const [text, setText] = useState(''), [files, setFiles] = useState<File[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [result, setResult] = useState<Result | null>(null), [checked, setChecked] = useState<Set<string>>(new Set())
  const send = async () => {
    setBusy(true); setError(''); setResult(null); setChecked(new Set())
    try {
      let images: string[]; try { images = await Promise.all(files.map(shrink)) } catch { throw new Error('Foto tidak bisa dibuka. Coba JPG atau PNG.') }
      const r = await fetch('api/profile', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, images }) }).catch(() => null), d = await r?.json().catch(() => null)
      if (!r?.ok) throw new Error(d?.error ?? 'Tidak bisa terhubung ke server.')
      if (d.builtIn) onBuiltIn(d.builtIn); else setResult(d.result)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const all = !!result && result.facts.every((f) => checked.has(f.key))
  return (
    <div className="reader">
      <form onSubmit={(e) => { e.preventDefault(); send() }}>
        <h2>Baca dari manual</h2><p className="mut">Masukkan bagian yang memuat daftar pin, level tegangan, dan baud rate. Isinya dikirim ke layanan AI.</p>
        <label htmlFor="manual">Tipe radio atau teks manual</label><textarea id="manual" rows={8} maxLength={30000} value={text} onChange={(e) => setText(e.target.value)} />
        <label htmlFor="photo">Foto halaman manual, maksimal 2</label><input id="photo" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => { const f = [...(e.target.files ?? [])]; setError(f.length > 2 ? 'Pilih maksimal 2 foto.' : ''); setFiles(f.slice(0, 2)) }} />
        <button className="primary" disabled={busy || (!text.trim() && !files.length)}>{busy ? 'Membaca...' : 'Baca manual'}</button>
        {error && <p className="bad" role="alert">{error}</p>}
      </form>
      {result && <div className="found" data-testid="found">
        {result.problems.length > 0 && <><h2>Belum bisa dipakai</h2><ul>{result.problems.map((p) => <li key={p}>{p}</li>)}</ul></>}
        {result.facts.length > 0 && <><h2>{result.ok ? 'Cocokkan dengan manual' : 'Yang terbaca'}</h2>
          {result.facts.map((f) => <label className="fact" key={f.key}>{result.ok && <input type="checkbox" checked={checked.has(f.key)} onChange={(e) => { const n = new Set(checked); if (e.target.checked) n.add(f.key); else n.delete(f.key); setChecked(n) }} />}<span><b>{f.title}: {f.value}</b><q>{f.quote || 'tanpa kutipan'}</q>{f.found === false && <small className="bad">Kutipan tidak ada di teks</small>}</span></label>)}</>}
        {result.warnings.length > 0 && <ul>{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        {result.ok && <button className="primary" disabled={!all} onClick={() => onUse(result)}>{all ? 'Pakai setting ini' : 'Centang semua dulu'}</button>}
      </div>}
    </div>
  )
}
