/** The devices this browser's owner chose last time, used in every room. */
export type DeviceChoice = { micId: string; cameraId: string; speakerId: string }

const KEY = 'dar.room.devices'
const NONE: DeviceChoice = { micId: '', cameraId: '', speakerId: '' }

export function readDevices(): DeviceChoice {
  try {
    return { ...NONE, ...JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<DeviceChoice> }
  } catch {
    return NONE
  }
}

export function saveDevices(choice: Partial<DeviceChoice>) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...readDevices(), ...choice }))
  } catch { /* storage may be unavailable; the choice then lasts for this visit only */ }
}

const checkedKey = (inviteCode: string) => `dar.room.checked.${inviteCode}`

/** Whether this tab already passed the device check, so a refresh goes straight back in. */
export function passedCheck(inviteCode: string): boolean {
  try { return window.sessionStorage.getItem(checkedKey(inviteCode)) === '1' } catch { return false }
}

export function markChecked(inviteCode: string) {
  try { window.sessionStorage.setItem(checkedKey(inviteCode), '1') } catch { /* asked again next time */ }
}
