// Runs the real AI on known manual excerpts. Usage: npm run eval (needs .env.local)
import { readFileSync } from 'fs'
import { extract } from '../lib/ai.ts'
import { evaluate } from '../lib/profile.ts'
const cases = JSON.parse(readFileSync('eval/cases.json', 'utf8')); let bad = 0
for (const c of cases) {
  let got: unknown = null, note = ''
  try { const r = evaluate(await extract(c.text, []), c.text); if (r.radio) got = { jumpers: r.radio.jumpers, patch: Object.fromEntries(r.radio.patch.map((p) => [p.from, p.pin])), baud: r.radio.baud }; note = r.problems.join(' | ') } catch (e) { got = 'error'; note = (e as Error).message }
  const norm = (x: any) => (x && x.patch ? JSON.stringify([x.jumpers, Object.entries(x.patch).sort(), x.baud]) : JSON.stringify(x)), ok = norm(got) === norm(c.expect)
  if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', c.name, ok ? '' : JSON.stringify(got), note)
}
console.log(`${cases.length - bad}/${cases.length} passed`); process.exitCode = bad ? 1 : 0
