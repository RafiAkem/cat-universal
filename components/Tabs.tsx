'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export default function Tabs() {
  const now = usePathname().replace(/\/$/, '') || '/'
  return <nav className="tabs" aria-label="Menu">{[['/', 'Atur radio'], ['/buat', 'Buat rangkaian baru']].map(([to, name]) => <Link key={to} href={to} aria-current={now === to ? 'page' : undefined}>{name}</Link>)}</nav>
}
