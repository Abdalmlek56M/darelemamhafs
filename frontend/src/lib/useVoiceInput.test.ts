// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { classifyVoiceError, microphoneBlockedByPolicy, VOICE_MESSAGES } from './voiceErrors'

const requestMock = vi.fn()
vi.mock('../services/apiClient', () => ({ request: (...a: unknown[]) => requestMock(...a) }))
import { useVoiceInput } from './useVoiceInput'

class FakeRecognition {
  static instances: FakeRecognition[] = []
  lang = ''; continuous = false; interimResults = false
  onresult: ((e: unknown) => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  started = 0
  constructor() { FakeRecognition.instances.push(this) }
  start() { this.started++ }
  stop() { this.onend?.() }
  abort() { /* noop */ }
  say(text: string, isFinal: boolean) { this.onresult?.({ resultIndex: 0, results: [{ isFinal, 0: { transcript: text } }] }) }
}
const last = () => FakeRecognition.instances[FakeRecognition.instances.length - 1]

function mount(initial = '') {
  let text = initial
  const hook = renderHook(() => useVoiceInput(() => text, (v) => { text = v }))
  return { ...hook, text: () => text }
}

beforeEach(() => {
  FakeRecognition.instances = []
  requestMock.mockReset()
  Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true })
  Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true })
  delete (window as unknown as Record<string, unknown>).SpeechRecognition
  delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('live recognition', () => {
  beforeEach(() => { (window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition })

  it('starts listening in Egyptian Arabic and writes interim then final words after the typed text', () => {
    const h = mount('سؤالي:')
    act(() => h.result.current.toggle())
    expect(h.result.current.status).toBe('listening')
    expect(last().lang).toBe('ar-EG')
    act(() => last().say('مواعيد', false))
    expect(h.text()).toBe('سؤالي: مواعيد')
    act(() => last().say('مواعيد الحلقات', true))
    expect(h.text()).toBe('سؤالي: مواعيد الحلقات')
  })

  it('does not close on no-speech or aborted: it reopens the recognizer', () => {
    vi.useFakeTimers()
    const h = mount()
    act(() => h.result.current.toggle())
    act(() => { last().onerror?.({ error: 'no-speech' }); last().onend?.() })
    act(() => { vi.advanceTimersByTime(300) })
    expect(h.result.current.status).toBe('listening')
    expect(FakeRecognition.instances.length).toBe(2)
    expect(last().started).toBe(1)
    act(() => { last().onerror?.({ error: 'aborted' }); last().onend?.() })
    act(() => { vi.advanceTimersByTime(300) })
    expect(h.result.current.status).toBe('listening')
  })

  it('keeps words already in the box when the browser ends a session after a pause', () => {
    vi.useFakeTimers()
    const h = mount()
    act(() => h.result.current.toggle())
    act(() => last().say('بسم الله', true))
    act(() => { last().onend?.() })
    act(() => { vi.advanceTimersByTime(300) })
    act(() => last().say('الرحمن', true))
    expect(h.text()).toBe('بسم الله الرحمن')
  })

  it('shows a clear message when permission is denied, and no recording fallback exists', () => {
    const h = mount()
    act(() => h.result.current.toggle())
    act(() => last().onerror?.({ error: 'not-allowed' }))
    expect(h.result.current.status).toBe('error')
    expect(h.result.current.problem).toBe(VOICE_MESSAGES.denied)
    expect(h.result.current.listening).toBe(false)
  })

  it('stop() ends the session and goes back to idle', () => {
    const h = mount()
    act(() => h.result.current.toggle())
    act(() => h.result.current.toggle())
    expect(h.result.current.status).toBe('idle')
    // a late onend from the stopped recognizer must not reopen it
    expect(FakeRecognition.instances.length).toBe(1)
  })

  it('gives up on a recognizer that keeps ending at once (no fallback available)', () => {
    vi.useFakeTimers()
    const h = mount()
    act(() => h.result.current.toggle())
    for (let i = 0; i < 3; i++) { act(() => { last().onend?.() }); act(() => { vi.advanceTimersByTime(300) }) }
    expect(h.result.current.status).toBe('error')
    expect(h.result.current.problem).toBe(VOICE_MESSAGES.unavailable)
  })
})

describe('recording fallback (Firefox / iOS)', () => {
  function installAudio(getUserMedia: () => Promise<unknown>) {
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
    class Ctx {
      sampleRate = 16000; destination = {}
      resume = async () => {}; close = async () => {}
      createMediaStreamSource() { return { connect() {}, disconnect() {} } }
      createScriptProcessor() { return { connect() {}, disconnect() {}, onaudioprocess: null } }
      createGain() { return { gain: { value: 1 }, connect() {} } }
    }
    ;(window as unknown as Record<string, unknown>).AudioContext = Ctx
  }

  it('is supported with no SpeechRecognition when the microphone and audio exist', () => {
    installAudio(async () => ({ getTracks: () => [] }))
    expect(mount().result.current.supported).toBe(true)
    expect(mount().result.current.live).toBe(false)
  })

  it('reports an unsupported browser instead of hanging', () => {
    const h = mount()
    expect(h.result.current.supported).toBe(false)
    act(() => h.result.current.toggle())
    expect(h.result.current.status).toBe('error')
    expect(h.result.current.problem).toBe(VOICE_MESSAGES.unavailable)
  })

  it('maps a denied permission to the lock-icon message and ends in error, not stuck', async () => {
    installAudio(async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }) })
    const h = mount()
    await act(async () => h.result.current.toggle())
    expect(h.result.current.status).toBe('error')
    expect(h.result.current.problem).toBe(VOICE_MESSAGES.denied)
  })

  it('falls back to recording when live recognition reports a network error', async () => {
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition
    const stream = { getTracks: () => [{ stop() {} }] }
    installAudio(async () => stream)
    const h = mount()
    act(() => h.result.current.toggle())
    await act(async () => { last().onerror?.({ error: 'network' }) })
    expect(h.result.current.status).toBe('listening')
    expect(h.result.current.live).toBe(false)
  })

  it.each(['network', 'service-not-allowed', 'language-not-supported', 'audio-capture', 'not-allowed', 'bad-grammar', 'something-new'])(
    'live error "%s" falls back to recording instead of a dead end, and logs the code', async (code) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition
      installAudio(async () => ({ getTracks: () => [{ stop() {} }] }))
      const h = mount()
      act(() => h.result.current.toggle())
      await act(async () => { last().onerror?.({ error: code }) })
      expect(h.result.current.status).toBe('listening')
      expect(h.result.current.live).toBe(false)
      expect(h.result.current.problem).toBe('')
      expect(warn).toHaveBeenCalledWith('[voice] SpeechRecognition error:', code)
    })

  it('shows a clear message only when live recognition AND recording both fail', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    ;(window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRecognition
    installAudio(async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }) })
    const h = mount()
    act(() => h.result.current.toggle())
    await act(async () => { last().onerror?.({ error: 'network' }) })
    expect(h.result.current.status).toBe('error')
    expect(h.result.current.problem).toBe(VOICE_MESSAGES.denied)
  })

  it('a failed transcription request ends in the unavailable message (not stuck)', async () => {
    requestMock.mockRejectedValue(new Error('500'))
    const spec = { rate: 16000 }
    let proc: ((e: unknown) => void) | null = null
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) }, configurable: true })
    ;(window as unknown as Record<string, unknown>).AudioContext = class {
      sampleRate = spec.rate; destination = {}; resume = async () => {}; close = async () => {}
      createMediaStreamSource() { return { connect() {}, disconnect() {} } }
      createScriptProcessor() { const n = { connect() {}, disconnect() {}, set onaudioprocess(f: (e: unknown) => void) { proc = f } }; return n }
      createGain() { return { gain: { value: 1 }, connect() {} } }
    }
    const h = mount()
    await act(async () => h.result.current.toggle())
    const loud = new Float32Array(16000).fill(0.3)
    act(() => { proc!({ inputBuffer: { getChannelData: () => loud } }) })
    await act(async () => h.result.current.toggle())
    expect(requestMock).toHaveBeenCalledTimes(1)
    expect(requestMock.mock.calls[0][0]).toBe('/api/v1/assistant/transcribe')
    expect(h.result.current.status).toBe('error')
    expect(h.result.current.problem).toBe(VOICE_MESSAGES.unavailable)
  })

  it('stopping a recording with no speech returns to idle without calling the server', async () => {
    installAudio(async () => ({ getTracks: () => [{ stop() {} }] }))
    const h = mount()
    await act(async () => h.result.current.toggle())
    expect(h.result.current.status).toBe('listening')
    await act(async () => h.result.current.toggle())
    expect(h.result.current.status).toBe('idle')
    expect(requestMock).not.toHaveBeenCalled()
  })

  it('stopping while the permission prompt is open releases the stream', async () => {
    const track = { stop: vi.fn() }
    let release!: (s: unknown) => void
    installAudio(() => new Promise((r) => { release = r }))
    const h = mount()
    act(() => h.result.current.toggle())
    expect(h.result.current.status).toBe('starting')
    act(() => h.result.current.toggle())
    await act(async () => release({ getTracks: () => [track] }))
    expect(track.stop).toHaveBeenCalled()
    expect(h.result.current.status).toBe('idle')
  })
})

describe('voiceErrors', () => {
  it('classifies getUserMedia and recognizer errors', () => {
    expect(classifyVoiceError({ name: 'NotAllowedError' })).toBe('denied')
    expect(classifyVoiceError('not-allowed')).toBe('denied')
    expect(classifyVoiceError({ name: 'NotFoundError' })).toBe('no-device')
    expect(classifyVoiceError({ name: 'NotReadableError' })).toBe('busy')
    expect(classifyVoiceError('network')).toBe('unavailable')
  })
  it('tells a server Permissions-Policy block apart from a denied prompt', () => {
    const blocked = { permissionsPolicy: { allowsFeature: () => false } } as unknown as Document
    const allowed = { permissionsPolicy: { allowsFeature: () => true } } as unknown as Document
    expect(microphoneBlockedByPolicy(blocked)).toBe(true)
    expect(classifyVoiceError({ name: 'NotAllowedError' }, blocked)).toBe('policy')
    expect(classifyVoiceError({ name: 'NotAllowedError' }, allowed)).toBe('denied')
  })
})
