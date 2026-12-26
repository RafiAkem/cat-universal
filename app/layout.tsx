import type { Metadata } from 'next'
import TextSize, { textSizeScript } from '../components/TextSize'
import './globals.css'
import './builder.css'
import './editor.css'

export const metadata: Metadata = { title: 'CAT Universal', description: 'Setting, simulasi, dan file PCB interface CAT untuk Kenwood, Yaesu, dan Icom.', robots: { index: false } }
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="id" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: textSizeScript }} /></head><body><div className="site"><b>CAT Universal</b><TextSize /></div>{children}</body></html>
}
