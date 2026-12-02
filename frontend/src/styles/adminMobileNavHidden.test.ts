import { describe, expect, it } from 'vitest'

const sheet = (import.meta.glob('/src/styles/foundation.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)['/src/styles/foundation.css']

describe('admin bottom bar on desktop', () => {
  it('is hidden by default and only the phone/tablet media query shows it', () => {
    const base = sheet.indexOf('.app-shell .admin-mobile-nav { display: none; }')
    const media = sheet.indexOf('@media (max-width: 1023px)')
    const shown = sheet.indexOf('.app-shell .admin-mobile-nav { position: fixed')
    expect(base).toBeGreaterThan(-1)
    expect(media).toBeGreaterThan(base)
    expect(shown).toBeGreaterThan(media)
  })
})
