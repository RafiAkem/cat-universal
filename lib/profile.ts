// Turns facts read from a radio manual into wiring and jumpers. The AI never decides these:
// anything unknown, contradictory or unsafe stops here.
import type { Jumpers, Radio } from './radios'

export const roles = ['ground', 'data_from_radio', 'data_to_radio', 'data_bidirectional', 'ptt_input', 'handshake_to_radio', 'handshake_from_radio', 'power', 'other'] as const
export type Role = (typeof roles)[number]
export type Pin = { pin: number; label: string; role: Role; direction_stated: boolean; quote: string }
export type Extracted = {
  radio: string; plug: string; pins: Pin[]; pin_numbers_printed: boolean; socket_purpose: 'control' | 'audio' | 'unknown'
  level: 'ttl_5v' | 'ttl_3v3' | 'rs232' | 'usb' | 'unknown'; level_quote: string
  logic: 'normal' | 'inverted' | 'unknown'; logic_quote: string
  wiring: 'two_wire' | 'one_wire' | 'unknown'
  baud: number | null; baud_quote: string; format: string | null
}
export type Fact = { key: string; title: string; value: string; quote: string; found: boolean | null }
export type Result = { ok: boolean; radio: Radio | null; oneWire: boolean; inverted: boolean; facts: Fact[]; problems: string[]; warnings: string[] }

const roleName: Record<Role, string> = {
  ground: 'Ground', data_from_radio: 'Data keluar dari radio', data_to_radio: 'Data masuk ke radio', data_bidirectional: 'Data dua arah',
  ptt_input: 'PTT', handshake_to_radio: 'CTS radio', handshake_from_radio: 'RTS radio', power: 'Tegangan', other: 'Lainnya',
}
const clean = (s: string) => s.toLowerCase().replace(/[‐-―−]/g, '-').replace(/\s+/g, ' ').trim()
const volts = (s: string) => [...s.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:v\b|volt|vdc)/gi)].map((m) => parseFloat(m[1].replace(',', '.')))

