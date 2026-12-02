import { describe, expect, it } from 'vitest'

const sources = import.meta.glob('/src/teacher/{TeacherHome,TeacherCalendar}.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('teacher screens copy', () => {
  it('do not show the English zone name to the user', () => {
    expect(Object.keys(sources).length).toBe(2)
    for (const [file, text] of Object.entries(sources)) expect(text, file).not.toContain('(Africa/Cairo)')
  })
})
