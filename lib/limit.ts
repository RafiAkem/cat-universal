// Per-process limits. Enough for one server; use a shared store when running several.
const hits = new Map<string, number[]>()
export function allow(req: Request, name: string, max: number, windowMs: number) {
  const ip = req.headers.get('x-real-ip') ?? 'local', key = name + ip, now = Date.now(), recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (hits.size > 5000) hits.clear()
  if (recent.length >= max) return false
  hits.set(key, [...recent, now]); return true
}
// Caps total spend across all visitors, whatever their IP
let day = '', used = 0
export function withinDailyBudget(max: number) {
  const today = new Date().toISOString().slice(0, 10)
  if (today !== day) { day = today; used = 0 }
  if (used >= max) return false
  used++; return true
}
export async function readJson(req: Request, maxBytes: number): Promise<any> {
  const reader = req.body?.getReader(); if (!reader) return null
  const parts: Uint8Array[] = []; let n = 0
  for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > maxBytes) { await reader.cancel(); return null } parts.push(value) }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8')) } catch { return null }
}
export const fail = (error: string, status: number) => Response.json({ error }, { status })
