import type { Metadata } from 'next'
import Builder from '../../components/Builder'

export const metadata: Metadata = { title: 'Buat rangkaian baru' }
export default function Page() {
  return <main><header><h1>Buat skema dan PCB dari kalimat</h1><p>Tulis kebutuhannya. Skema, PCB, daftar komponen, dan simulasinya dibuatkan.</p></header><Builder /></main>
}
