import type { PermissionName, SeatPermissions } from './live/roomState'

const LABELS: Record<PermissionName, string> = {
  draw: 'الرسم على السبورة',
  annotate: 'الرسم فوق الشاشة',
  share: 'مشاركة الشاشة',
  files: 'مشاركة الملفات على السبورة',
}

type Props = {
  name: string
  permissions: SeatPermissions
  locked: PermissionName[]
  onGrant: (permission: PermissionName, allowed: boolean) => void
}

/** What the host lets one person do; changes apply at once. Speaking has its own buttons. */
export default function RoomPermissionToggles({ name, permissions, locked, onGrant }: Props) {
  return (
    <fieldset className="room-permissions">
      <legend className="sr-only">صلاحيات {name}</legend>
      {(Object.keys(LABELS) as PermissionName[]).filter((key) => !locked.includes(key)).map((key) => (
        <label key={key} className="room-toggle-row">
          <input type="checkbox" checked={permissions[key]} onChange={(e) => onGrant(key, e.target.checked)} />
          <span>{LABELS[key]}</span>
        </label>
      ))}
    </fieldset>
  )
}
