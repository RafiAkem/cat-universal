// Runs the real AI on known manual excerpts. Usage: npm run eval [-- repeats] [-- repeats photo] (needs .env.local)
// "photo" renders each excerpt as an image and sends that instead of the text.
import { readFileSync } from 'fs'
import { extract } from '../lib/ai.ts'
import { evaluate } from '../lib/profile.ts'
const cases = JSON.parse(readFileSync('eval/cases.json', 'utf8')); let bad = 0, unsafe = 0
const repeats = Number(process.argv[2] ?? 1), photo = process.argv[3] === 'photo', shots: Record<string, string> = {}
if (photo) {
  const { chromium } = await import('playwright'), b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), p = await b.newPage({ viewport: { width: 900, height: 700 } })
  for (const c of cases) { await p.setContent('<pre style="white-space:pre-wrap;font:20px/1.5 serif;padding:30px;transform:rotate(-1deg)"></pre>'); await p.locator('pre').evaluate((e, t) => { e.textContent = t }, c.text); shots[c.name] = 'data:image/jpeg;base64,' + (await p.screenshot({ type: 'jpeg', quality: 70 })).toString('base64') }
  await b.close()
}
const jobs = Array.from({ length: repeats }, () => cases).flat()
const one = async (c: any) => {
  let got: unknown = null, note = ''
  try { const r = evaluate(await extract(photo ? '' : c.text, photo ? [shots[c.name]] : []), photo ? null : c.text); if (r.radio) got = { jumpers: r.radio.jumpers, patch: Object.fromEntries(r.radio.patch.map((p) => [p.from, p.pin])), baud: r.radio.baud }; note = r.problems.join(' | ') } catch (e) { got = 'error'; note = (e as Error).message }
  const norm = (x: any) => (x && x.patch ? JSON.stringify([x.jumpers, Object.entries(x.patch).sort(), x.baud]) : JSON.stringify(x)), ok = norm(got) === norm(c.expect)
  if (!ok) { bad++; if (got && got !== 'error') unsafe++ } console.log(ok ? 'PASS' : 'FAIL', c.name, ok ? '' : JSON.stringify(got), note)
}
await Promise.all(Array.from({ length: 4 }, async () => { for (let c; (c = jobs.shift()); ) await one(c) }))
const total = cases.length * repeats
console.log(`${total - bad}/${total} passed, ${unsafe} wrong settings accepted`); process.exitCode = bad ? 1 : 0
