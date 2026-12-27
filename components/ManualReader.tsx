'use client'
import { useEffect, useRef, useState } from 'react'
import type { Result } from '../lib/profile'

// Phone photos are large, so shrink them before upload
async function shrink(f: File): Promise<string> {
  const img = await createImageBitmap(f), k = Math.min(1, 2000 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.88)
}
export default function ManualReader({ onBuiltIn, onUse }: { onBuiltIn: (id: string) => void; onUse: (r: Result) => void }) {
  const [text, setText] = useState(''), [files, setFiles] = useState<File[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [result, setResult] = useState<Result | null>(null), [checked, setChecked] = useState<Set<string>>(new Set())
  const found = useRef<HTMLDivElement>(null)
  // On a phone the answer appears below the screen, so go there
  useEffect(() => { if (result) { found.current?.focus({ preventScroll: true }); found.current?.scrollIntoView({ block: 'nearest' }) } }, [result])
  const send = async () => {
    if (!text.trim() && !files.length) { setError('Tulis tipe radio atau tambahkan foto manual dulu.'); return }
    setBusy(true); setError(''); setResult(null); setChecked(new Set())
    try {
      let images: string[]; try { images = await Promise.all(files.map(shrink)) } catch { throw new Error('Foto tidak bisa dibuka. Coba JPG atau PNG.') }
      const r = await fetch('api/profile', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, images }) }).catch(() => null), d = await r?.json().catch(() => null)
      if (!r?.ok) throw new Error(d?.error ?? 'Tidak bisa terhubung ke server.')
      if (d.builtIn) onBuiltIn(d.builtIn); else setResult(d.result)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const add = (list: FileList | null) => { const all = [...files, ...(list ?? [])]; setError(all.length > 2 ? 'Maksimal 2 foto. Hapus satu dulu untuk menggantinya.' : ''); setFiles(all.slice(0, 2)) }
  const all = !!result && result.facts.every((f) => checked.has(f.key))
  return (
    <div className="reader card">
      <form onSubmit={(e) => { e.preventDefault(); send() }}>
        <h2>Baca dari buku manual</h2>
        <p>Foto atau salin halaman yang memuat daftar pin, tegangan, dan baud rate. Boleh salah satu saja.</p>
        <label htmlFor="manual">Tipe radio atau tulisan dari manual</label><textarea id="manual" rows={6} maxLength={30000} value={text} onChange={(e) => { setText(e.target.value); setError('') }} />
        <b>Foto halaman manual, maksimal 2</b>
        <input id="photo" type="file" aria-label="Foto halaman manual" disabled={files.length >= 2} accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => { add(e.target.files); e.target.value = '' }} />{files.length < 2 && <label className="pickfile" htmlFor="photo">{files.length ? 'Tambah foto lagi' : 'Pilih atau ambil foto'}</label>}
        {files.length > 0 && <ul className="photos">{files.map((f, i) => <li key={f.name + i}><span>{f.name}</span><button type="button" aria-label={`Hapus foto ${f.name}`} onClick={() => { setFiles(files.filter((_, k) => k !== i)); setError('') }}>Hapus</button></li>)}</ul>}
        {error && <p className="bad" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Membaca...' : 'Baca manual'}</button>
        {busy ? <p role="status">Manual sedang dibaca. Tunggu dan jangan tutup halaman ini.</p> : <p className="mut">Tulisan dan foto dikirim ke layanan AI.</p>}
      </form>
      {result ? <div className="found" data-testid="found" role="region" aria-label="Hasil baca manual" ref={found} tabIndex={-1}>
        {result.problems.length > 0 && <div className="care"><h2>Belum bisa dipakai</h2><ul>{result.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>}
        {result.facts.length > 0 && <><h2>{result.ok ? 'Cocokkan dengan manual' : 'Yang terbaca'}</h2>
          {result.ok && <p>AI bisa salah baca. Centang setiap baris yang sama dengan buku manual.</p>}
          {result.facts.map((f) => <label className="fact" key={f.key}>{result.ok && <input type="checkbox" checked={checked.has(f.key)} onChange={(e) => { const n = new Set(checked); if (e.target.checked) n.add(f.key); else n.delete(f.key); setChecked(n) }} />}<span><b>{f.title}: {f.value}</b><q>{f.quote || 'tanpa kutipan'}</q>{f.found === false && <small className="bad">Kutipan tidak ada di teks</small>}</span></label>)}</>}
        {result.warnings.length > 0 && <ul>{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        {result.ok && <div className="finish"><button className="primary" disabled={!all} onClick={() => onUse(result)}>{all ? 'Pakai setting ini' : 'Centang semua dulu'}</button><span>{checked.size} dari {result.facts.length} dicentang</span></div>}
      </div> : <div className="found how"><h2>Yang akan terjadi</h2><ol><li>AI mencari pin, tegangan, dan baud rate di manual.</li><li>Hasilnya dicocokkan satu per satu dengan buku manual.</li><li>Kabel dan jumper untuk radio itu ditampilkan.</li></ol></div>}
    </div>
  )
}
