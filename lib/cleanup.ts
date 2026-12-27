// Deletes circuits after the promised time, also on a server nobody visits.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'fs'
import path from 'path'
import { isId, jobs, KEEP_DAYS, root } from './jobs.ts'

const DAY = 24 * 3_600_000
/** Only a circuit that surely failed may go when finished ones are kept for good. An unreadable file is left alone. */
const failed = (d: string) => { const f = path.join(/* turbopackIgnore: true */ root, d, 'job.json'); return !existsSync(f) || JSON.parse(readFileSync(f, 'utf8')).state === 'failed' }
const expired = (d: string) => { const age = Date.now() - statSync(path.join(/* turbopackIgnore: true */ root, d)).mtimeMs; return KEEP_DAYS ? age > KEEP_DAYS * DAY : age > 30 * DAY && failed(d) }

export function clean() {
  mkdirSync(root, { recursive: true })
  // The folder may be shared, so only folders named like a circuit are ours to delete
  for (const d of readdirSync(/* turbopackIgnore: true */ root)) if (isId(d) && jobs.get(d)?.state !== 'busy') try { if (expired(d)) { rmSync(path.join(/* turbopackIgnore: true */ root, d), { recursive: true, force: true }); jobs.delete(d) } } catch (e) { console.error('clean', d, (e as Error).message) }
}
export function start() {
  const run = () => { try { clean() } catch (e) { console.error('clean', (e as Error).message) } }
  run(); setInterval(run, 6 * 3_600_000).unref()
}
