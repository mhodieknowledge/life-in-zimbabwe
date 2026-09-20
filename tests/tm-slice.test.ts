/**
 * The TM slice walk.
 *
 * The catalogue is about a thousand pages and a production run cannot
 * finish it, so each run takes a slice and the slices rotate. The rule
 * that matters: consecutive runs must not re-read the same pages, and
 * over enough runs every page must be read. Restarting from page one
 * each time is exactly the bug this replaces — the early pages were
 * read daily and the later ones never at all.
 */
import { describe, it, expect } from 'vitest'

/** The page list a run covers, mirroring the collector's arithmetic. */
function slicePages(pages: number, perRun: number, day: number): number[] {
  const slice = Math.min(perRun, pages)
  const startPage = pages > slice ? ((day * slice) % pages) + 1 : 1
  const out: number[] = []
  for (let i = 0; i < slice; i++) out.push(((startPage - 1 + i) % pages) + 1)
  return out
}

describe('the rotating slice', () => {
  it('reads exactly the slice size', () => {
    expect(slicePages(1000, 350, 0)).toHaveLength(350)
    expect(slicePages(1000, 350, 7)).toHaveLength(350)
  })

  it('stays inside the real page range', () => {
    for (let day = 0; day < 40; day++) {
      for (const p of slicePages(1000, 350, day)) {
        expect(p).toBeGreaterThanOrEqual(1)
        expect(p).toBeLessThanOrEqual(1000)
      }
    }
  })

  it('moves on: consecutive runs do not repeat themselves', () => {
    const a = new Set(slicePages(1000, 350, 3))
    const b = slicePages(1000, 350, 4)
    /* Some overlap is fine where the slice wraps; wholesale repetition
       is the failure. */
    const repeated = b.filter((p) => a.has(p)).length
    expect(repeated).toBeLessThan(b.length / 2)
  })

  it('covers every page within a few runs', () => {
    const seen = new Set<number>()
    for (let day = 0; day < 3; day++) for (const p of slicePages(1000, 350, day)) seen.add(p)
    expect(seen.size).toBe(1000)
  })

  it('reads everything in one go when the catalogue is small', () => {
    expect(slicePages(12, 350, 99)).toEqual([...Array(12)].map((_, i) => i + 1))
  })

  it('never returns a duplicate inside one run', () => {
    const one = slicePages(1000, 350, 11)
    expect(new Set(one).size).toBe(one.length)
  })
})
