'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Help } from '../app/api/circuit/[id]/help/route'
import type { Built } from '../lib/designer'
import { pinsOf, type Circuit } from '../lib/circuit'
import { checkPlacement, fixedToEdge, holesOf, outline, padsAt, padSize, resize, SIZE, type Layout, type Spot } from '../lib/placement'

const STEP = 0.635, WAIT = 900
const layoutOf = (b: Built['board']): Layout => ({ w: b.w, h: b.h, parts: b.parts.map((q) => ({ ref: q.p.ref, x: q.x, y: q.y, r: q.r })) })
const same = (a: Layout, b: Layout) => JSON.stringify(a) === JSON.stringify(b)
type Route = { state: 'fresh' | 'waiting' | 'routing' } | { state: 'failed'; text: string; nets: string[]; layout: boolean }
type Aid = { state: 'asking' } | { state: 'error'; text: string } | { state: 'ready'; help: Help; at: number }

/** Shortest set of straight lines that joins all points: what still has to be connected by copper. */
function airwires(p: [number, number][]) {
  const out: [number, number][][] = [], left = p.slice(1), done = p.slice(0, 1)
  while (left.length) {
    let best = [0, 0], d = Infinity
    done.forEach((a, i) => left.forEach((b, k) => { const q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (q < d) { d = q; best = [i, k] } }))
    out.push([done[best[0]], left[best[1]]]); done.push(...left.splice(best[1], 1))
  }
  return out
}

