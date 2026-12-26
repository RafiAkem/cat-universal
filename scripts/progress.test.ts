import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { partsSoFar, Tracker, usual } from '../lib/progress.ts'

const reply = JSON.stringify({ title: 'Lampu', ...JSON.parse(fs.readFileSync('eval/circuits.json', 'utf8')).kenwood })
test('parts appear one by one while the reply is written', () => {
  let last = 0
  for (let n = 0; n <= reply.length; n += 7) { const k = partsSoFar(reply.slice(0, n)).length; assert.ok(k >= last); last = k }
  const parts = partsSoFar(reply); assert.equal(parts.length, JSON.parse(reply).parts.length); assert.ok(parts.every((p) => p.name && p.purpose))
  assert.deepEqual(partsSoFar('{"ref": 5} {"ref":"R1","type":"laser"} {bad "ref":'), [])
})
test('the estimate counts down, and repairs send it back to the AI stage', () => {
  const t = new Tracker(), now = Date.now(), a = t.view(now), b = t.view(now + 5000)
  assert.equal(a.stage, 'think'); assert.ok(a.remaining - b.remaining === 5); assert.equal(t.view(now + 120_000).slow, true)
  t.reply(reply.slice(0, 900)); assert.equal(t.view().stage, 'write'); t.enter('simulate'); t.enter('layout'); assert.ok(t.view().remaining < a.remaining)
  t.enter('think', 2); assert.equal(t.view().stage, 'think'); assert.equal(t.view().attempt, 2)
})
test('usual times come from the median once there is history', () => {
  const h = (n: number) => ({ think: n, write: n, simulate: n, layout: n, draw: n })
  assert.equal(usual([h(5), h(6), h(90)]).think, 6); assert.notEqual(usual([h(1)]).think, 1)
})
