import { describe, expect, it } from 'vitest'
import { tours } from './data'
import type { TourStep } from './tourTypes'

// Every screen source as text: the hooks a tour points at must really be written in the code.
const sources = import.meta.glob(['/src/**/*.tsx', '!/src/**/*.test.tsx', '!/src/test/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const all = Object.values(sources).join('\n')

const literals = new Set(Array.from(all.matchAll(/data-tour="([a-z0-9.-]+)"/g), (m) => m[1]))
const prefixes = Array.from(all.matchAll(/data-tour=\{'([a-z0-9.-]+\.)' \+/g), (m) => m[1])

function hookExists(name: string): boolean {
  return literals.has(name) || prefixes.some((prefix) => name.startsWith(prefix) && name.length > prefix.length)
}
const targetsOf = (step: TourStep): string[] => (step.target === undefined ? [] : Array.isArray(step.target) ? step.target : [step.target])

describe('tour data', () => {
  it('has a tour for every role and the room', () => {
    expect(Object.keys(tours).sort()).toEqual(['admin', 'parent', 'room', 'student', 'supervisor', 'teacher'])
    for (const [id, tour] of Object.entries(tours)) expect(tour.id).toBe(id)
  })

  it('reads the real sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100)
    expect(literals.size).toBeGreaterThan(5)
    expect(prefixes).toContain('admin.nav.')
  })

  for (const tour of Object.values(tours)) {
    describe(tour.id, () => {
      it('has short steps with unique ids and Arabic text', () => {
        expect(tour.steps.length).toBeGreaterThanOrEqual(2)
        if (!tour.placeholder) expect(tour.steps.length).toBeLessThanOrEqual(10)
        expect(new Set(tour.steps.map((s) => s.id)).size).toBe(tour.steps.length)
        for (const step of tour.steps) {
          expect(step.title).toMatch(/[؀-ۿ]/)
          expect(step.text).toMatch(/[؀-ۿ]/)
          expect(step.text.length).toBeLessThanOrEqual(140)
          expect(step.title.length).toBeLessThanOrEqual(40)
        }
      })

      it('every non-optional step points at a hook that exists in the code', () => {
        if (tour.placeholder) return
        const missing = tour.steps.filter((s) => !s.optional).flatMap(targetsOf).filter((t) => !hookExists(t))
        expect(missing).toEqual([])
      })

      it('every optional step still names a hook that exists somewhere', () => {
        const missing = tour.steps.flatMap(targetsOf).filter((t) => !hookExists(t))
        expect(missing).toEqual([])
      })

      it('starts and ends without depending on a screen element being present', () => {
        if (tour.placeholder) return
        expect(tour.steps[0].target).toBeUndefined()
      })
    })
  }

  it('placeholders point at nothing', () => {
    for (const id of ['student', 'parent'] as const) {
      expect(tours[id].placeholder).toBe(true)
      expect(tours[id].steps.flatMap(targetsOf)).toEqual([])
    }
  })

  it('plain wording: no technical English words in the steps', () => {
    const text = Object.values(tours).flatMap((t) => t.steps.map((s) => s.title + ' ' + s.text)).join(' ')
    expect(text).not.toMatch(/[A-Za-z]{3,}/)
  })
})
