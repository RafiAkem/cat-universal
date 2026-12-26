// The AI connection: a slow answer is waited for, a silent one is not.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

let calls = 0, mode = 'slow'
const say = (t: string) => 'data: ' + JSON.stringify({ choices: [{ delta: { content: t } }] }) + '\n\n'
const ai = http.createServer((q, s) => { q.resume(); calls++; if (mode === 'dead') return; if (mode === 'thinking') { setTimeout(() => { s.writeHead(200, { 'content-type': 'text/event-stream' }); s.end(say('late')) }, 900); return } s.writeHead(200, { 'content-type': 'text/event-stream' }); s.write(say('a')); if (mode === 'silent') return; let n = 0; const t = setInterval(() => { if (++n < 8) s.write(': thinking\n\n'); else { clearInterval(t); s.end(say('b')) } }, 100) }).listen(0, '127.0.0.1')
await new Promise((r) => ai.once('listening', r))
Object.assign(process.env, { AI_SILENCE_MS: '400', AI_FIRST_MS: '1500', AI_API_KEY: 'k', AI_BASE_URL: `http://127.0.0.1:${(ai.address() as any).port}` }); delete process.env.CIRCUIT_AI_API_KEY
const { ask } = await import('../lib/designer.ts')
test('a long answer that keeps coming is not cut off', async () => { assert.equal(await ask([]), 'ab'); assert.equal(calls, 1) })
test('a model that thinks in silence before its first word is waited for', async () => { mode = 'thinking'; calls = 0; assert.equal(await ask([]), 'late'); assert.equal(calls, 1) })
test('a server that never answers is given up', async () => { mode = 'dead'; calls = 0; await assert.rejects(ask([]), /tidak menjawab/); assert.equal(calls, 2) })
test('silence is noticed and tried once more', async () => { mode = 'silent'; calls = 0; await assert.rejects(ask([]), /tidak menjawab/); assert.equal(calls, 2) })
test('there is still an overall limit', async () => { mode = 'slow'; calls = 0; await assert.rejects(ask([], undefined, 100, 300), /tidak menjawab/) })
test.after(() => { ai.closeAllConnections(); ai.close() })
