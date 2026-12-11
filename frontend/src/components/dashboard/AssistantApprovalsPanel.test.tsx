// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const requestMock = vi.fn()
vi.mock('../../services/apiClient', () => ({ request: (...a: unknown[]) => requestMock(...a) }))
import AssistantApprovalsPanel from './AssistantApprovalsPanel'

beforeEach(() => { requestMock.mockReset() })
afterEach(cleanup)

describe('AssistantApprovalsPanel', () => {
  it('renders pending drafts and lets an admin edit and confirm', async () => {
    requestMock.mockImplementation(async (url: string) => {
      if (url === '/api/v1/assistant/actions') {
        return {
          items: [{
            id: '11111111-1111-1111-1111-111111111111',
            kind: 'guardian_followup',
            label: 'متابعة غياب فاطمة',
            state: 'proposed',
            phone: '2010•••22',
            text: 'السلام عليكم، نطمئن على فاطمة.',
          }],
        }
      }
      return { ok: true }
    })

    render(<AssistantApprovalsPanel enabled />)
    await waitFor(() => expect(screen.getByText('متابعة غياب فاطمة')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: /تعديل النص/ }))
    const box = screen.getByLabelText('تعديل نص الرسالة')
    fireEvent.change(box, { target: { value: 'السلام عليكم، نرجو الاطمئنان.' } })
    fireEvent.click(screen.getByRole('button', { name: 'حفظ النص' }))
    await waitFor(() => expect(requestMock).toHaveBeenCalledWith('/api/v1/assistant/actions/edit', expect.anything()))

    fireEvent.click(screen.getByRole('button', { name: /موافقة وتنفيذ/ }))
    await waitFor(() => expect(requestMock).toHaveBeenCalledWith('/api/v1/assistant/actions/confirm', expect.anything()))
    await waitFor(() => expect(screen.queryByText('متابعة غياب فاطمة')).toBeNull())
  })

  it('stays hidden when the assistant actions route returns an error', async () => {
    requestMock.mockRejectedValue(new Error('503'))
    const { container } = render(<AssistantApprovalsPanel enabled />)
    await waitFor(() => expect(requestMock).toHaveBeenCalled())
    expect(container.firstChild).toBeNull()
  })
})
