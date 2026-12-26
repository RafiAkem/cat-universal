// Re-routes a finished board after the user moved parts or chose other part values. The downloads only change when the new board passes every check.
import { mkdirSync, rmSync } from 'fs'
import { randomUUID } from 'crypto'
import path from 'path'
import { buildBoard, isError, run, type Sim } from '../../../../../lib/designer'
import { findJob, jobs, root, saveJob } from '../../../../../lib/jobs'
import { allow, fail, readJson } from '../../../../../lib/limit'
import { applyChanges } from '../../../../../lib/whatif'
import { checkPlacement, holesOf, readLayout } from '../../../../../lib/placement'

let active: { id: string; stop: AbortController; done: Promise<unknown> } | null = null

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, raw = await readJson(req, 10_000), job = findJob(id)
  if (job?.state !== 'done') return fail('Hasil ini sudah dihapus. Buat lagi dari awal.', 404)
  const { built } = job.result, circuit = applyChanges(job.result.circuit, { values: raw?.values })?.circuit
  if (!circuit) return fail('Nilai komponen tidak valid.', 400)
  const layout = readLayout(circuit, raw)
  if (!layout) return fail('Susunan papan tidak valid.', 400)
  const problems = checkPlacement(circuit, built.board.barrier, layout)
  if (problems.length) return fail(problems[0].text, 422)
  if (!allow(req, 'layout', 240, 3_600_000)) return fail('Batas ubah papan per jam tercapai. Coba lagi nanti.', 403)
  // A newer move of the same board replaces the one still being routed
  while (active?.id === id) { active.stop.abort(); await active.done }
  if (req.signal.aborted) return fail('Dibatalkan.', 499)
  // Routing needs about 450 MB, so it waits for any other board
  if (active || [...jobs.values()].some((j) => j.state === 'busy')) return fail('Server sedang mengerjakan papan lain.', 429)
  // Each version gets its own folder. Saving the job switches to it in one step, so downloads never mix two boards.
  const files = 'v-' + randomUUID(), next = path.join(root, id, files), old = job.files, stop = new AbortController()
  let kept = false
  const work = (async () => {
    mkdirSync(next)
    // New values must prove themselves first, at the voltages the circuit was designed for
    const sim = raw.values ? await run<Sim>('sim.mjs', [], circuit, 20_000, undefined, stop.signal) : job.result.sim
    if (isError(sim) || sim.limits.length || sim.checks.some((x) => !x.pass)) return fail('Dengan nilai ini rangkaian tidak lolos simulasi, jadi belum disimpan.', 422)
    const made = await buildBoard([next, JSON.stringify({ ...layout, barrier: built.board.barrier, holes: holesOf(layout.w, layout.h) })], circuit, 150_000, undefined, stop.signal)
    if (isError(made)) return Response.json({ error: 'Jalur tembaga belum bisa dibuat dengan susunan ini.', nets: made.nets ?? [] }, { status: 422 })
    if (stop.signal.aborted) return fail('Diganti susunan yang lebih baru.', 409)
    if (!saveJob(id, { ...job, files, unsaved: undefined, result: { ...job.result, circuit, sim, built: made } })) { jobs.set(id, job); return fail('Penyimpanan server bermasalah, jadi perubahan belum disimpan. Coba lagi nanti.', 500) }
    kept = true; if (old) rmSync(path.join(root, id, old), { recursive: true, force: true })
    return Response.json({ built: made, circuit, sim })
  })().catch((e) => { if (stop.signal.aborted) return fail('Diganti susunan yang lebih baru.', 409); console.error(e); return Response.json({ error: 'Jalur tembaga belum bisa dibuat dengan susunan ini.', nets: [] }, { status: 422 }) })
    .finally(() => { if (!kept) rmSync(next, { recursive: true, force: true }); active = null })
  active = { id, stop, done: work }
  req.signal.addEventListener('abort', () => stop.abort(), { once: true })
  return work
}
