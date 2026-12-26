// Real progress of a design: which stage runs, which parts the AI has chosen, and a time estimate from past runs.
import { readFileSync, writeFileSync } from 'fs'
import os from 'os'
import path from 'path'
import { describe, standardize, type Circuit, type Part } from './circuit.ts'

export const stages = ['think', 'write', 'simulate', 'layout', 'draw'] as const
export type Stage = (typeof stages)[number]
export type Seen = { ref: string; name: string; purpose: string }
export type Progress = { stage: Stage; attempt: number; retry: boolean; title: string; parts: Seen[]; elapsed: number; remaining: number; slow: boolean }

const file = path.join(os.tmpdir(), 'cat-timings.json'), KEEP = 30
// Seconds measured before any history exists
const start: Record<Stage, number> = { think: 21, write: 7, simulate: 2, layout: 14, draw: 4 }
type Times = Record<Stage, number>
const load = (): Times[] => { try { const x = JSON.parse(readFileSync(file, 'utf8')); return Array.isArray(x) ? x : [] } catch { return [] } }
const median = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]
export function usual(history = load()): Times {
  if (history.length < 3) return start
  return Object.fromEntries(stages.map((s) => [s, median(history.map((h) => Number(h[s]) || 0))])) as Times
}

/** Complete part objects found in a JSON reply that is still being written. */
export function partsSoFar(reply: string): Seen[] {
  const out: Seen[] = []
  for (const m of reply.matchAll(/\{[^{}]*"ref"\s*:[^{}]*\}/g)) {
    try { const p = standardize({ parts: [JSON.parse(m[0])] } as unknown as Circuit).parts[0] as Part, d = describe(p); if (d) out.push({ ref: String(p.ref).slice(0, 6), name: d.name.slice(0, 60), purpose: String(p.purpose ?? '').slice(0, 120) }) } catch { /* not a usable part */ }
  }
  return out.slice(0, 30)
}

export class Tracker {
  private began = Date.now(); private since = Date.now(); private expected = usual(); private times: Partial<Times> = {}
  private stage: Stage = 'think'; private attempt = 1; private retry = false; private title = ''; private parts: Seen[] = []
  enter(stage: Stage, attempt = this.attempt) {
    if (stage === this.stage && attempt === this.attempt) return
    const now = Date.now()
    this.times[this.stage] = (now - this.since) / 1000
    this.stage = stage; this.attempt = attempt; this.since = now; this.retry = false
  }
  reply(text: string) {
    if (/"parts"\s*:/.test(text)) this.enter('write')
    this.title ||= /"title"\s*:\s*"([^"\\]{1,60})"/.exec(text)?.[1] ?? ''
    const parts = partsSoFar(text); if (parts.length) this.parts = parts
  }
  /** The board is being placed again because the first layout was not clean. */
  again() { this.since = Date.now(); this.retry = true }
  view(now = Date.now()): Progress {
    const spent = (now - this.since) / 1000, own = this.expected[this.stage], later = stages.slice(stages.indexOf(this.stage) + 1).reduce((a, s) => a + this.expected[s], 0)
    return { stage: this.stage, attempt: this.attempt, retry: this.retry, title: this.title, parts: this.parts, elapsed: Math.round((now - this.began) / 1000), remaining: Math.round(Math.max(own - spent, 2) + later), slow: spent > own * 1.5 + 5 }
  }
  finish() {
    this.times[this.stage] = (Date.now() - this.since) / 1000
    if (this.attempt > 1 || stages.some((s) => this.times[s] === undefined)) return
    try { writeFileSync(file, JSON.stringify([...load(), this.times].slice(-KEEP))) } catch { /* estimates only */ }
  }
}
