// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { useState } from 'react'
import { buildTabUrl, readUrlTab, useBackGuard, useUrlTabSync } from './urlTab'

type Tab = 'home' | 'notes' | 'live'
const restorable: Tab[] = ['home', 'notes']

let setTabOutside: (tab: Tab) => void = () => {}
function Harness({ enabled = true }: { enabled?: boolean }) {
  const [tab, setTab] = useState<Tab>('home')
  setTabOutside = setTab
  useUrlTabSync<Tab>({ value: tab, restorable, fallback: 'home', onChange: setTab, enabled })
  return <p data-testid="tab">{tab}</p>
}
const shown = () => document.querySelector('[data-testid=tab]')!.textContent

beforeEach(() => { window.history.replaceState(null, '', '/supervisor') })
afterEach(() => cleanup())

describe('url tab helpers', () => {
  it('reads only allowed values', () => {
    expect(readUrlTab('?tab=notes', 'tab', restorable)).toBe('notes')
    expect(readUrlTab('?tab=evil', 'tab', restorable)).toBeNull()
    expect(readUrlTab('', 'tab', restorable)).toBeNull()
  })
  it('keeps other query parts and removes the tab for the default', () => {
    expect(buildTabUrl('http://x/a?demo=1#h', 'tab', 'notes')).toBe('/a?demo=1&tab=notes#h')
    expect(buildTabUrl('http://x/a?tab=notes&demo=1', 'tab', null)).toBe('/a?demo=1')
  })
})

describe('useUrlTabSync', () => {
  it('a refresh on ?tab=notes restores the tab', () => {
    window.history.replaceState(null, '', '/supervisor?tab=notes')
    render(<Harness />)
    expect(shown()).toBe('notes')
  })

  it('changing the tab adds a history entry, Back returns to the previous tab', () => {
    render(<Harness />)
    act(() => setTabOutside('notes'))
    expect(window.location.search).toBe('?tab=notes')
    act(() => { window.history.replaceState(null, '', '/supervisor'); window.dispatchEvent(new PopStateEvent('popstate')) })
    expect(shown()).toBe('home')
  })

  it('a transient screen is pushed but not restorable after a reload', () => {
    render(<Harness />)
    act(() => setTabOutside('live'))
    expect(window.location.search).toBe('?tab=live')
    cleanup()
    render(<Harness />)
    expect(shown()).toBe('home')
  })

  it('does nothing while disabled (not signed in yet)', () => {
    window.history.replaceState(null, '', '/supervisor?tab=notes')
    render(<Harness enabled={false} />)
    expect(shown()).toBe('home')
    expect(window.location.search).toBe('?tab=notes')
  })
})

describe('useBackGuard', () => {
  function Guard({ active, onBack }: { active: boolean; onBack: () => void }) { useBackGuard(active, onBack); return null }
  it('Back is caught and the guard entry is put back', () => {
    const onBack = vi.fn()
    const push = vi.spyOn(window.history, 'pushState')
    render(<Guard active onBack={onBack} />)
    expect(push).toHaveBeenCalledTimes(1)
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')) })
    expect(onBack).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledTimes(2)
    push.mockRestore()
  })
  it('inactive guard leaves history alone', () => {
    const push = vi.spyOn(window.history, 'pushState')
    render(<Guard active={false} onBack={() => {}} />)
    expect(push).not.toHaveBeenCalled()
    push.mockRestore()
  })
})
