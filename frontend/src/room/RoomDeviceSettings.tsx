import { useEffect, useState } from 'react'
import { Mic, RefreshCw, Video, Volume2, X } from 'lucide-react'
import type { Room } from 'livekit-client'
import { Track } from 'livekit-client'
import { readDevices, saveDevices, type DeviceChoice } from './prejoin/devicePrefs'

export type AudioOutputState = {
  speakerId: string
  boost: 1 | 1.5 | 2
}

type Props = {
  liveRoom: Room | null
  canUseCamera: boolean
  micOn: boolean
  audioOutput: AudioOutputState
  onChangeAudioOutput: (next: AudioOutputState) => void
  onClose?: () => void
  onNotice?: (text: string) => void
}

type Lists = { mics: MediaDeviceInfo[]; speakers: MediaDeviceInfo[]; cameras: MediaDeviceInfo[] }

function deviceLabel(d: MediaDeviceInfo, fallback: string, index: number) {
  return d.label?.trim() || `${fallback} ${index + 1}`
}

/**
 * In-meeting microphone, speaker (audio output), camera switcher + mobile loudspeaker & volume boost.
 */
export default function RoomDeviceSettings({
  liveRoom, canUseCamera, micOn, audioOutput, onChangeAudioOutput, onClose, onNotice,
}: Props) {
  const [choice, setChoice] = useState<DeviceChoice>(() => ({
    ...readDevices(),
    speakerId: audioOutput.speakerId || readDevices().speakerId,
  }))
  const [lists, setLists] = useState<Lists>({ mics: [], speakers: [], cameras: [] })
  const [fixing, setFixing] = useState(false)

  useEffect(() => {
    const load = () => {
      void navigator.mediaDevices?.enumerateDevices?.().then((all) => {
        const of = (kind: MediaDeviceKind) => all.filter((d) => d.kind === kind && d.deviceId)
        setLists({
          mics: of('audioinput'),
          speakers: of('audiooutput'),
          cameras: of('videoinput'),
        })
      }).catch(() => undefined)
    }
    load()
    navigator.mediaDevices?.addEventListener?.('devicechange', load)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', load)
  }, [])

  const pickMic = async (deviceId: string) => {
    saveDevices({ micId: deviceId })
    setChoice((c) => ({ ...c, micId: deviceId }))
    if (!liveRoom || !deviceId) return
    try {
      await liveRoom.switchActiveDevice('audioinput', deviceId)
    } catch {
      onNotice?.('تعذّر تبديل الميكروفون. تأكد من السماح بإذن الميكروفون.')
    }
  }

  const pickSpeaker = async (deviceId: string) => {
    saveDevices({ speakerId: deviceId })
    setChoice((c) => ({ ...c, speakerId: deviceId }))
    onChangeAudioOutput({ ...audioOutput, speakerId: deviceId })
    if (!liveRoom || !deviceId) return
    try {
      await liveRoom.switchActiveDevice('audiooutput', deviceId)
    } catch {
      /* setSinkId fallback in RoomAudio still applies when supported */
    }
  }

  const pickCamera = async (deviceId: string) => {
    saveDevices({ cameraId: deviceId })
    setChoice((c) => ({ ...c, cameraId: deviceId }))
    if (!liveRoom || !deviceId) return
    try {
      await liveRoom.switchActiveDevice('videoinput', deviceId)
    } catch {
      onNotice?.('تعذّر تبديل الكاميرا.')
    }
  }

  const releaseEarpieceToLoudspeaker = async () => {
    setFixing(true)
    try {
      if (liveRoom) {
        // When the mic is muted, unpublishing the idle mic track lets Android/iOS exit
        // VOICE_COMMUNICATION (earpiece) mode and route audio back to the main loudspeaker.
        if (!micOn) {
          const micPub = liveRoom.localParticipant.getTrackPublication(Track.Source.Microphone)
          if (micPub?.track) {
            await liveRoom.localParticipant.unpublishTrack(micPub.track, true).catch(() => undefined)
          }
        }
        await liveRoom.startAudio().catch(() => undefined)
        const speakerMatch = lists.speakers.find((s) => /speaker|مكبر|خارج|default/i.test(s.label))
        if (speakerMatch) {
          await pickSpeaker(speakerMatch.deviceId)
        }
      }
      onChangeAudioOutput({ ...audioOutput, boost: audioOutput.boost === 1 ? 1.5 : audioOutput.boost })
      onNotice?.('تم تنشيط السماعة الخارجية ورفع مستوى الصوت.')
    } finally {
      setFixing(false)
    }
  }

  const content = (
    <div className="room-device-settings">
      <div className="room-device-section">
        <span className="room-device-label"><Volume2 size={15} /> مخرج الصوت (السماعة)</span>
        {lists.speakers.length > 0 ? (
          <select
            className="room-select"
            aria-label="اختيار السماعة"
            value={choice.speakerId}
            onChange={(e) => void pickSpeaker(e.target.value)}
          >
            <option value="">السماعة الافتراضية للجهاز</option>
            {lists.speakers.map((s, i) => (
              <option key={s.deviceId} value={s.deviceId}>{deviceLabel(s, 'سماعة', i)}</option>
            ))}
          </select>
        ) : (
          <small className="room-device-hint">
            متصفح الهاتف يدير مخرج الصوت تلقائيًا. اضغط الزر بالأسفل لتحويل الصوت للسماعة الخارجية ورفع الصوت.
          </small>
        )}

        <div className="room-boost-row" role="group" aria-label="مستوى تضخيم الصوت">
          {([
            { val: 1 as const, label: 'عادي 100%' },
            { val: 1.5 as const, label: 'عالي 150%' },
            { val: 2 as const, label: 'مكبّر 200%' },
          ]).map((opt) => (
            <button
              key={opt.val}
              type="button"
              className={audioOutput.boost === opt.val ? 'primary-button compact-button' : 'secondary-button compact-button'}
              aria-pressed={audioOutput.boost === opt.val}
              onClick={() => onChangeAudioOutput({ ...audioOutput, boost: opt.val })}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="secondary-button compact-button room-loudspeaker-btn"
          disabled={fixing}
          onClick={() => void releaseEarpieceToLoudspeaker()}
        >
          <RefreshCw size={14} className={fixing ? 'spin' : ''} />
          <span>تحويل الصوت للسماعة الخارجية (مكبّر الهاتف)</span>
        </button>
      </div>

      <label className="room-field">
        <span className="room-device-label"><Mic size={15} /> الميكروفون</span>
        <select
          className="room-select"
          aria-label="اختيار الميكروفون"
          value={choice.micId}
          onChange={(e) => void pickMic(e.target.value)}
        >
          <option value="">الميكروفون الافتراضي</option>
          {lists.mics.map((m, i) => (
            <option key={m.deviceId} value={m.deviceId}>{deviceLabel(m, 'ميكروفون', i)}</option>
          ))}
        </select>
      </label>

      {canUseCamera && lists.cameras.length > 0 && (
        <label className="room-field">
          <span className="room-device-label"><Video size={15} /> الكاميرا</span>
          <select
            className="room-select"
            aria-label="اختيار الكاميرا"
            value={choice.cameraId}
            onChange={(e) => void pickCamera(e.target.value)}
          >
            <option value="">الكاميرا الافتراضية</option>
            {lists.cameras.map((c, i) => (
              <option key={c.deviceId} value={c.deviceId}>{deviceLabel(c, 'كاميرا', i)}</option>
            ))}
          </select>
        </label>
      )}
    </div>
  )

  if (!onClose) return content

  return (
    <div className="room-sheet-backdrop" onClick={onClose}>
      <div className="room-more-sheet glass" role="dialog" aria-label="إعدادات الصوت والأجهزة" onClick={(e) => e.stopPropagation()}>
        <div className="room-sheet-head">
          <strong>السماعة والميكروفون</strong>
          <button type="button" className="icon-button" aria-label="إغلاق" onClick={onClose}><X size={18} /></button>
        </div>
        {content}
      </div>
    </div>
  )
}
