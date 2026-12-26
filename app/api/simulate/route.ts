import { spawn } from 'child_process'
import { allow, fail, readJson } from '../../../lib/limit'

const cache = new Map<string, string>()
let active = 0
// Joined at runtime so the bundler leaves the 17 MB ngspice engine alone
const script = ['scripts', 'sim-one.mjs'].join('/')
const simulate = (input: string) => new Promise<string>((resolve, reject) => {
  const p = spawn('node', [script], { cwd: process.cwd(), timeout: 30_000, env: { PATH: process.env.PATH, NODE_ENV: 'production' } as NodeJS.ProcessEnv }); let out = ''
  p.stdout.on('data', (d) => { out += d }); p.on('error', reject); p.stdin.on('error', () => {})
  p.on('close', (code) => { const last = out.trim().split('\n').pop() ?? ''; if (code === 0 && last[0] === '{') resolve(last); else reject(new Error('simulation exit ' + code)) })
  p.stdin.end(input)
})
export async function POST(req: Request) {
  const b = await readJson(req, 2000), j = b?.jumpers
  if (!b || !Number.isInteger(b.baud) || b.baud < 1200 || b.baud > 57600 || typeof b.inverted !== 'boolean' || typeof b.oneWire !== 'boolean' || !Array.isArray(j) || j.length !== 4 || !j.every((x) => x === 0 || x === 1)) return fail('Setting simulasi tidak valid.', 400)
  const key = JSON.stringify({ baud: b.baud, inverted: b.inverted, oneWire: b.oneWire, jumpers: j })
  let out = cache.get(key)
  if (!out) {
    if (!allow(req, 'sim', 60, 600_000) || active >= 2) return fail('Simulasi sedang penuh. Coba lagi sebentar.', 429)
    active++
    try { out = await simulate(key) } catch (e) { console.error(e); return fail('Simulasi gagal dijalankan.', 500) } finally { active-- }
    if (cache.size > 200) cache.clear(); cache.set(key, out)
  }
  return new Response(out, { headers: { 'content-type': 'application/json' } })
}
