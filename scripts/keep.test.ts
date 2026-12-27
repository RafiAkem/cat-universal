// CIRCUIT_KEEP_DAYS=0 keeps finished circuits for good. Its own file, because the setting is read once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cat-keep-')); process.env.CIRCUIT_DATA_DIR = dir; process.env.CIRCUIT_KEEP_DAYS = '0'
const { clean } = await import('../lib/cleanup.ts')
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
const put = (n: number, job: string | null, days: number) => { const d = path.join(dir, id(n)), t = Date.now() / 1000 - days * 86400; fs.mkdirSync(d); if (job) fs.writeFileSync(path.join(d, 'job.json'), job); fs.utimesSync(d, t, t) }

test('old finished circuits stay, old failed ones go, unreadable ones stay', () => {
  put(1, '{"state":"done"}', 400); put(2, '{"state":"failed"}', 40); put(3, '{"state":"failed"}', 5); put(4, '{broken', 40); put(5, null, 40)
  clean(); assert.deepEqual(fs.readdirSync(dir).sort(), [id(1), id(3), id(4)]); fs.rmSync(dir, { recursive: true })
})
