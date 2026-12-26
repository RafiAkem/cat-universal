import { jobs } from '../../../../lib/jobs'
import { fail } from '../../../../lib/limit'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const job = jobs.get((await params).id)
  return job ? Response.json(job, { headers: { 'cache-control': 'no-store' } }) : fail('Hasil ini sudah dihapus. Buat lagi dari awal.', 404)
}
