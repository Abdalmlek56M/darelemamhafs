/** Pure rules for the "install the app" hint (kept apart from the component so they are easy to test). */
export const INSTALL_SNOOZE_DAYS = 14
const KEY = 'dar-install-dismissed-at'
const DAY = 86_400_000

export type InstallEnv = { standalone: boolean; ios: boolean; safari: boolean; hasPrompt: boolean; dismissedAt: number | null; now: number; surface: string }
export type InstallMode = 'prompt' | 'ios' | null

export function isIosSafari(ua: string, vendor = 'Apple Computer, Inc.'): { ios: boolean; safari: boolean } {
  const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && /mobile/i.test(ua))
  const safari = ios && /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua) && vendor.includes('Apple')
  return { ios, safari }
}

/** What to offer: the browser's own install dialog (Chrome/Edge/Android), iOS "Add to Home Screen" steps, or nothing. */
export function installMode(env: InstallEnv): InstallMode {
  if (env.standalone || env.surface === 'room') return null
  if (env.dismissedAt !== null && env.now - env.dismissedAt < INSTALL_SNOOZE_DAYS * DAY) return null
  if (env.hasPrompt) return 'prompt'
  if (env.ios && env.safari) return 'ios'
  return null
}

export function readDismissed(store: Pick<Storage, 'getItem'> | undefined): number | null {
  try { const v = Number(store?.getItem(KEY)); return Number.isFinite(v) && v > 0 ? v : null } catch { return null }
}
export function writeDismissed(store: Pick<Storage, 'setItem'> | undefined, now: number): void {
  try { store?.setItem(KEY, String(now)) } catch { /* storage blocked */ }
}
