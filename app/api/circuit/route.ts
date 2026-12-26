import { mkdirSync, readdirSync, rmSync, statSync } from 'fs'
import { randomUUID } from 'crypto'
import path from 'path'
import { AiError } from '../../../lib/ai'
import { design, Refused } from '../../../lib/designer'
import { jobs, KEEP_DAYS, root, saveJob } from '../../../lib/jobs'
import { Tracker } from '../../../lib/progress'
import { allow, fail, readJson, withinDailyBudget } from '../../../lib/limit'

const KEEP_MS = KEEP_DAYS * 24 * 3_600_000
function clean() {
  mkdirSync(root, { recursive: true })
  for (const d of readdirSync(root)) if (jobs.get(d)?.state !== 'busy' && Date.now() - statSync(path.join(root, d)).mtimeMs > KEEP_MS) { rmSync(path.join(root, d), { recursive: true, force: true }); jobs.delete(d) }
}
export async function POST(req: Request) {
  const b = await readJson(req, 10_000), text = typeof b?.text === 'string' ? b.text.trim() : ''
  if (text.length < 8 || text.length > 1500) return fail('Tulis kebutuhan rangkaian, 8 sampai 1500 huruf.', 400)
  // The layout engine needs about 450 MB, so one design runs at a time
  for (const j of jobs.values()) if (j.state === 'busy') return fail(`Sedang ada rangkaian lain yang dibuat. Coba lagi kira-kira ${Math.max(10, Math.ceil(j.track.view().remaining / 10) * 10)} detik lagi.`, 429)
  if (!allow(req, 'circuit', 10, 3_600_000)) return fail('Batas 10 rangkaian per jam tercapai. Coba lagi nanti.', 429)
  if (!withinDailyBudget(Number(process.env.CIRCUIT_DAILY_LIMIT) || 30, 'circuit')) return fail('Jatah rangkaian hari ini sudah habis. Coba lagi besok.', 429)
  clean()
  const id = randomUUID(), dir = path.join(root, id); mkdirSync(dir)
  const track = new Tracker(); saveJob(id, { state: 'busy', text, track })
  design(text, dir, track)
    .then((result) => saveJob(id, { state: 'done', text, result }))
    .catch((e) => {
      if (!(e instanceof Refused || e instanceof AiError)) console.error(e)
      saveJob(id, { state: 'failed', text, refused: e instanceof Refused, error: e instanceof Refused || e instanceof AiError ? e.message : 'Terjadi kesalahan di server.' })
    })
  return Response.json({ id })
}
