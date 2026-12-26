import { AiError, extract } from '../../../lib/ai'
import { allow, fail, readJson, withinDailyBudget } from '../../../lib/limit'
import { evaluate, matchBuiltIn } from '../../../lib/profile'
import { radios } from '../../../lib/radios'

export const maxDuration = 200
export async function POST(req: Request) {
  const b = await readJson(req, 9_000_000)
  if (!b) return fail('Data terlalu besar atau rusak.', 400)
  const text = typeof b.text === 'string' ? b.text.trim() : '', images: unknown[] = Array.isArray(b.images) ? b.images : []
  if (text.length > 30_000) return fail('Teks terlalu panjang. Tempel bagian konektornya saja.', 400)
  if (images.length > 2 || !images.every((i) => typeof i === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(i))) return fail('Pakai maksimal 2 foto PNG, JPG, atau WebP.', 400)
  if (!images.length) {
    const m = matchBuiltIn(text, radios)
    if (m) return Response.json({ builtIn: m.id, name: m.name })
    if (text.length < 80) return fail('Radio ini belum ada di daftar. Tempel teks atau foto halaman manual tentang konektor CAT.', 422)
  }
  if (!allow(req, 'ai', 10, 3_600_000)) return fail('Batas 10 kali baca per jam tercapai. Coba lagi nanti.', 429)
  if (!withinDailyBudget(Number(process.env.AI_DAILY_LIMIT) || 100)) return fail('Jatah AI hari ini sudah habis. Coba lagi besok.', 429)
  try {
    // Quotes can only be checked by code when text is the only source
    return Response.json({ result: evaluate(await extract(text, images as string[]), images.length ? null : text) })
  } catch (e) { if (e instanceof AiError) return fail(e.message, 502); console.error(e); return fail('Terjadi kesalahan di server.', 500) }
}
