import type { Metadata } from 'next'
// Atkinson Hyperlegible is drawn for readers with low vision: 0 and O, 1, l and I all look different
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import Tabs from '../components/Tabs'
import TextSize, { textSizeScript } from '../components/TextSize'
import './globals.css'
import './home.css'
import './builder.css'
import './editor.css'

export const metadata: Metadata = { title: 'CAT Universal', description: 'Setting, simulasi, dan file PCB interface CAT untuk Kenwood, Yaesu, dan Icom.', robots: { index: false } }
const Logo = () => <span className="logo"><svg viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="7" fill="none" stroke="#fff" strokeOpacity=".5" /><path d="M8 11h7l4 5h5M8 21h7l4-5" fill="none" stroke="#e0b255" strokeWidth="2.5" strokeLinecap="round" /><circle cx="8" cy="11" r="2.6" fill="#fff" /><circle cx="8" cy="21" r="2.6" fill="#fff" /><circle cx="24" cy="16" r="2.6" fill="#fff" /></svg>CAT Universal</span>
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="id" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: textSizeScript }} /></head><body><header className="site"><div><Logo /><Tabs /><TextSize /></div></header>{children}</body></html>
}
