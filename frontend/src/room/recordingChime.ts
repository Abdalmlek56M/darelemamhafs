/**
 * Gentle, distinct Web Audio API chimes for meeting recording state transitions.
 * Requires no external audio assets and silently no-ops if audio is unavailable.
 */
export type RecordingChimeKind = 'start' | 'resume' | 'pause' | 'stop'

type Note = { freq: number; offset: number; duration: number; gain: number }

const CHIMES: Record<RecordingChimeKind, Note[]> = {
  // Warm ascending two-tone chime (C5 -> E5)
  start: [
    { freq: 523.25, offset: 0, duration: 0.14, gain: 0.12 },
    { freq: 659.25, offset: 0.11, duration: 0.22, gain: 0.14 },
  ],
  // Crisp bright ascending chime (D5 -> G5)
  resume: [
    { freq: 587.33, offset: 0, duration: 0.12, gain: 0.11 },
    { freq: 783.99, offset: 0.10, duration: 0.20, gain: 0.13 },
  ],
  // Soft two-step pause cue (E5 -> D5)
  pause: [
    { freq: 659.25, offset: 0, duration: 0.11, gain: 0.10 },
    { freq: 587.33, offset: 0.11, duration: 0.16, gain: 0.09 },
  ],
  // Resolving descending tone (E5 -> C5)
  stop: [
    { freq: 659.25, offset: 0, duration: 0.12, gain: 0.11 },
    { freq: 523.25, offset: 0.12, duration: 0.24, gain: 0.12 },
  ],
}

let sharedCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    if (!sharedCtx || sharedCtx.state === 'closed') sharedCtx = new Ctor()
    if (sharedCtx.state === 'suspended') void sharedCtx.resume().catch(() => undefined)
    return sharedCtx
  } catch {
    return null
  }
}

export function playRecordingChime(kind: RecordingChimeKind): void {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    const now = ctx.currentTime + 0.015
    for (const note of CHIMES[kind]) {
      const osc = ctx.createOscillator()
      const amp = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(note.freq, now + note.offset)

      const start = now + note.offset
      const attack = start + 0.018
      const end = start + note.duration
      amp.gain.setValueAtTime(0.0001, start)
      amp.gain.exponentialRampToValueAtTime(note.gain, attack)
      amp.gain.exponentialRampToValueAtTime(0.0001, end)

      osc.connect(amp)
      amp.connect(ctx.destination)
      osc.start(start)
      osc.stop(end + 0.02)
    }
  } catch {
    // Ignore audio context errors when autoplay or audio hardware is restricted.
  }
}
