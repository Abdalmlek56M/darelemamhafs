// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import ResponsiveTable from './ResponsiveTable'

afterEach(cleanup)
const props = { rows: [{ id: 'a', name: 'x' }], columns: [{ key: 'n', header: 'الاسم', render: (r: { name: string }) => r.name }], rowKey: (r: { id: string }) => r.id, caption: 'جدول' }

describe('ResponsiveTable cardsBelow (11.2)', () => {
  it('default switches to cards on phones only', () => {
    const { container } = render(<ResponsiveTable {...props} />)
    expect(container.querySelector('.rt-lg')).toBeNull()
  })
  it('laptop marks both the table and the card list so CSS can swap them below 1600px', () => {
    const { container } = render(<ResponsiveTable {...props} cardsBelow="laptop" />)
    expect(container.querySelector('.rt-desktop.rt-lg')).not.toBeNull()
    expect(container.querySelector('.rt-cards.rt-lg')).not.toBeNull()
  })
})
