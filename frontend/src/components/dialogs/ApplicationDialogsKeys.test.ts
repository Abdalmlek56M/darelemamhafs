import { describe, expect, it } from 'vitest'
import source from './ApplicationDialogs.tsx?raw'

// AnimatePresence tells its children apart by key. Without one, a dialog added in front of another (the end-enrollment
// dialog opens from the circle details) makes the later one remount, which puts it above the dialog that opened it.
describe('ApplicationDialogs', () => {
  const rows = source.split('\n').filter((line) => /&& <\w+Dialog\b/.test(line))

  it('lists the dialogs', () => {
    expect(rows.length).toBeGreaterThanOrEqual(13)
  })

  it('gives every conditional dialog its own key', () => {
    const keys = rows.map((line) => /<\w+Dialog key="([\w-]+)"/.exec(line)?.[1])
    expect(keys.every(Boolean)).toBe(true)
    expect(new Set(keys).size).toBe(keys.length)
  })
})
