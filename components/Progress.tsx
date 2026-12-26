'use client'
import { useEffect, useRef, useState } from 'react'
import type { Progress as Data, Stage } from '../lib/progress'

const steps: { id: Stage; name: string; doing: string }[] = [
  { id: 'think', name: 'Memahami permintaan', doing: 'AI sedang membaca permintaan dan memikirkan cara kerja rangkaiannya.' },
  { id: 'write', name: 'Memilih komponen', doing: 'AI sedang memilih komponen dan menentukan sambungannya.' },
  { id: 'simulate', name: 'Menguji rangkaian', doing: 'Rangkaian sedang dijalankan di simulasi untuk memastikan bekerja.' },
  { id: 'layout', name: 'Menyusun papan PCB', doing: 'Komponen sedang ditata dan jalur tembaganya dibuat.' },
  { id: 'draw', name: 'Menggambar skema', doing: 'Skema sedang digambar dan file unduhan disiapkan.' },
]
const about = (s: number) => (s <= 8 ? 'Sebentar lagi selesai' : s < 55 ? `Kira-kira ${Math.ceil(s / 10) * 10} detik lagi` : s < 75 ? 'Kira-kira 1 menit lagi' : `Kira-kira ${Math.ceil(s / 30) / 2} menit lagi`.replace('.', ','))

export default function Progress({ data, text }: { data: Data | null; text: string }) {
  const now = data ? steps.findIndex((s) => s.id === data.stage) : 0, best = useRef(2), got = useRef(Date.now()), [, tick] = useState(0), end = useRef<HTMLLIElement>(null)
  useEffect(() => { got.current = Date.now() }, [data])
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t) }, [])
  const count = data?.parts.length ?? 0
  useEffect(() => { const li = end.current, box = li?.parentElement; if (li && box) box.scrollTop = box.scrollHeight }, [count])
  const since = (Date.now() - got.current) / 1000, elapsed = (data?.elapsed ?? 0) + since, left = Math.max(0, (data?.remaining ?? 45) - since)
  // The bar never moves backwards, even when the AI has to repair its design
  best.current = Math.max(best.current, Math.min(96, (elapsed / (elapsed + left + 1)) * 100))
  const doing = data && data.attempt > 1 && now < 2 ? 'Hasil pemeriksaan belum pas. AI sedang memperbaikinya.' : data?.retry ? 'Jalurnya belum rapi, jadi papan disusun ulang.' : steps[now].doing
  return (
    <section className="making card" data-testid="progress">
      <h2>Sedang membuat rangkaian</h2>
      <p className="asked">{text}</p>
      <p className="making-left"><b>{data?.slow ? 'Sedikit lebih lama dari biasanya' : about(left)}</b><span>Sudah berjalan {elapsed < 60 ? `${Math.floor(elapsed)} detik` : `${Math.floor(elapsed / 60)} menit ${Math.floor(elapsed % 60)} detik`}</span></p>
      <div className="track" role="progressbar" aria-label="Kemajuan" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(best.current)}><i style={{ transform: `scaleX(${best.current / 100})` }} /></div>
      <p className="doing" role="status">{doing}</p>
      <ol className="steps">{steps.map((s, i) => <li key={s.id} className={i < now ? 'done' : i === now ? 'now' : ''} aria-current={i === now ? 'step' : undefined}><i aria-hidden="true">{i < now ? '✓' : i + 1}</i><span>{s.name}{i < now && <small>Selesai</small>}{i === now && <small>Sedang dikerjakan</small>}</span></li>)}</ol>
      {count > 0 && <div className="chosen"><h3>{count} komponen dipilih{data!.title && ` untuk ${data!.title}`}</h3><ul>{data!.parts.map((p, i) => <li key={p.ref + i} ref={i === count - 1 ? end : undefined}><b>{p.name}</b><span>{p.purpose}</span></li>)}</ul></div>}
      <p className="making-note">Halaman ini boleh ditinggal. Hasilnya tetap ada saat dibuka lagi.</p>
    </section>
  )
}
