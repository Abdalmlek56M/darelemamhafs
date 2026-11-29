import { useEffect, useState } from 'react'

type AudioContextClass = typeof AudioContext

const audioContext = (): AudioContextClass | undefined =>
  window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextClass }).webkitAudioContext

/** How loud the microphone is right now, from 0 to 1. */
export function useMicLevel(stream: MediaStream | null) {
  const [level, setLevel] = useState(0)
  useEffect(() => {
    const Context = audioContext()
    if (!stream || !Context) { setLevel(0); return }
    const context = new Context()
    void context.resume?.().catch(() => undefined)
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    context.createMediaStreamSource(stream).connect(analyser)
    const samples = new Uint8Array(analyser.fftSize)
    const timer = window.setInterval(() => {
      analyser.getByteTimeDomainData(samples)
      const power = samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length
      setLevel(Math.min(1, Math.sqrt(power) * 4))
    }, 100)
    return () => {
      window.clearInterval(timer)
      void context.close().catch(() => undefined)
    }
  }, [stream])
  return level
}

/** A short two-note chime on the chosen speaker. Returns false when the browser cannot play it. */
export async function playTestSound(speakerId: string): Promise<boolean> {
  const Context = audioContext()
  if (!Context) return false
  const context = new Context() as AudioContext & { setSinkId?: (id: string) => Promise<void> }
  try {
    if (speakerId && context.setSinkId) await context.setSinkId(speakerId).catch(() => undefined)
    await context.resume()
    const volume = context.createGain()
    volume.gain.value = 0.15
    volume.connect(context.destination)
    for (const [index, frequency] of [523.25, 783.99].entries()) {
      const note = context.createOscillator()
      note.frequency.value = frequency
      note.connect(volume)
      note.start(context.currentTime + index * 0.35)
      note.stop(context.currentTime + index * 0.35 + 0.3)
    }
    window.setTimeout(() => void context.close().catch(() => undefined), 1200)
    return true
  } catch {
    void context.close().catch(() => undefined)
    return false
  }
}
