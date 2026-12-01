import { describe, expect, it } from 'vitest'

const sheets = import.meta.glob('/src/styles/*.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const sources = import.meta.glob('/src/{main,App}.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
const importsOf = (file: string) => [...sheets[file].matchAll(/@import\s+'\.\/([^']+)'/g)].map((match) => match[1])

describe('stylesheet split (UI-39)', () => {
  it('the shared base does not pull in the admin-only sheets', () => {
    const base = importsOf('/src/styles/index.css')
    for (const adminOnly of ['finance.css', 'system-admin.css', 'admin-insights.css', 'management-reports.css', 'responsive-admin.css']) {
      expect(base).not.toContain(adminOnly)
    }
    expect(base).toEqual(expect.arrayContaining(['tokens.css', 'foundation.css', 'touch.css']))
  })
  it('admin.css carries them and only App.tsx loads it', () => {
    expect(importsOf('/src/styles/admin.css')).toEqual(expect.arrayContaining(['finance.css', 'system-admin.css', 'responsive-admin.css']))
    expect(sources['/src/App.tsx']).toContain("import './styles/admin.css'")
    expect(sources['/src/main.tsx']).not.toContain('admin.css')
  })
  it('every stylesheet in styles/ is imported by index.css or admin.css (none is orphaned)', () => {
    const imported = new Set([...importsOf('/src/styles/index.css'), ...importsOf('/src/styles/admin.css')])
    const orphans = Object.keys(sheets).map((file) => file.split('/').pop()!).filter((name) => !['index.css', 'admin.css'].includes(name) && !imported.has(name))
    expect(orphans).toEqual([])
  })
})