export default function PcbEditor({ id, circuit, built, picked, onPick, onBuilt, onMoving }: { id: string; circuit: Circuit; built: Built; picked: string | null; onPick: (ref: string | null) => void; onBuilt: (b: Built) => void; onMoving: (yes: boolean) => void }) {
  const routed = useMemo(() => layoutOf(built.board), [built]), [now, setNow] = useState(routed), [past, setPast] = useState<Layout[]>([]), [route, setRoute] = useState<Route>({ state: 'fresh' }), [again, setAgain] = useState(0), [dragging, setDragging] = useState(false), [aid, setAid] = useState<Aid | null>(null), asking = useRef<AbortController | null>(null)
  const first = useRef(routed), svg = useRef<SVGSVGElement>(null), drag = useRef<{ ref: string; dx: number; dy: number; from: Layout } | null>(null), notify = useRef(onBuilt); notify.current = onBuilt
  const part = (ref: string) => circuit.parts.find((p) => p.ref === ref)!, barrier = built.board.barrier
  const problems = useMemo(() => checkPlacement(circuit, barrier, now), [circuit, barrier, now]), bad = new Set(problems.flatMap((p) => p.refs)), stale = !same(now, routed), blocked = problems.length > 0

  // Once the parts rest in a possible place, the server makes real copper for them
  useEffect(() => {
    if (!stale) { setRoute({ state: 'fresh' }); return }
    if (blocked || dragging) { setRoute({ state: 'waiting' }); return }
    const c = new AbortController(); let timer: ReturnType<typeof setTimeout>, tries = 0
    setRoute({ state: 'routing' })
    const go = async () => {
      const r = await fetch(`api/circuit/${id}/layout`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(now), signal: c.signal }).catch(() => null), d = await r?.json().catch(() => null)
      if (c.signal.aborted) return
      // The server's positions are the ones in the files, so the editor continues from exactly those
      if (r?.ok) { setNow(layoutOf(d.built.board)); notify.current(d.built) }
      else if (r?.status === 429 && ++tries < 20) timer = setTimeout(go, 3000)
      else setRoute({ state: 'failed', text: d?.error ?? 'Tidak bisa terhubung ke server. Periksa internet, lalu coba lagi.', nets: d?.nets ?? [], layout: r?.status === 422 })
    }
    timer = setTimeout(go, WAIT); return () => { c.abort(); clearTimeout(timer) }
  }, [now, stale, blocked, dragging, id, again])

  // Saving part values would route the last finished board and drop a move that is still open
  useEffect(() => { onMoving(stale) }, [stale, onMoving])
  // Advice belongs to one layout, so any change clears it
  useEffect(() => { setAid(null); return () => asking.current?.abort() }, [now])
  const askHelp = async () => {
    const c = (asking.current = new AbortController()); setAid({ state: 'asking' })
    const r = await fetch(`api/circuit/${id}/help`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...now, ...(route.state === 'failed' && { nets: route.nets }) }), signal: c.signal }).catch(() => null), d = await r?.json().catch(() => null)
    if (!c.signal.aborted) setAid(r?.ok ? { state: 'ready', help: d, at: 0 } : { state: 'error', text: d?.error ?? 'Tidak bisa terhubung ke server. Periksa internet, lalu coba lagi.' })
  }
  const change = (next: Layout, from = now) => { if (same(next, from)) return; setPast((p) => [...p.slice(-49), from]); setNow(next) }
  const edit = (ref: string, f: (s: Spot) => Spot) => ({ ...now, parts: now.parts.map((s) => (s.ref === ref ? f(s) : s)) })
  const limit = (v: number, half: number) => +Math.max(-half - 4, Math.min(half + 4, v)).toFixed(2)
  const shift = (ref: string, x: number, y: number) => edit(ref, (s) => ({ ...s, x: fixedToEdge(part(ref)) ? s.x : limit(s.x + Math.round((x - s.x) / STEP) * STEP, now.w / 2), y: limit(s.y + Math.round((y - s.y) / STEP) * STEP, now.h / 2) }))
  const rotate = () => { if (picked && !fixedToEdge(part(picked))) change(edit(picked, (s) => ({ ...s, r: (s.r + 90) % 360 }))) }
  const point = (e: React.PointerEvent) => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse()); return [q.x, -q.y] }
  const start = (e: React.PointerEvent, s: Spot) => { if (e.button) return; e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId); const [x, y] = point(e); drag.current = { ref: s.ref, dx: s.x - x, dy: s.y - y, from: now }; onPick(s.ref); setDragging(true) }
  const move = (e: React.PointerEvent) => { const d = drag.current; if (!d) return; const [x, y] = point(e); setNow(shift(d.ref, x + d.dx, y + d.dy)) }
  const end = () => { const d = drag.current; drag.current = null; setDragging(false); if (d && !same(d.from, now)) setPast((p) => [...p.slice(-49), d.from]) }
  const keys = (e: React.KeyboardEvent, s: Spot) => {
    const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[e.key]
    if (by) { e.preventDefault(); onPick(s.ref); change(shift(s.ref, s.x + by[0] * 2 * STEP, s.y + by[1] * 2 * STEP)) } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(s.ref) } else if (e.key.toLowerCase() === 'r' && s.ref === picked) rotate()
  }
  const grow = (by: number) => change(resize(circuit, now, now.w + by, now.h + by)), fits = (by: number) => Math.min(now.w, now.h) + by >= SIZE.min && Math.max(now.w, now.h) + by <= SIZE.max

  // Copper of nets with a moved part no longer fits, so those show as straight dashed lines instead
  const resized = now.w !== routed.w || now.h !== routed.h, moved = new Set(now.parts.filter((s, i) => !same(s as any, routed.parts[i] as any)).map((s) => s.ref))
  const loose = new Set(circuit.nets.flatMap((n, i) => (n.pins.some((q) => moved.has(q.split('.')[0])) ? [i] : [])))
  const spot = (ref: string) => now.parts.find((s) => s.ref === ref)!, failed = route.state === 'failed' ? new Set(route.nets) : null
  const pinAt = useMemo(() => { const m: Record<string, [number, number]> = {}; for (const p of circuit.parts) { const s = now.parts.find((x) => x.ref === p.ref)!, pads = padsAt(p, s); pinsOf(p).forEach((x, i) => { m[`${p.ref}.${x}`] = pads[i] }) } return m }, [circuit, now])
  const M = 5, W = now.w + 2 * M, H = now.h + 2 * M
  const idea = aid?.state === 'ready' ? aid.help.options[aid.at] : null, canAsk = !dragging && (blocked || (route.state === 'failed' && route.layout))
  const verdict = blocked ? 'bad' : route.state === 'failed' ? 'bad' : stale ? 'wait' : 'good'
  return (
    <div className="editor" data-testid="editor">
      <div className={'verdict ' + verdict} role="status" data-testid="verdict">
        {blocked ? <><b>Susunan ini belum bisa dipakai</b>{problems.slice(0, 4).map((p) => <span key={p.text}>{p.text}</span>)}{problems.length > 4 && <span>Dan {problems.length - 4} masalah lain.</span>}</>
          : route.state === 'failed' ? <><b>Susunan ini belum bisa dipakai</b><span>{route.text}</span>{route.nets.length > 0 && <span>Sambungan yang macet: {route.nets.join(', ')}. Beri ruang lebih di sekitarnya atau perbesar papan.</span>}<button type="button" onClick={() => setAgain((n) => n + 1)}>Coba lagi</button></>
            : stale ? <><b>Posisinya aman</b><span>{dragging ? 'Lepaskan untuk membuat jalurnya.' : `Membuat dan memeriksa jalur tembaga, sekitar ${circuit.parts.some((p) => p.type === 'ft232') ? 40 : 10} detik.`}</span></>
              : <><b>Susunan ini lolos pemeriksaan</b><span>Semua sambungan tersambung dan tidak ada yang bersentuhan. Berkas unduhan sesuai susunan ini.</span></>}
      </div>
      {canAsk && <div className="aid" data-testid="aid" aria-live="polite">
        {!aid ? <button type="button" className="primary" onClick={askHelp}>Minta saran AI</button> : aid.state === 'asking' ? <p>AI sedang mencari cara memperbaikinya...</p>
          : aid.state === 'error' ? <><p>{aid.text}</p><button type="button" onClick={askHelp}>Coba lagi</button></>
            : <>{aid.help.why ? <p>{aid.help.why}</p> : <p className="mut">AI sedang tidak tersedia. Saran ini dari pemeriksa otomatis.</p>}
              <p><b>{aid.at ? 'Saran lain' : 'Saran'}: {idea!.text}</b></p>{!aid.at && aid.help.because && <p>{aid.help.because}</p>}
              <div className="row"><button type="button" className="primary" onClick={() => change(idea!.layout)}>Terapkan</button>{aid.help.options.length > 1 && <button type="button" onClick={() => setAid({ ...aid, at: (aid.at + 1) % aid.help.options.length })}>Lihat saran lain</button>}</div></>}
      </div>}
      <svg ref={svg} viewBox={`${-W / 2} ${-H / 2} ${W} ${H}`} role="group" aria-label="Papan PCB yang bisa diubah" onPointerDown={(e) => { if (!(e.target as Element).closest('.item')) onPick(null) }}>
        <rect className="plate" x={-now.w / 2} y={-now.h / 2} width={now.w} height={now.h} rx={1.2} />
        {barrier !== null && <line className="barrier" x1={barrier} x2={barrier} y1={-now.h / 2} y2={now.h / 2} />}
        {holesOf(now.w, now.h).map(([x, y], i) => <circle key={i} className="screw" cx={x} cy={y} r={1.6} />)}
        <g className="copper">{!resized && [0, 1].map((top) => built.board.traces.map((t, i) => (t[4] === top && !loose.has(t[6]) ? <line key={top + '-' + i} className={top ? 'top' : 'under'} x1={t[0]} y1={-t[1]} x2={t[2]} y2={-t[3]} strokeWidth={t[5]} /> : null)))}
          {!resized && built.board.vias.map((v, i) => (loose.has(v[2]) ? null : <circle key={i} className="via" cx={v[0]} cy={-v[1]} r={0.45} />))}</g>
        {now.parts.map((s) => {
          const p = part(s.ref), o = outline(p, s.r), pads = padsAt(p, s), flat = padSize(p, s.r), size = Math.min(2.4, Math.max(1.7, Math.min(o.w, o.h) * 0.5)), above = p.type === 'connector' && p.style !== 'db9'
          return <g key={s.ref} className={['item', s.ref === picked && 'picked', bad.has(s.ref) && 'clash'].filter(Boolean).join(' ')} data-ref={s.ref} tabIndex={0} role="button" aria-pressed={s.ref === picked} aria-label={`${s.ref}. Tombol panah untuk menggeser, R untuk memutar.`} onPointerDown={(e) => start(e, s)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={(e) => keys(e, s)}>
            <rect className="grab" x={s.x - o.w / 2 - 1} y={-s.y - o.h / 2 - 1} width={o.w + 2} height={o.h + 2} /><rect className="shape" x={s.x - o.w / 2} y={-s.y - o.h / 2} width={o.w} height={o.h} rx={0.6} />
            {pads.map(([x, y], i) => (flat ? <rect key={i} className="pad" x={x - flat.w / 2} y={-y - flat.h / 2} width={flat.w} height={flat.h} /> : i ? <circle key={i} className="pad" cx={x} cy={-y} r={0.8} /> : <rect key={i} className="pad" x={x - 0.8} y={-y - 0.8} width={1.6} height={1.6} />))}
            <text x={s.x} y={above ? -s.y - o.h / 2 - 0.7 : -s.y + size * 0.36} fontSize={size}>{s.ref}</text>
          </g>
        })}
        {idea && <g className="idea">{idea.layout.parts.filter((s) => !same(s as any, spot(s.ref) as any)).map((s) => { const o = outline(part(s.ref), s.r); return <rect key={s.ref} x={s.x - o.w / 2} y={-s.y - o.h / 2} width={o.w} height={o.h} rx={0.6} /> })}</g>}
        <g className="air">{circuit.nets.map((n, i) => (resized || loose.has(i) || failed?.has(n.name) ? airwires(n.pins.filter((q) => spot(q.split('.')[0])).map((q) => pinAt[q])).map(([a, b], k) => <line key={n.name + k} className={failed?.has(n.name) ? 'stuck' : ''} x1={a[0]} y1={-a[1]} x2={b[0]} y2={-b[1]} />) : null))}</g>
      </svg>
      <div className="tools">
        <button type="button" onClick={rotate} disabled={!picked || fixedToEdge(part(picked))}>Putar{picked ? ` ${picked}` : ' komponen'}</button>
        <button type="button" onClick={() => { const p = past.at(-1); if (p) { setPast(past.slice(0, -1)); setNow(p) } }} disabled={!past.length}>Urungkan</button>
        <button type="button" onClick={() => change(first.current)} disabled={same(now, first.current)}>Susunan awal</button>
        <button type="button" onClick={() => grow(4)} disabled={!fits(4)}>Perbesar papan</button>
        <button type="button" onClick={() => grow(-4)} disabled={!fits(-4)}>Perkecil papan</button>
        <span className="mut">{now.w} x {now.h} mm</span>
      </div>
    </div>
  )
}
