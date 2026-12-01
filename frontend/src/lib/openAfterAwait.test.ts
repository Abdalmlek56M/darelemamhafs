// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { openAfterAwait } from './openAfterAwait'

afterEach(() => vi.restoreAllMocks())

const fakePopup = () => ({ opener: 'x' as unknown, location: { href: '' }, close: vi.fn() })

describe('openAfterAwait (iOS popup rule, UI-28)', () => {
  it('opens the tab before the request finishes, then sends it to the address', async () => {
    const popup = fakePopup()
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    let release: (url: string) => void = () => undefined
    const pending = openAfterAwait(() => new Promise<string>((resolve) => { release = resolve }))
    expect(open).toHaveBeenCalledTimes(1)
    expect(popup.location.href).toBe('')
    release('https://example.test/x')
    expect(await pending).toEqual({ url: 'https://example.test/x', opened: true })
    expect(popup.location.href).toBe('https://example.test/x')
    expect(popup.opener).toBeNull()
  })
  it('a blocked tab returns the address so the page can show a link', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    expect(await openAfterAwait(async () => 'https://example.test/y')).toEqual({ url: 'https://example.test/y', opened: false })
  })
  it('a failed request closes the empty tab and rethrows', async () => {
    const popup = fakePopup()
    vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
    await expect(openAfterAwait(async () => { throw new Error('تعذر') })).rejects.toThrow('تعذر')
    expect(popup.close).toHaveBeenCalled()
  })
})
