'use client'
import { useEffect, useState } from 'react'

const sizes = [['', 'Tulisan biasa'], ['big', 'Tulisan besar'], ['huge', 'Tulisan sangat besar']]
/** Runs before the first paint, so the page does not jump from small to large text. */
export const textSizeScript = `try{var s=localStorage.getItem('cat-text');if(s==='big'||s==='huge')document.documentElement.dataset.text=s}catch(e){}`

/** Text size relative to the normal 16 px, for drawings that cannot use rem. */
export function useTextScale() {
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const read = () => setScale(parseFloat(getComputedStyle(document.documentElement).fontSize) / 16)
    const o = new MutationObserver(read); o.observe(document.documentElement, { attributeFilter: ['data-text'] }); read()
    return () => o.disconnect()
  }, [])
  return scale
}

/** Three text sizes, remembered in this browser. */
export default function TextSize() {
  const [size, setSize] = useState('')
  useEffect(() => { setSize(document.documentElement.dataset.text ?? '') }, [])
  const choose = (next: string) => {
    setSize(next); if (next) document.documentElement.dataset.text = next; else delete document.documentElement.dataset.text
    try { localStorage.setItem('cat-text', next) } catch { /* works until the page is closed */ }
  }
  return <div className="size" role="group" aria-label="Ukuran tulisan"><span>Ukuran tulisan</span>{sizes.map(([id, name]) => <button type="button" key={id} aria-label={name} title={name} aria-pressed={size === id} onClick={() => choose(id)}>A</button>)}</div>
}
