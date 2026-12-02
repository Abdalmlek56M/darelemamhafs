import { describe, expect, it } from 'vitest'

const css = (import.meta.glob('./prejoin.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)['./prejoin.css']

describe('join screen tap size', () => {
  it('the speaker test button is at least 44px high on phones', () => {
    expect(css).toMatch(/\.prejoin-devices \.secondary-button\s*\{[^}]*min-height:\s*44px/)
  })
})
