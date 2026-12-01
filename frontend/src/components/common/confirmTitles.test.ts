import { describe, expect, it } from 'vitest'

// Source guard (UI-30): a confirmation is titled with its own action. The attendance title is only for attendance.
const sources = import.meta.glob(['/src/application/*.ts', '/src/pages/*.tsx', '/src/components/**/*.tsx', '/src/*.tsx', '/src/meet/*.tsx'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('confirmation titles', () => {
  it('no confirmation uses the generic "تأكيد العملية" title', () => {
    const offenders = Object.entries(sources).filter(([, text]) => /confirmAction\(\{\s*title:\s*'تأكيد العملية'/.test(text)).map(([file]) => file)
    expect(offenders).toEqual([])
  })

  it('the attendance title is used only on attendance lines', () => {
    const offenders: string[] = []
    for (const [file, text] of Object.entries(sources)) {
      for (const line of text.split('\n')) {
        if (/title:\s*'تأكيد تسجيل الحضور'/.test(line) && !file.includes('Attendance') && !line.includes('markAttendance')) offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })
})
