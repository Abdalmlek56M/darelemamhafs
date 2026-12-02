import { describe, expect, it } from 'vitest'

const touch = import.meta.glob('/src/styles/touch.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('phone touch rows', () => {
  it('a checkbox or radio row is at least one touch target tall on phones', () => {
    const css = touch['/src/styles/touch.css']
    expect(css).toMatch(/label:has\(> input:is\(\[type='checkbox'\], \[type='radio'\]\)\)\s*\{[^}]*min-height: var\(--touch\)/)
  })
})
