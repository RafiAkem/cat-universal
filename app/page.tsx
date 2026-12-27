import { readFileSync } from 'fs'
import Configurator from '../components/Configurator'

export type Item = { part: string; note: string; refs: string[]; qty: number }
const files = [
  ['cat-universal-gerbers.zip', 'File cetak PCB', 'Gerber, dikirim ke tempat cetak PCB'], ['cat-universal-komponen.csv', 'Daftar komponen', 'Untuk belanja, bisa dibuka di Excel'],
  ['cat-universal-skema.png', 'Gambar skema', 'Untuk dilihat atau dicetak'], ['cat-universal-kicad.zip', 'Proyek KiCad', 'Untuk mengubah desain di komputer'],
]
const terms = [
  ['CAT', 'Sambungan data untuk mengatur radio dari komputer.'], ['PTT', 'Sambungan yang menyalakan pemancar, sama seperti menekan tombol di mikrofon.'], ['Baud rate', 'Kecepatan kirim data. Angkanya harus sama di radio dan di komputer.'],
  ['Jumper', 'Tutup kecil yang menyambungkan dua pin di papan.'], ['Pin header', 'Deretan pin logam di papan, tempat memasang kabel atau jumper.'], ['Isolasi', 'Komputer dan radio dipisahkan supaya tidak saling mengganggu lewat ground.'],
]
export default function Page() {
  const bom: Item[] = JSON.parse(readFileSync('public/data/bom.json', 'utf8'))
  return (
    <main className="home">
      <header><h1>Hubungkan radio lama ke komputer</h1><p>Satu papan CAT untuk Kenwood, Yaesu, dan Icom. Ikuti langkah 1 sampai 5 di bawah.</p></header>
      <Configurator bom={bom} />
      <section className="assemble"><h2>Merakit papannya</h2><p className="mut">Untuk yang ingin mencetak PCB dan memasang komponennya sendiri.</p>
        <div className="pair">
          <div className="care"><h3>Sebelum dirakit</h3><ul className="checks">
            <li>Papan ini baru lolos simulasi, belum dirakit atau dicoba ke radio.</li>
            <li>Cocokkan pin dengan manual radio. Soket DIN mudah terbaca terbalik.</li>
            <li>Ukur tegangan PTT dan KEY. Rangkaian ini hanya untuk jalur positif bertegangan rendah.</li>
            <li>Lepas JP4 jika radio memakai logika 3,3 V.</li>
            <li>Cocokkan urutan kaki B0505S-1W dan BC547B dengan datasheet.</li>
            <li>Isolasinya untuk memutus ground loop, bukan pengaman listrik PLN.</li>
          </ul></div>
          <div className="card"><h3>Unduh berkas</h3><ul className="files big">{files.map(([f, n, d]) => <li key={f}><a href={'files/' + f} download>{n}</a><small>{d}</small></li>)}</ul></div>
        </div>
        <details className="fold"><summary>Daftar komponen</summary><div><table className="bom"><thead><tr><th>Komponen</th><th>Jumlah</th><th>Kode di papan</th></tr></thead><tbody>{bom.map((b) => <tr key={b.part + b.note}><td>{b.part}<small>{b.note}</small></td><td>{b.qty}</td><td>{b.refs.join(', ') || '-'}</td></tr>)}</tbody></table></div></details>
        <details className="fold"><summary>Gambar skema</summary><div><p className="mut">Ketuk gambar untuk membukanya lebih besar.</p><a className="sheet" href="files/cat-universal-skema.png" target="_blank"><img loading="lazy" src="files/cat-universal-skema.svg" alt="Skema lengkap interface CAT universal" width={1700} height={1270} /></a></div></details>
        <details className="fold"><summary>Gambar PCB</summary><div><p className="mut">Ukuran 100 x 72 mm, dua lapis. Merah lapis atas, biru lapis bawah. Ketuk gambar untuk membukanya lebih besar.</p><a className="sheet" href="files/cat-universal-pcb.svg" target="_blank"><img loading="lazy" src="files/cat-universal-pcb.svg" alt="Jalur PCB" width={1200} height={864} /></a></div></details>
        <details className="fold"><summary>Arti istilah</summary><div><dl className="terms">{terms.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></div></details>
      </section>
    </main>
  )
}
