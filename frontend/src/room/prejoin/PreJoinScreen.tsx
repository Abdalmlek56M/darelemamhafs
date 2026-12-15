import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Video, VideoOff, Volume2 } from 'lucide-react'
import { useLocale } from '../../i18n'
import { readRoomPrefs, saveRoomPrefs } from '../roomPrefs'
import { playTestSound, useMicLevel } from './audioTools'
import { markChecked } from './devicePrefs'
import DeviceSelect from './DeviceSelect'
import { useDevicePreview } from './useDevicePreview'
import './prejoin.css'

export type MediaRules = { micAllowed: boolean; cameraAllowed: boolean }

type Props = MediaRules & {
  inviteCode: string
  roomTitle: string
  onEnter: () => void
}

/** The check before entering: what will be on, whether it works, then a clear confirmation. */
export default function PreJoinScreen({ inviteCode, roomTitle, micAllowed, cameraAllowed, onEnter }: Props) {
  const { dir, tr } = useLocale()
  const [saved] = useState(() => readRoomPrefs(inviteCode))
  const [micOn, setMicOn] = useState(micAllowed && saved.micOn)
  const [cameraOn, setCameraOn] = useState(cameraAllowed && saved.cameraOn)
  const [confirming, setConfirming] = useState(false)
  const [soundProblem, setSoundProblem] = useState(false)
  const preview = useDevicePreview(micAllowed && micOn, cameraAllowed && cameraOn)
  const level = useMicLevel(preview.mic.stream)
  const video = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    if (video.current) video.current.srcObject = preview.camera.stream
  }, [preview.camera.stream])

  const enter = () => {
    saveRoomPrefs(inviteCode, { micOn: micAllowed && micOn, cameraOn: cameraAllowed && cameraOn })
    markChecked(inviteCode)
    onEnter()
  }
  const state = (on: boolean, allowed: boolean) => (!allowed ? tr('مغلق بقواعد الغرفة', 'Locked by room rules') : on ? tr('مفتوح', 'On') : tr('مغلق', 'Off'))

  return (
    <div className="prejoin" dir={dir}>
      <div className="prejoin-card glass">
        <h1>{tr('جهّز نفسك للدخول', 'Get Ready to Join')}</h1>
        <p className="prejoin-room">{roomTitle}</p>

        <div className="prejoin-preview">
          {preview.camera.stream
            ? <video ref={video} autoPlay playsInline muted aria-label={tr('معاينة الكاميرا', 'Camera preview')} />
            : <span><VideoOff size={34} aria-hidden="true" /> {cameraAllowed ? tr('الكاميرا مغلقة', 'Camera is off') : tr('الكاميرا غير متاحة في هذه الغرفة', 'Camera is unavailable in this room')}</span>}
        </div>

        <div className="prejoin-toggles">
          <button type="button" className={micOn ? 'is-on' : 'is-off'} aria-pressed={micOn} disabled={!micAllowed || confirming} onClick={() => setMicOn((v) => !v)}>
            {micOn ? <Mic size={20} /> : <MicOff size={20} />} <span>{tr('الميكروفون:', 'Microphone:')} {state(micOn, micAllowed)}</span>
          </button>
          <button type="button" className={cameraOn ? 'is-on' : 'is-off'} aria-pressed={cameraOn} disabled={!cameraAllowed || confirming} onClick={() => setCameraOn((v) => !v)}>
            {cameraOn ? <Video size={20} /> : <VideoOff size={20} />} <span>{tr('الكاميرا:', 'Camera:')} {state(cameraOn, cameraAllowed)}</span>
          </button>
        </div>

        {micOn && (
          <div className="prejoin-meter" role="meter" aria-label={tr('مستوى صوت الميكروفون', 'Microphone level')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
            <span style={{ width: `${Math.round(level * 100)}%` }} />
          </div>
        )}
        {(preview.mic.problem || preview.camera.problem) && (
          <p className="prejoin-problem" role="alert">{preview.mic.problem ?? preview.camera.problem}</p>
        )}

        <div className="prejoin-devices">
          {micAllowed && <DeviceSelect label={tr('الميكروفون', 'Microphone')} devices={preview.lists.mics} value={preview.choice.micId} onChange={(micId) => preview.choose({ micId })} />}
          {cameraAllowed && <DeviceSelect label={tr('الكاميرا', 'Camera')} devices={preview.lists.cameras} value={preview.choice.cameraId} onChange={(cameraId) => preview.choose({ cameraId })} />}
          <DeviceSelect label={tr('السماعة', 'Speaker')} devices={preview.lists.speakers} value={preview.choice.speakerId} onChange={(speakerId) => preview.choose({ speakerId })} />
          <button type="button" className="secondary-button" onClick={() => void playTestSound(preview.choice.speakerId).then((ok) => setSoundProblem(!ok))}>
            <Volume2 size={16} /> {tr('جرّب صوت السماعة', 'Test Speaker Sound')}
          </button>
          {soundProblem && <p className="prejoin-problem" role="alert">{tr('تعذر تشغيل صوت التجربة في هذا المتصفح.', 'Could not play test sound in this browser.')}</p>}
        </div>

        {confirming ? (
          <div className="prejoin-confirm" role="alertdialog" aria-label={tr('تأكيد الدخول', 'Confirm Join')}>
            <p>{tr('ستدخل والميكروفون', 'You will join with Microphone')} <strong>{state(micOn, micAllowed)}</strong> {tr('والكاميرا', 'and Camera')} <strong>{state(cameraOn, cameraAllowed)}</strong>.</p>
            <button type="button" className="primary-button full-width" onClick={enter}>{tr('تأكيد الدخول', 'Confirm & Join')}</button>
            <button type="button" className="secondary-button full-width" onClick={() => setConfirming(false)}>{tr('تعديل', 'Edit')}</button>
          </div>
        ) : (
          <button type="button" className="primary-button full-width prejoin-enter" onClick={() => setConfirming(true)}>{tr('ادخل الغرفة', 'Enter Room')}</button>
        )}
      </div>
    </div>
  )
}
