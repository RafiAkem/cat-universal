// Saved circuits: what is deleted, what is kept, and what happens when the disk refuses.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cat-store-')); process.env.CIRCUIT_DATA_DIR = dir
const { findJob, jobs, listJobs, saveJob } = await import('../lib/jobs.ts'), { clean } = await import('../lib/cleanup.ts')
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`, old = (d: string) => { fs.mkdirSync(path.join(dir, d), { recursive: true }); const t = Date.now() / 1000 - 40 * 86400; fs.utimesSync(path.join(dir, d), t, t) }, failed = { state: 'failed' as const, text: 'x', error: 'y', refused: false }

test('cleanup deletes old circuits and nothing else', () => {
  old(id(1)); old('family-photos'); old('lost+found'); fs.mkdirSync(path.join(dir, id(2))); clean()
  assert.deepEqual(fs.readdirSync(dir).sort(), [id(2), 'family-photos', 'lost+found'].sort())
})
test('a saved job comes back after a restart, and a bad id never reaches the disk', () => {
  assert.equal(saveJob(id(3), failed), true); jobs.clear(); assert.deepEqual(findJob(id(3)), failed); assert.equal(findJob('../' + id(3)), undefined)
})
test('the shared list shows finished and running circuits, and follows changes', () => {
  const done = (title: string) => ({ state: 'done' as const, text: 'x', result: { circuit: { title } } as any })
  saveJob(id(5), done('Lampu')); saveJob(id(6), { state: 'busy', text: 'sedang', track: {} as any }); fs.mkdirSync(path.join(dir, id(7))); fs.writeFileSync(path.join(dir, id(7), 'job.json'), '{broken')
  assert.deepEqual(listJobs().map((x) => [x.title, x.busy]).sort(), [['Lampu', false], ['sedang', true]])
  jobs.clear(); assert.deepEqual(listJobs().map((x) => x.title), ['Lampu'], 'after a restart the interrupted one is gone')
  saveJob(id(5), done('Lampu baru')); fs.utimesSync(path.join(dir, id(5), 'job.json'), 1, 1); assert.equal(listJobs()[0].title, 'Lampu baru'); fs.rmSync(path.join(dir, id(5)), { recursive: true }); assert.deepEqual(listJobs(), [])
})
test('a disk that refuses is reported', () => { fs.writeFileSync(path.join(dir, id(4)), 'a file where the folder should be'); assert.equal(saveJob(id(4), failed), false); fs.rmSync(dir, { recursive: true }) })