export function evaluate(x: Extracted, source: string | null): Result {
  const problems: string[] = [], warnings: string[] = [], facts: Fact[] = []
  // null: the source is an image, so only the user can compare the quote
  const found = (q: string) => (source === null ? null : clean(q).length > 2 && clean(source).includes(clean(q)))
  const fact = (key: string, title: string, value: string, quote: string) => { const f = found(quote); facts.push({ key, title, value, quote, found: f }); if (f === false) problems.push(`Kutipan untuk ${title} tidak ada di teks manual.`) }
  const of = (r: Role) => x.pins.filter((p) => p.role === r)
  const one = (r: Role) => { const p = of(r); if (p.length > 1) problems.push(`Ada lebih dari satu pin untuk ${roleName[r]}.`); return p[0] }

  if (x.socket_purpose === 'audio') problems.push('Ini soket audio atau packet, bukan soket CAT. Cari bagian CAT, ACC, COM, atau REMOTE.')
  else if (x.socket_purpose === 'unknown') problems.push('Belum jelas apakah soket ini untuk kontrol komputer.')
  // A mono plug has no printed numbers: the tip is always pin 1 and the sleeve pin 2
  const says = (p: Pin, w: RegExp) => w.test(p.label + ' ' + p.quote), mono = x.pins.filter((p) => p.role !== 'other')
  const numbered = x.pin_numbers_printed || (/3[.,]5\s*mm/i.test(x.plug) && mono.length === 2 && mono.every((p) => (p.pin === 1 && says(p, /\btip\b/i)) || (p.pin === 2 && says(p, /\bsleeve\b/i))))
  if (!numbered) problems.push('Nomor pin tidak tercetak di manual ini. Cari tabel atau gambar yang menulis nomor pinnya.')
  // Without printed numbers every pin below would be a guess
  if (!numbered) return { ok: false, radio: null, oneWire: false, inverted: false, facts, problems, warnings }
  if (x.level === 'usb') problems.push('Radio ini memakai USB. Pakai kabel USB langsung, papan ini tidak diperlukan.')
  else if (x.level === 'rs232') problems.push('Port radio ini RS-232. Pakai kabel USB ke RS-232, jangan disambungkan ke papan ini.')
  else if (x.level === 'ttl_3v3') problems.push('Radio ini memakai logika 3,3 V. Papan V1 baru diuji untuk 5 V.')
  else if (x.level === 'unknown') problems.push('Tegangan data tidak disebutkan. Cari tulisan TTL, 5 V, atau RS-232 di manual.')
  // The pins themselves settle the wire count when the manual does not spell it out
  const wiring = x.wiring !== 'unknown' ? x.wiring : of('data_from_radio').length && of('data_to_radio').length && !of('data_bidirectional').length ? 'two_wire' : of('data_bidirectional').length && !of('data_from_radio').length && !of('data_to_radio').length ? 'one_wire' : 'unknown'
  if (wiring === 'unknown') problems.push('Belum jelas apakah data memakai satu atau dua kabel.')
  if (x.logic === 'unknown') problems.push('Logika data tidak disebutkan. Cari tulisan negative logic, inverted, atau kondisi idle.')
  if (new Set(x.pins.map((p) => p.pin)).size !== x.pins.length) problems.push('Ada nomor pin yang muncul dua kali.')

  const oneWire = wiring === 'one_wire', inverted = x.logic === 'inverted'
  const gnd = of('ground')[0], out = one('data_from_radio'), into = one('data_to_radio'), bus = one('data_bidirectional'), ptt = one('ptt_input'), cts = one('handshake_to_radio'), rts = one('handshake_from_radio')
  if (!gnd) problems.push('Pin ground belum ditemukan.')
  if (oneWire) { if (!bus) problems.push('Pin data dua arah belum ditemukan.'); if (out || into) problems.push('Info kabel data bertentangan: satu kabel, tetapi ada pin data terpisah.') }
  else if (wiring === 'two_wire') { if (!out) problems.push('Pin data keluar dari radio belum ditemukan.'); if (!into) problems.push('Pin data masuk ke radio belum ditemukan.'); if (bus) problems.push('Info kabel data bertentangan: dua kabel, tetapi ada pin dua arah.') }
  if (oneWire && inverted) problems.push('Bus satu kabel dengan logika terbalik belum pernah diuji di papan ini.')

  const link = cts && rts
  if (!!cts !== !!rts) warnings.push('Hanya satu pin CTS atau RTS yang ditemukan. Cek apakah radio butuh keduanya disambung.')
  const used = [gnd, out, into, bus, ptt, ...(link ? [cts, rts] : [])].filter((p): p is Pin => !!p)
  for (const p of used) {
    if (!Number.isInteger(p.pin) || p.pin < 1 || p.pin > 8) problems.push(`Pin ${p.pin} di luar konektor papan, yang hanya punya pin 1 sampai 8.`)
    if (p.role !== 'ground' && volts(p.label + ' ' + p.quote).some((v) => v > 5.5)) problems.push(`Pin ${p.pin} menyebut tegangan di atas 5 V. Jangan disambungkan.`)
    if (p.role.startsWith('data_') && p.role !== 'data_bidirectional' && !p.direction_stated) problems.push(`Arah data pin ${p.pin} (${p.label}) tidak disebutkan jelas. TXD bisa berarti dari radio atau dari komputer.`)
    fact('pin' + p.pin, `Pin ${p.pin}`, `${roleName[p.role]} (${p.label})`, p.quote)
  }
  for (const p of of('power')) warnings.push(`Pin ${p.pin} (${p.label}) membawa tegangan. Jangan disambungkan.`)
  if (x.level !== 'unknown') fact('level', 'Tegangan data', { ttl_5v: 'TTL 5 V', ttl_3v3: '3,3 V', rs232: 'RS-232', usb: 'USB' }[x.level], x.level_quote)
  if (x.logic !== 'unknown') fact('logic', 'Logika data', inverted ? 'Terbalik' : 'Normal', x.logic_quote)
  if (x.baud === null) problems.push('Baud rate belum ditemukan.')
  else if (!Number.isInteger(x.baud) || x.baud < 1200 || x.baud > 57600) problems.push(`Baud ${x.baud} di luar rentang uji, yaitu 1200 sampai 57600.`)
  else fact('baud', 'Baud rate', String(x.baud), x.baud_quote)
  if (ptt) warnings.push('Ukur tegangan pin PTT sebelum disambungkan. Papan hanya untuk jalur positif bertegangan rendah.')

  if (problems.length) return { ok: false, radio: null, oneWire, inverted, facts, problems: [...new Set(problems)], warnings }
  const jumpers: Jumpers = [inverted ? 1 : 0, inverted ? 1 : 0, oneWire ? 1 : 0, oneWire ? 0 : 1]
  const radio: Radio = {
    id: 'custom', name: x.radio || 'Radio lain', models: 'Dari manual yang kamu masukkan', plug: x.plug, baud: x.baud!, format: x.format ?? 'format data lihat manual', ascii: false, jumpers,
    patch: [
      { from: 'GND1', pin: gnd!.pin, note: 'Ground' },
      ...(oneWire ? [{ from: 'DOUT' as const, pin: bus!.pin, note: 'Data dua arah' }] : [{ from: 'DOUT' as const, pin: out!.pin, note: out!.label }, { from: 'DIN' as const, pin: into!.pin, note: into!.label }]),
      ...(ptt ? [{ from: 'PTT' as const, pin: ptt.pin, note: ptt.label }] : []),
      ...(link ? [{ from: 'LINK1' as const, pin: cts!.pin, note: cts!.label }, { from: 'LINK2' as const, pin: rts!.pin, note: rts!.label }] : []),
    ],
    ptt: ptt ? `RTS dari program menyalakan PTT lewat pin ${ptt.pin}.` : 'Pin PTT tidak ada di soket ini. Pakai perintah CAT jika radio mendukung.',
    warn: 'Setting ini dibaca AI dari manual dan belum pernah dicoba di radio asli.', command: 'Data uji 5 byte', reply: 'Data uji 5 byte', sources: [],
  }
  return { ok: true, radio, oneWire, inverted, facts, problems, warnings }
}

/** Finds a built-in profile when the text is a short request that names a supported model. */
export function matchBuiltIn(text: string, list: Radio[]): Radio | null {
  if (text.length > 200) return null
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, ''), t = ' ' + text.toLowerCase().replace(/([a-z])[\s-]+(?=\d)/g, '$1').replace(/[^a-z0-9]+/g, ' ') + ' '
  return list.find((r) => (r.models.match(/[A-Z]{2}-\d+/g) ?? []).some((m) => t.includes(' ' + key(m) + ' '))) ?? null
}
