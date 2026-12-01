// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import Modal from './Modal'
import ConfirmSheetHost from './ConfirmSheet'
import { confirmAction } from './confirmService'
import { openModalCount } from './modalStack'

afterEach(() => { cleanup(); document.body.className = '' })

describe('shared dialog stack', () => {
  it('renders into body, outside the page shell, with dialog semantics', () => {
    const { container } = render(<div className="topbar"><Modal title="التذكيرات" close={() => {}}><p>محتوى</p></Modal></div>)
    const dialog = screen.getByRole('dialog', { name: 'التذكيرات' })
    expect(container.contains(dialog)).toBe(false)
    expect(document.body.contains(dialog)).toBe(true)
  })

  it('Escape closes only the top dialog and the scroll lock stays until the last one closes', () => {
    const closeBottom = vi.fn()
    const closeTop = vi.fn()
    const view = render(<><Modal title="الأول" close={closeBottom}>a</Modal><Modal title="الثاني" close={closeTop}>b</Modal></>)
    expect(openModalCount()).toBe(2)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(closeTop).toHaveBeenCalledTimes(1)
    expect(closeBottom).not.toHaveBeenCalled()
    view.rerender(<Modal title="الأول" close={closeBottom}>a</Modal>)
    expect(document.body.classList.contains('modal-open')).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(closeBottom).toHaveBeenCalledTimes(1)
    view.unmount()
    expect(document.body.classList.contains('modal-open')).toBe(false)
  })

  it('a confirmation sits above the dialog that asked and Escape cancels only the confirmation', async () => {
    const closeDialog = vi.fn()
    render(<><Modal title="حضور الطلاب" close={closeDialog}>x</Modal><ConfirmSheetHost /></>)
    let answer: Promise<boolean> = Promise.resolve(true)
    act(() => { answer = confirmAction({ title: 'إنهاء الالتحاق', message: 'متأكد؟', confirmLabel: 'إنهاء' }) })
    const dialogs = screen.getAllByRole('dialog')
    expect(dialogs).toHaveLength(2)
    const z = (el: HTMLElement) => Number((el.parentElement as HTMLElement).style.zIndex)
    expect(z(dialogs[1])).toBeGreaterThan(z(dialogs[0]))
    expect(screen.getByRole('button', { name: 'إنهاء' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    await expect(answer).resolves.toBe(false)
    expect(closeDialog).not.toHaveBeenCalled()
  })

  it('on a touch screen focus goes to the dialog, not into the first field', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('coarse'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }))
    render(<Modal title="طالب" close={() => {}}><input aria-label="الاسم" /></Modal>)
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    vi.unstubAllGlobals()
  })
})
