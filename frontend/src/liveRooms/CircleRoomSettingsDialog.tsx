import { useEffect, useState, type FormEvent } from 'react'
import Modal from '../components/common/Modal'
import { liveRoomsApi, type CircleRoomSettings, type RoomMode } from './liveRoomsApi'
import './liveRooms.css'

type Props = {
  circleId: string
  circleName: string
  onClose: () => void
  onSaved: (message: string) => void
}

const MODES: { value: RoomMode; label: string; hint: string }[] = [
  { value: 'open', label: 'مفتوحة', hint: 'يفتحها المضيف في أي وقت بدون جدول.' },
  { value: 'scheduled', label: 'في المواعيد فقط', hint: 'تبدأ فقط في مواعيد الحلقة الأسبوعية (مع ربع ساعة قبلها وبعدها).' },
]

/** How one circle's meeting room behaves, and whether the home page lists it. */
export default function CircleRoomSettingsDialog({ circleId, circleName, onClose, onSaved }: Props) {
  const [settings, setSettings] = useState<CircleRoomSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const fail = (reason: unknown) => setError(reason instanceof Error ? reason.message : 'تعذر تحميل إعدادات الغرفة.')

  useEffect(() => {
    liveRoomsApi.getSettings(circleId).then(setSettings).catch(fail)
  }, [circleId])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!settings) return
    setSaving(true)
    setError(null)
    try {
      await liveRoomsApi.saveSettings(circleId, { roomMode: settings.roomMode, listedOnHome: settings.listedOnHome })
      onSaved('تم حفظ إعدادات الغرفة.')
      onClose()
    } catch (reason) {
      fail(reason)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="إعدادات غرفة الحلقة" subtitle={circleName} close={onClose}>
      <form className="room-settings-form" onSubmit={(e) => void save(e)}>
        {!settings && !error && <p className="muted-text">جارٍ التحميل…</p>}
        {settings && (
          <>
            <fieldset>
              <legend>نوع الغرفة</legend>
              {MODES.map((mode) => (
                <label key={mode.value}>
                  <input type="radio" name="room-mode" checked={settings.roomMode === mode.value} onChange={() => setSettings({ ...settings, roomMode: mode.value })} />
                  <span><strong>{mode.label}</strong><small>{mode.hint}</small></span>
                </label>
              ))}
            </fieldset>
            <label>
              <input
                type="checkbox"
                checked={settings.listedOnHome}
                disabled={!settings.canChangeListing}
                onChange={(e) => setSettings({ ...settings, listedOnHome: e.target.checked })}
              />
              <span>
                <strong>إظهارها في الصفحة الرئيسية وهي مباشرة</strong>
                <small>{settings.isChildren ? 'حلقات الأطفال لا تظهر في الصفحة الرئيسية.' : settings.canChangeListing ? 'يظهر اسم الحلقة للزوار؛ الدخول لمن يملك صلاحيته فقط.' : 'هذا الاختيار للإدارة فقط.'}</small>
              </span>
            </label>
          </>
        )}
        {error && <p className="room-settings-error" role="alert">{error}</p>}
        <div className="room-settings-actions">
          <button type="submit" className="primary-button" disabled={!settings || saving}>{saving ? 'جارٍ الحفظ…' : 'حفظ'}</button>
          <button type="button" className="secondary-button" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  )
}
