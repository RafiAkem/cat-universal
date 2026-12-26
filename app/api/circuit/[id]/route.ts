import { findJob } from '../../../../lib/jobs'
import { fail } from '../../../../lib/limit'
import type { Design } from '../../../../lib/designer'
import type { Progress } from '../../../../lib/progress'

export type JobView = { state: 'busy'; text: string; progress: Progress } | { state: 'done'; text: string; result: Design; unsaved?: boolean } | { state: 'failed'; text: string; error: string; refused: boolean }

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const job = findJob((await params).id)
  const view: JobView | undefined = job?.state === 'busy' ? { state: 'busy', text: job.text, progress: job.track.view() } : job
  return view ? Response.json(view, { headers: { 'cache-control': 'no-store' } }) : fail('Hasil ini sudah dihapus. Buat lagi dari awal.', 404)
}
