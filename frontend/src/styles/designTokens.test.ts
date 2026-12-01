import { describe, expect, it } from 'vitest'

// Every stylesheet of the app, read as text by Vite (no Node file APIs needed).
const sheets = import.meta.glob('/src/**/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const files = Object.keys(sheets)
const read = (file: string) => sheets[file]
const srOnlyRule = /(^|[\s,}])\.sr-only\s*[{]/m

describe('shared design tokens (9.3)', () => {
  it('reads the real stylesheets (not empty text)', () => {
    expect(files.length).toBeGreaterThan(20)
    expect(files.every((file) => read(file).length > 0)).toBe(true)
  })

  it('no stylesheet uses text smaller than 12px', () => {
    const offenders: string[] = []
    for (const file of files) {
      const text = read(file)
      for (const match of text.matchAll(/font-size\s*:\s*([0-9.]+)px/g)) {
        if (Number(match[1]) < 12) offenders.push(file.replace('/src', '') + ' ' + match[0])
      }
    }
    expect(offenders).toEqual([])
  })

  it('the font is local: no stylesheet imports a remote font', () => {
    for (const file of files) expect(read(file)).not.toMatch(/fonts\.googleapis|fonts\.gstatic/)
  })

  it('.sr-only is defined once, globally, in tokens.css', () => {
    const defining = files.filter((file) => srOnlyRule.test(read(file)))
    expect(defining.map((file) => file.replace('/src', ''))).toEqual(['/styles/tokens.css'])
  })

  it('tokens define the 44px touch target and the safe-area variables', () => {
    const tokens = read('/src/styles/tokens.css')
    expect(tokens).toMatch(/--touch:\s*44px/)
    expect(tokens).toMatch(/--safe-bottom/)
  })
})
