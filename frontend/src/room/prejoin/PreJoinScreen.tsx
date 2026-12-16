import { useEffect, useRef, useState } from 'react'
import { BookOpen, LogIn, RotateCcw, Settings2, Mic, MicOff, Video, VideoOff, Volume2 } from 'lucide-react'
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

  const micLive = micAllowed && micOn && Boolean(preview.mic.stream)
  const cameraLive = cameraAllowed && cameraOn && Boolean(preview.camera.stream)
  const pending = (micOn && !micLive && !preview.mic.problem) || (cameraOn && !cameraLive && !preview.camera.problem)
  const enter = () => {
    // A denied or still-pending preview must never switch on after joining.
    saveRoomPrefs(inviteCode, { micOn: micLive, cameraOn: cameraLive })
    markChecked(inviteCode)
    onEnter()
  }
  const state = (live: boolean, allowed: boolean) => (!allowed ? tr('مغلق بقواعد الغرفة', 'Locked by room rules') : live ? tr('مفتوح', 'On') : tr('مغلق', 'Off'))
  const retry = tr('إعادة المحاولة', 'Retry')
  const starting = tr('جارٍ التشغيل…', 'Starting…')
  const cameraState = preview.camera.problem ? tr('تعذّر تشغيل الكاميرا', 'Camera unavailable')
    : cameraOn ? starting : cameraAllowed ? tr('الكاميرا مغلقة', 'Camera is off') : tr('الكاميرا غير متاحة في هذه الغرفة', 'Camera is unavailable in this room')

  return (
    <main className="prejoin" dir={dir}>
      <div className="prejoin-card">
        <div className="prejoin-preview">
          {cameraLive
            ? <video ref={video} autoPlay playsInline muted aria-label={tr('معاينة الكاميرا', 'Camera preview')} />
            : <span><VideoOff size={32} aria-hidden="true" />{cameraState}</span>}
        </div>

        <section className="prejoin-options">
          <header>
            <p className="prejoin-room"><BookOpen size={18} /> {tr('دار الإمام حفص', 'Dar El-Emam Hafs')}</p>
            <h1>{roomTitle}</h1>
            <p>{tr('اختر ما تريد تشغيله قبل الدخول.', 'Choose what to turn on before joining.')}</p>
          </header>

          <div className="prejoin-toggles">
            <button type="button" className={micLive ? 'is-on' : 'is-off'} aria-pressed={micLive} disabled={!micAllowed || confirming}
              onClick={() => preview.mic.problem ? preview.mic.retry() : setMicOn((v) => !v)}>
              {preview.mic.problem ? <RotateCcw size={20} /> : micLive ? <Mic size={20} /> : <MicOff size={20} />}
              <span>{tr('الميكروفون:', 'Microphone:')} {preview.mic.problem ? retry : micOn && !micLive ? starting : state(micLive, micAllowed)}</span>
            </button>
            <button type="button" className={cameraLive ? 'is-on' : 'is-off'} aria-pressed={cameraLive} disabled={!cameraAllowed || confirming}
              onClick={() => preview.camera.problem ? preview.camera.retry() : setCameraOn((v) => !v)}>
              {preview.camera.problem ? <RotateCcw size={20} /> : cameraLive ? <Video size={20} /> : <VideoOff size={20} />}
              <span>{tr('الكاميرا:', 'Camera:')} {preview.camera.problem ? retry : cameraOn && !cameraLive ? starting : state(cameraLive, cameraAllowed)}</span>
            </button>
          </div>

          {micLive && (
            <div className="prejoin-meter" role="meter" aria-label={tr('مستوى صوت الميكروفون', 'Microphone level')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)}>
              <span style={{ width: `${Math.round(level * 100)}%` }} />
            </div>
          )}
          {(preview.mic.problem || preview.camera.problem) && (
            <div className="prejoin-problem" role="alert">
              {preview.mic.problem && <p>{preview.mic.problem}</p>}
              {preview.camera.problem && <p>{preview.camera.problem}</p>}
              <strong>{tr('يمكنك الدخول من دون تشغيل الجهاز المتعذّر.', 'You can join without the unavailable device.')}</strong>
            </div>
          )}

          {confirming ? (
            <div className="prejoin-confirm" role="alertdialog" aria-label={tr('تأكيد الدخول', 'Confirm Join')}>
              <p>{tr('ستدخل والميكروفون', 'You will join with Microphone')} <strong>{state(micLive, micAllowed)}</strong> {tr('والكاميرا', 'and Camera')} <strong>{state(cameraLive, cameraAllowed)}</strong>.</p>
              <button type="button" autoFocus className="prejoin-enter" onClick={enter}>{tr('تأكيد الدخول', 'Confirm & Join')}</button>
              <button type="button" className="secondary-button full-width" onClick={() => setConfirming(false)}>{tr('تعديل', 'Edit')}</button>
            </div>
          ) : (
            <>
              <button type="button" className="prejoin-enter" onClick={() => micLive || cameraLive ? setConfirming(true) : enter()}>
                <LogIn size={20} /> {pending && !micLive && !cameraLive ? tr('الدخول بدون ميكروفون أو كاميرا', 'Join with both off') : tr('ادخل الغرفة', 'Enter Room')}
              </button>
              <details className="prejoin-settings">
                <summary><Settings2 size={17} /> {tr('اختيار الأجهزة واختبار الصوت', 'Device settings and sound test')}</summary>
                <div className="prejoin-devices">
                  {micAllowed && <DeviceSelect label={tr('الميكروفون', 'Microphone')} devices={preview.lists.mics} value={preview.choice.micId} onChange={(micId) => preview.choose({ micId })} />}
                  {cameraAllowed && <DeviceSelect label={tr('الكاميرا', 'Camera')} devices={preview.lists.cameras} value={preview.choice.cameraId} onChange={(cameraId) => preview.choose({ cameraId })} />}
                  <DeviceSelect label={tr('السماعة', 'Speaker')} devices={preview.lists.speakers} value={preview.choice.speakerId} onChange={(speakerId) => preview.choose({ speakerId })} />
                  <button type="button" className="secondary-button" onClick={() => void playTestSound(preview.choice.speakerId).then((ok) => setSoundProblem(!ok))}>
                    <Volume2 size={16} /> {tr('جرّب صوت السماعة', 'Test Speaker Sound')}
                  </button>
                  {soundProblem && <p className="prejoin-problem" role="alert">{tr('تعذر تشغيل صوت التجربة في هذا المتصفح.', 'Could not play test sound in this browser.')}</p>}
                </div>
              </details>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
