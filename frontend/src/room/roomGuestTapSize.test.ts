import { describe, expect, it } from 'vitest'

const css = (import.meta.glob('./room-guest.css', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)['./room-guest.css']
const screen = (import.meta.glob('./GuestNameScreen.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)['./GuestNameScreen.tsx']

const status = (import.meta.glob('./RoomStatusScreen.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>)['./RoomStatusScreen.tsx']

describe('guest name and waiting screens tap size', () => {
  it('both buttons are at least 44px high on phones', () => {
    expect(screen).toContain('room-guest-form')
    expect(status).toContain('room-guest-form')
    expect(css).toMatch(/\.room-guest-form \.primary-button[^{]*\{[^}]*min-height:\s*44px/)
  })
})
