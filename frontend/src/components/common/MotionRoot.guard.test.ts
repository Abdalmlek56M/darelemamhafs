import { describe, expect, it } from 'vitest'

// `m as motion` components stay invisible (opacity 0 forever) when no MotionRoot sits above them,
// which hid the whole sign-in screen once. Every route entry whose static imports reach such a
// component must render MotionRoot itself.
const sources = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const ENTRIES = [
  '/src/App.tsx',
  '/src/teacher/TeacherApp.tsx',
  '/src/pages/UnifiedLoginPage.tsx',
  '/src/pages/MemberPortalComingSoonPage.tsx',
  '/src/room/MeetingRoomPage.tsx',
  '/src/home/HomePage.tsx',
]

function joinPath(from: string, spec: string): string {
  const parts = from.split('/').slice(0, -1)
  for (const part of spec.split('/')) {
    if (part === '..') parts.pop()
    else if (part !== '.') parts.push(part)
  }
  return parts.join('/')
}

function resolveImport(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null
  const base = joinPath(from, spec)
  return [`${base}.tsx`, `${base}.ts`, `${base}/index.tsx`].find((candidate) => candidate in sources) ?? null
}

function staticImports(file: string): string[] {
  const found: string[] = []
  for (const match of sources[file].matchAll(/^import\s[^'"]*?from\s+['"]([^'"]+)['"]/gm)) {
    const target = resolveImport(file, match[1])
    if (target) found.push(target)
  }
  return found
}

function reachesMotion(entry: string): boolean {
  const seen = new Set<string>()
  const walk = (file: string): boolean => {
    if (seen.has(file)) return false
    seen.add(file)
    if (/\bm as motion\b/.test(sources[file]) && !file.endsWith('MotionRoot.tsx')) return true
    return staticImports(file).some(walk)
  }
  return walk(entry)
}

describe('MotionRoot guard', () => {
  for (const entry of ENTRIES) {
    it(`${entry} renders MotionRoot when it reaches animated components`, () => {
      expect(entry in sources).toBe(true)
      if (!reachesMotion(entry)) return
      expect(sources[entry]).toContain('MotionRoot')
    })
  }

  it('the sign-in entry reaches animated components and is covered', () => {
    expect(reachesMotion('/src/pages/UnifiedLoginPage.tsx')).toBe(true)
  })
})
