import { readFile } from 'fs/promises'
import path from 'path'
import { findJob, root } from '../../../../../lib/jobs'
import { fail } from '../../../../../lib/limit'

const types: Record<string, string> = { 'skema.svg': 'image/svg+xml', 'pcb.svg': 'image/svg+xml', 'gerber.zip': 'application/zip', 'kicad.zip': 'application/zip', 'komponen.csv': 'text/csv; charset=utf-8' }
export async function GET(_: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params
  if (findJob(id)?.state !== 'done' || !Object.hasOwn(types, file)) return fail('Berkas tidak ditemukan.', 404)
  // SVG text comes from the AI, so scripts are blocked when it is opened directly
  try { return new Response(new Uint8Array(await readFile(path.join(root, id, file))), { headers: { 'content-type': types[file], 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'x-content-type-options': 'nosniff' } }) }
  catch { return fail('Berkas tidak ditemukan.', 404) }
}
