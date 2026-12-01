// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SubTabs from './SubTabs'

afterEach(cleanup)
const tabs = [{ id: 'a', label: 'الحضور' }, { id: 'b', label: 'المواعيد' }]

describe('SubTabs (11.3)', () => {
  it('marks the open tab and reports a change', () => {
    const onChange = vi.fn()
    render(<SubTabs tabs={tabs} value="a" onChange={onChange} label="أقسام" />)
    expect(screen.getByRole('tab', { name: 'الحضور' }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByRole('tab', { name: 'المواعيد' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })
  it('renders nothing for a single tab', () => {
    const { container } = render(<SubTabs tabs={[tabs[0]]} value="a" onChange={vi.fn()} label="أقسام" />)
    expect(container.firstChild).toBeNull()
  })
})
