// Running and finished designs. Each one is also written to disk, so a refresh or a server restart does not lose it.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import path from 'path'
import type { Design } from './designer'
import type { Tracker } from './progress'

export type Job = { state: 'busy'; text: string; track: Tracker } | { state: 'done'; text: string; result: Design } | { state: 'failed'; error: string; text: string; refused: boolean }
export const root = path.resolve(/* turbopackIgnore: true */ process.env.CIRCUIT_DATA_DIR || '.data/circuits')
export const KEEP_DAYS = 30
// Route files are bundled separately, so share one map through the process
const g = globalThis as unknown as { circuitJobs?: Map<string, Job> }
export const jobs = (g.circuitJobs ??= new Map())
const file = (id: string) => path.join(root, id, 'job.json')

export function saveJob(id: string, job: Job) {
  jobs.set(id, job)
  // A design cannot continue after a restart, so on disk a running one reads as interrupted
  const kept: Job = job.state === 'busy' ? { state: 'failed', text: job.text, refused: false, error: 'Server dimulai ulang saat rangkaian ini dibuat. Coba buat lagi.' } : job
  try { mkdirSync(path.join(root, id), { recursive: true }); writeFileSync(file(id) + '.new', JSON.stringify(kept)); renameSync(file(id) + '.new', file(id)) } catch (e) { console.error('save job', (e as Error).message) }
}
export function findJob(id: string): Job | undefined {
  const known = jobs.get(id); if (known) return known
  // The id becomes a folder name, so only real ids reach the disk
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) || !existsSync(file(id))) return
  try { const job = JSON.parse(readFileSync(file(id), 'utf8')) as Job; jobs.set(id, job); return job } catch { return }
}
