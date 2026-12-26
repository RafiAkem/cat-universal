import type { Metadata } from 'next'
import Builder from '../../components/Builder'
import Tabs from '../../components/Tabs'

export const metadata: Metadata = { title: 'Buat rangkaian baru' }
export default function Page() {
  return <main><header><h1>Buat skema dan PCB dari kalimat</h1><p>Skema, PCB, daftar komponen, dan simulasinya dibuat dari permintaan yang ditulis.</p></header><Tabs current="new" /><Builder /></main>
}
