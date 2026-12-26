import { advise, type Advice } from '../../../../../lib/helper'
import { findJob } from '../../../../../lib/jobs'
import { allow, fail, readJson, withinDailyBudget } from '../../../../../lib/limit'
import { checkPlacement, readLayout } from '../../../../../lib/placement'
import { suggest, type Option } from '../../../../../lib/suggest'

export const maxDuration = 130
/** The best option comes first. Without "why" the AI did not answer and the order comes from the checker alone. */
export type Help = { why: string | null; because: string | null; options: Option[] }

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const raw = await readJson(req, 10_000), job = findJob((await params).id)
  if (job?.state !== 'done') return fail('Hasil ini sudah dihapus. Buat lagi dari awal.', 404)
  const { circuit, built } = job.result, layout = readLayout(circuit, raw)
  if (!layout) return fail('Susunan papan tidak valid.', 400)
  if (!allow(req, 'help', 60, 3_600_000)) return fail('Batas minta saran per jam tercapai. Coba lagi nanti.', 429)
  const problems = checkPlacement(circuit, built.board.barrier, layout), stuck = !problems.length && Array.isArray(raw.nets) ? circuit.nets.map((n) => n.name).filter((n) => raw.nets.includes(n)) : null
  if (!problems.length && !stuck) return fail('Susunan ini tidak punya masalah.', 400)
  const options = suggest(circuit, built.board.barrier, layout, stuck)
  if (!options.length) return fail('Belum ada tempat kosong yang cocok. Perbesar papan atau kembali ke susunan awal.', 422)
  let advice: Advice | null = null
  if (withinDailyBudget(Number(process.env.HELP_DAILY_LIMIT) || 100, 'help')) try { advice = await advise(circuit, problems, stuck, options) } catch (e) { console.error('helper', (e as Error).message) }
  const best = advice ? options[advice.choice - 1] : options[0]
  return Response.json({ why: advice?.why ?? null, because: advice?.because ?? null, options: [best, ...options.filter((o) => o !== best)] } satisfies Help)
}
