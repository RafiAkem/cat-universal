import Link from 'next/link'

export default function Tabs({ current }: { current: 'cat' | 'new' }) {
  return <nav className="tabs" aria-label="Menu"><Link href="/" aria-current={current === 'cat' ? 'page' : undefined}>Interface radio</Link><Link href="/buat" aria-current={current === 'new' ? 'page' : undefined}>Buat rangkaian</Link></nav>
}
