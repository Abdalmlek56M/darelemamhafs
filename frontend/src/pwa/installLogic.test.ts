import { describe, expect, it } from 'vitest'
import { INSTALL_SNOOZE_DAYS, installMode, isIosSafari, readDismissed, writeDismissed, type InstallEnv } from './installLogic'

const base: InstallEnv = { standalone: false, ios: false, safari: false, hasPrompt: false, dismissedAt: null, now: 1_000_000_000_000, surface: 'home' }
describe('installMode', () => {
  it('offers the browser prompt when it fired', () => expect(installMode({ ...base, hasPrompt: true })).toBe('prompt'))
  it('offers iOS steps only in Safari on iOS', () => {
    expect(installMode({ ...base, ios: true, safari: true })).toBe('ios')
    expect(installMode({ ...base, ios: true, safari: false })).toBeNull()
  })
  it('stays quiet when already installed, in the meeting room, or snoozed', () => {
    expect(installMode({ ...base, hasPrompt: true, standalone: true })).toBeNull()
    expect(installMode({ ...base, hasPrompt: true, surface: 'room' })).toBeNull()
    expect(installMode({ ...base, hasPrompt: true, dismissedAt: base.now - 86_400_000 })).toBeNull()
  })
  it('asks again after the snooze period', () => {
    const old = base.now - (INSTALL_SNOOZE_DAYS + 1) * 86_400_000
    expect(installMode({ ...base, hasPrompt: true, dismissedAt: old })).toBe('prompt')
  })
})
describe('helpers', () => {
  it('detects iOS Safari vs iOS Chrome', () => {
    const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
    expect(isIosSafari(safari)).toEqual({ ios: true, safari: true })
    expect(isIosSafari(safari.replace('Version/17.0', 'CriOS/120'))).toEqual({ ios: true, safari: false })
    expect(isIosSafari('Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile Safari/537.36')).toEqual({ ios: false, safari: false })
  })
  it('stores the dismissal time', () => {
    const m = new Map<string, string>()
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
    expect(readDismissed(s)).toBeNull()
    writeDismissed(s, 123)
    expect(readDismissed(s)).toBe(123)
  })
})
