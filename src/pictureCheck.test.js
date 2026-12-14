import { describe, expect, it } from 'vitest'
import { pictureProblem } from './pictureCheck'

const bytes = (...parts) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)))
const webp = (chunk, flags = 0) => bytes('RIFF', [0, 0, 0, 0], 'WEBP', chunk, [10, 0, 0, 0], [flags])

describe('pictureProblem', () => {
  it('accepts still WebP and JPEG files', () => {
    expect(pictureProblem(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBeNull()
    expect(pictureProblem(webp('VP8 '))).toBeNull()
    expect(pictureProblem(webp('VP8L', 0x02))).toBeNull() // not the flags of an extended header
    expect(pictureProblem(webp('VP8X', 0x10))).toBeNull() // transparency only
  })

  it('finds an animated WebP', () => {
    expect(pictureProblem(webp('VP8X', 0x12))).toBe('animated')
  })

  it('refuses anything else, whatever it was declared as', () => {
    expect(pictureProblem(bytes('GIF89a'))).toBe('type')
    expect(pictureProblem(bytes([0x89], 'PNG'))).toBe('type')
    expect(pictureProblem(bytes('RIFF', [0, 0, 0, 0], 'WAVE'))).toBe('type')
    expect(pictureProblem(webp('JUNK'))).toBe('type')
    expect(pictureProblem(bytes())).toBe('type')
  })
})
