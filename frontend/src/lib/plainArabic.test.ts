import { describe, expect, it } from 'vitest'
import { MIN_PASSWORD_LENGTH, MIN_SETUP_PASSWORD_LENGTH, passwordHint, passwordTooShort } from './passwordRules'

// Every screen source, read as text by Vite (no Node file APIs needed).
const sources = import.meta.glob(['/src/**/*.tsx', '!/src/**/*.test.tsx', '!/src/test/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** Technical English words that must not appear inside Arabic screen text (11.4, UI-32). */
const banned = /(\(Void\)|PostgreSQL|Backup (?!&)|Dar System Center|Windows Task|الـ ?API|<strong>finance|<code>[a-z]+\.[a-z]+<|>Recovery<|Backup & restore)/
const comment = /^\s*(\/\/|\*|\/\*)/

describe('plain Arabic wording (11.4)', () => {
  it('reads the real sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100)
  })
  it('no technical English terms in screen text', () => {
    const hits: string[] = []
    for (const [file, text] of Object.entries(sources)) {
      text.split('\n').forEach((line, i) => {
        if (!comment.test(line) && /[\u0600-\u06FF]/.test(line) && banned.test(line)) hits.push(`${file}:${i + 1}`)
      })
    }
    expect(hits).toEqual([])
  })
  it('one password rule', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(6)
    expect(MIN_SETUP_PASSWORD_LENGTH).toBe(12)
    expect(passwordHint()).toBe('6 أحرف على الأقل')
    expect(passwordTooShort(12)).toContain('12')
  })
})
