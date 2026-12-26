// Running and finished designs. Kept in memory, so a restart forgets them.
import os from 'os'
import path from 'path'
import type { Design } from './designer'
import type { Tracker } from './progress'

export type Job = { state: 'busy'; text: string; track: Tracker } | { state: 'done'; text: string; result: Design } | { state: 'failed'; error: string; text: string; refused: boolean }
export const root = path.join(os.tmpdir(), 'cat-circuits')
// Route files are bundled separately, so share one map through the process
const g = globalThis as unknown as { circuitJobs?: Map<string, Job> }
export const jobs = (g.circuitJobs ??= new Map())
