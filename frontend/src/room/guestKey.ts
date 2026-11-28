const keyOf = (inviteCode: string) => `dar-room-guest:v1:${inviteCode}`

/** The guest's seat key on this device. Without storage the guest simply types the name again. */
export const guestKey = {
  read(inviteCode: string): string | null {
    try { return window.localStorage.getItem(keyOf(inviteCode)) || null } catch { return null }
  },
  save(inviteCode: string, key: string) {
    try { window.localStorage.setItem(keyOf(inviteCode), key) } catch { /* private mode or full storage */ }
  },
  clear(inviteCode: string) {
    try { window.localStorage.removeItem(keyOf(inviteCode)) } catch { /* nothing to forget */ }
  },
}
