import { useEffect, useState } from 'react'
import { readDevices, saveDevices, type DeviceChoice } from './devicePrefs'

export type DeviceLists = { mics: MediaDeviceInfo[]; cameras: MediaDeviceInfo[]; speakers: MediaDeviceInfo[] }
const EMPTY: DeviceLists = { mics: [], cameras: [], speakers: [] }

const problemText = (what: string, error: unknown) => {
  const name = (error as { name?: string } | null)?.name
  if (name === 'NotAllowedError') return `تم رفض إذن ${what}. اسمح به من إعدادات المتصفح للموقع.`
  if (name === 'NotFoundError') return `لم يتم العثور على ${what} على هذا الجهاز.`
  return `تعذر تشغيل ${what}.`
}

/**
 * Opens one device for the preview while it is wanted, and closes it as soon as it is not.
 * A device the room forbids is never wanted, so it is never opened.
 */
function usePreviewStream(kind: 'audio' | 'video', wanted: boolean, deviceId: string) {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    if (!wanted) { setProblem(null); return }
    let live = true
    let opened: MediaStream | null = null
    setProblem(null)
    const what = kind === 'audio' ? 'الميكروفون' : 'الكاميرا'
    const request = navigator.mediaDevices?.getUserMedia({ [kind]: deviceId ? { deviceId: { ideal: deviceId } } : true })
    if (!request) { setProblem(`متصفحك لا يسمح باستخدام ${what} هنا.`); return }
    request.then((result) => {
      opened = result
      if (live) setStream(result)
      else result.getTracks().forEach((track) => track.stop())
    }).catch((error: unknown) => { if (live) setProblem(problemText(what, error)) })
    return () => {
      live = false
      opened?.getTracks().forEach((track) => track.stop())
      setStream(null)
    }
  }, [kind, wanted, deviceId, attempt])

  return { stream, problem, retry: () => setAttempt((n) => n + 1) }
}

export function useDevicePreview(micWanted: boolean, cameraWanted: boolean) {
  const [choice, setChoice] = useState<DeviceChoice>(readDevices)
  const [lists, setLists] = useState<DeviceLists>(EMPTY)
  const mic = usePreviewStream('audio', micWanted, choice.micId)
  const camera = usePreviewStream('video', cameraWanted, choice.cameraId)

  // Device names are only readable after a permission was given, so read again after each one.
  useEffect(() => {
    const read = () => void navigator.mediaDevices?.enumerateDevices?.().then((all) => {
      const of = (kind: MediaDeviceKind) => all.filter((d) => d.kind === kind && d.deviceId)
      setLists({ mics: of('audioinput'), cameras: of('videoinput'), speakers: of('audiooutput') })
    }).catch(() => undefined)
    read()
    navigator.mediaDevices?.addEventListener?.('devicechange', read)
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', read)
  }, [mic.stream, camera.stream])

  const choose = (patch: Partial<DeviceChoice>) => {
    saveDevices(patch)
    setChoice((current) => ({ ...current, ...patch }))
  }

  return { choice, choose, lists, mic, camera }
}
