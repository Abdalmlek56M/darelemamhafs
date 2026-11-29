type Props = {
  label: string
  devices: MediaDeviceInfo[]
  value: string
  onChange: (deviceId: string) => void
}

/** Shown when there is something to choose between. */
export default function DeviceSelect({ label, devices, value, onChange }: Props) {
  if (devices.length === 0) return null
  const known = devices.some((device) => device.deviceId === value)
  return (
    <label className="room-field">
      <span>{label}</span>
      <select className="room-select" value={known ? value : ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">الافتراضي</option>
        {devices.map((device, index) => (
          <option key={device.deviceId} value={device.deviceId}>{device.label || `${label} ${index + 1}`}</option>
        ))}
      </select>
    </label>
  )
}
