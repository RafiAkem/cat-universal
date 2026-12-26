import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = { title: 'CAT Universal', description: 'Setting, simulasi, dan file PCB interface CAT untuk Kenwood, Yaesu, dan Icom.', robots: { index: false } }
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="id"><body>{children}</body></html>
}
