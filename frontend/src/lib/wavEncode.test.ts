import { describe, expect, it } from 'vitest'
import { downsample, mergeChunks, TARGET_RATE, wavBase64, wavBytes } from './wavEncode'

describe('wav encoding for voice typing', () => {
  it('writes a valid 16 kHz mono PCM header and the samples', () => {
    const bytes = wavBytes(new Float32Array([0, 1, -1]))
    const text = (a: number, b: number) => String.fromCharCode(...bytes.subarray(a, b))
    expect([text(0, 4), text(8, 12), text(36, 40)]).toEqual(['RIFF', 'WAVE', 'data'])
    const view = new DataView(bytes.buffer)
    expect(view.getUint32(24, true)).toBe(TARGET_RATE)
    expect(view.getUint32(40, true)).toBe(6)
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true)]).toEqual([0, 32767, -32767])
    expect(bytes.length).toBe(50)
  })
  it('downsamples by averaging and leaves 16 kHz untouched', () => {
    const same = new Float32Array([0.5, 0.5])
    expect(downsample(same, TARGET_RATE)).toBe(same)
    expect(Array.from(downsample(new Float32Array([1, 0, 1, 0, 1, 0]), 48000))).toEqual([Math.fround(2 / 3), Math.fround(1 / 3)])
  })
  it('produces base64 that starts with the RIFF header and merges chunks in order', () => {
    expect(atob(wavBase64(new Float32Array(100), TARGET_RATE)).startsWith('RIFF')).toBe(true)
    expect(Array.from(mergeChunks([new Float32Array([1]), new Float32Array([2, 3])]))).toEqual([1, 2, 3])
  })
})
