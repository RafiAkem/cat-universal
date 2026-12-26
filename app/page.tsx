import { readFileSync } from 'fs'
import Configurator from '../components/Configurator'
import Tabs from '../components/Tabs'

export type Item = { part: string; note: string; refs: string[]; qty: number }
const files = [
  ['cat-universal-gerbers.zip', 'Gerber', 'Untuk pesan cetak PCB'], ['cat-universal-kicad.zip', 'Proyek KiCad', 'Untuk mengubah desain'],
  ['cat-universal-skema.png', 'Skema PNG', 'Untuk dibagikan'], ['cat-universal-komponen.csv', 'Daftar komponen', 'Untuk belanja'],
]
export default function Page() {
  const bom: Item[] = JSON.parse(readFileSync('public/data/bom.json', 'utf8'))
  return (
    <main>
      <header><h1>Satu papan CAT untuk Kenwood, Yaesu, dan Icom</h1><p>Pilih radio, atur pin dan jumper, lalu cek simulasinya.</p></header>
      <Tabs current="cat" />
      <Configurator bom={bom} />
      <section><h2>Skema</h2><a className="sheet" href="files/cat-universal-skema.png" target="_blank"><img src="files/cat-universal-skema.svg" alt="Skema lengkap interface CAT universal" width={1700} height={1270} /></a></section>
      <section><h2>PCB</h2><p className="mut">100 x 72 mm, dua lapis. Merah lapis atas, biru lapis bawah.</p><a className="sheet" href="files/cat-universal-pcb.svg" target="_blank"><img src="files/cat-universal-pcb.svg" alt="Jalur PCB" width={1200} height={864} /></a></section>
      <section className="split">
        <div><h2>Komponen</h2><table><thead><tr><th>Komponen</th><th>Jumlah</th><th>Kode</th></tr></thead><tbody>{bom.map((b) => <tr key={b.part + b.note}><td>{b.part}<small>{b.note}</small></td><td>{b.qty}</td><td>{b.refs.join(', ') || '-'}</td></tr>)}</tbody></table></div>
        <div><h2>Unduh</h2><ul className="files">{files.map(([f, n, d]) => <li key={f}><a href={'files/' + f} download>{n}</a><small>{d}</small></li>)}</ul>
          <h2>Sebelum dirakit</h2><ul className="checks">
            <li>Papan ini baru lolos simulasi, belum dirakit atau dicoba ke radio.</li>
            <li>Cocokkan pin dengan manual radio. Soket DIN mudah terbaca terbalik.</li>
            <li>Ukur tegangan PTT dan KEY. Rangkaian ini hanya untuk jalur positif bertegangan rendah.</li>
            <li>Lepas JP4 jika radio memakai logika 3,3 V.</li>
            <li>Cocokkan urutan kaki B0505S-1W dan BC547B dengan datasheet.</li>
            <li>Isolasinya untuk memutus ground loop, bukan pengaman listrik PLN.</li>
          </ul></div>
      </section>
    </main>
  )
}
