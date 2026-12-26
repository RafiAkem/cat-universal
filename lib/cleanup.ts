// Deletes circuits after the promised time, also on a server nobody visits.
import { mkdirSync, readdirSync, rmSync, statSync } from 'fs'
import path from 'path'
import { isId, jobs, KEEP_DAYS, root } from './jobs.ts'

export function clean() {
  mkdirSync(root, { recursive: true })
  // The folder may be shared, so only folders named like a circuit are ours to delete
  for (const d of readdirSync(/* turbopackIgnore: true */ root)) if (isId(d) && jobs.get(d)?.state !== 'busy') try { if (Date.now() - statSync(path.join(/* turbopackIgnore: true */ root, d)).mtimeMs > KEEP_DAYS * 24 * 3_600_000) { rmSync(path.join(/* turbopackIgnore: true */ root, d), { recursive: true, force: true }); jobs.delete(d) } } catch (e) { console.error('clean', d, (e as Error).message) }
}
export function start() {
  const run = () => { try { clean() } catch (e) { console.error('clean', (e as Error).message) } }
  run(); setInterval(run, 6 * 3_600_000).unref()
}
