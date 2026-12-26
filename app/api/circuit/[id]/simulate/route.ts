// Simulates a finished circuit again with other part values, supply voltages or held inputs. Nothing is saved.
import { isError, run, type Sim } from '../../../../../lib/designer'
import { findJob } from '../../../../../lib/jobs'
import { allow, fail, readJson } from '../../../../../lib/limit'
import { applyChanges, type Tolerance } from '../../../../../lib/whatif'

export const maxDuration = 45
const cache = new Map<string, string>()
let running = 0
const send = (body: string) => new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, raw = await readJson(req, 10_000), job = findJob(id)
  if (job?.state !== 'done') return fail('Hasil ini sudah dihapus. Buat lagi dari awal.', 404)
  const next = raw && typeof raw === 'object' ? applyChanges(job.result.circuit, raw) : null
  if (!next) return fail('Perubahan ini tidak bisa disimulasikan.', 400)
  const { circuit, hold } = next, tolerance = raw.tolerance === true
  // Made from the applied changes, so the same circuit is found again however the request was written
  const key = JSON.stringify([id, tolerance, circuit.parts.map((p) => [p.value ?? 0, p.position ?? 0]), circuit.supplies.map((s) => s.volts), Object.entries(hold).sort()]), known = cache.get(key)
  if (known) return send(known)
  if (running >= 2) return fail('Simulasi sedang penuh. Coba lagi sebentar.', 429)
  if (!(tolerance ? allow(req, 'tolerance', 60, 3_600_000) : allow(req, 'whatif', 600, 3_600_000))) return fail('Batas simulasi per jam tercapai. Coba lagi nanti.', 429)
  running++
  try {
    const made = await run<Sim | Tolerance>('sim.mjs', tolerance ? ['tolerance'] : [], { ...circuit, hold }, tolerance ? 40_000 : 20_000, undefined, req.signal)
    if (isError(made)) return fail('Rangkaian dengan nilai ini tidak bisa dihitung.', 422)
    const body = JSON.stringify(made)
    if (cache.size >= 100) cache.delete(cache.keys().next().value!)
    cache.set(key, body)
    return send(body)
  } catch (e) {
    if (req.signal.aborted) return fail('Dibatalkan.', 499)
    console.error('simulate', (e as Error).message)
    return fail('Rangkaian dengan nilai ini tidak bisa dihitung.', 422)
  } finally { running-- }
}
