import { mkdirSync, rmSync } from 'fs'
import { randomUUID } from 'crypto'
import path from 'path'
import { AiError } from '../../../lib/ai'
import { design, Refused } from '../../../lib/designer'
import { clean } from '../../../lib/cleanup'
import { jobs, KEEP_DAYS, listJobs, root, saveJob } from '../../../lib/jobs'
import { Tracker } from '../../../lib/progress'
import { allow, fail, readJson, withinDailyBudget } from '../../../lib/limit'

/** Everyone's circuits. Off by default, because on an open site it would show them to strangers. */
export function GET() {
  return Response.json({ circuits: process.env.CIRCUIT_SHARED_LIST === '1' ? listJobs() : null, keepDays: KEEP_DAYS }, { headers: { 'cache-control': 'no-store' } })
}
export async function POST(req: Request) {
  const b = await readJson(req, 10_000), text = typeof b?.text === 'string' ? b.text.trim() : ''
  if (text.length < 8 || text.length > 1500) return fail('Tulis kebutuhan rangkaian, 8 sampai 1500 huruf.', 400)
  // The layout engine needs about 450 MB, so one design runs at a time
  for (const j of jobs.values()) if (j.state === 'busy') return fail(`Sedang ada rangkaian lain yang dibuat. Coba lagi kira-kira ${Math.max(10, Math.ceil(j.track.view().remaining / 10) * 10)} detik lagi.`, 429)
  if (!allow(req, 'circuit', 10, 3_600_000)) return fail('Batas 10 rangkaian per jam tercapai. Coba lagi nanti.', 429)
  if (!withinDailyBudget(Number(process.env.CIRCUIT_DAILY_LIMIT) || 30, 'circuit')) return fail('Jatah rangkaian hari ini sudah habis. Coba lagi besok.', 429)
  const id = randomUUID(), dir = path.join(root, id)
  // Checked before the AI is asked
  try { clean(); mkdirSync(dir) } catch (e) { console.error('storage', (e as Error).message); return fail('Penyimpanan server bermasalah, jadi rangkaian belum bisa dibuat. Coba lagi nanti.', 500) }
  const track = new Tracker()
  if (!saveJob(id, { state: 'busy', text, track })) { jobs.delete(id); try { rmSync(dir, { recursive: true, force: true }) } catch { /* cleaned up later */ } return fail('Penyimpanan server penuh, jadi rangkaian belum bisa dibuat. Coba lagi nanti.', 500) }
  design(text, dir, track)
    .then((result) => { const done = { state: 'done' as const, text, result }; if (!saveJob(id, done)) jobs.set(id, { ...done, unsaved: true }) })
    .catch((e) => {
      if (!(e instanceof Refused || e instanceof AiError)) console.error(e)
      saveJob(id, { state: 'failed', text, refused: e instanceof Refused, error: e instanceof Refused || e instanceof AiError ? e.message : 'Terjadi kesalahan di server.' })
    })
  return Response.json({ id })
}
