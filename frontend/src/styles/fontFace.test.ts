import { describe, expect, it } from 'vitest'

const sheets = import.meta.glob('/src/**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const all = Object.values(sheets).join('\n')
const faceFamilies = [...all.matchAll(/@font-face\s*{[^}]*font-family:\s*['"]([^'"]+)['"]/g)].map((m) => m[1])

describe('font-ui families are really loaded', () => {
  const tokens = sheets['/src/styles/tokens.css']
  const stack = /--font-ui:\s*([^;]+);/.exec(tokens)?.[1] ?? ''
  const quoted = [...stack.matchAll(/'([^']+)'/g)].map((m) => m[1])
  const systemFonts = ['Segoe UI', 'Noto Sans Arabic']

  it('the first family in --font-ui has an @font-face (otherwise devices fall back to a system font)', () => {
    expect(quoted[0]).toBeTruthy()
    expect(faceFamilies).toContain(quoted[0])
  })

  it('every other quoted family is a known system font, not a forgotten web font', () => {
    const unknown = quoted.filter((name) => !faceFamilies.includes(name) && !systemFonts.includes(name))
    expect(unknown).toEqual([])
  })

  it('keeps a system fallback stack after the web font', () => {
    expect(stack).toMatch(/system-ui/)
    expect(stack).toMatch(/Tahoma/)
  })

  it('each @font-face swaps, has a unicode-range, and points at a local /fonts file', () => {
    const faces = [...all.matchAll(/@font-face\s*{[^}]*}/g)].map((m) => m[0])
    expect(faces.length).toBeGreaterThanOrEqual(2)
    for (const face of faces) {
      expect(face).toMatch(/font-display:\s*swap/)
      expect(face).toMatch(/unicode-range:/)
      expect(face).toMatch(/url\('\/fonts\/[\w-]+\.woff2'\)/)
    }
  })
})
