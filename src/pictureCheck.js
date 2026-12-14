// @ts-check
// What a file in `board-images` really is, judged by its header: the bucket trusts the declared type, and an animated picture can show
// a moderator one frame and players another. Used by /admin and scripts/check-pictures.mjs.

/** @param {Uint8Array} bytes @returns {null | 'animated' | 'type'} null for a still WebP or JPEG */
export function pictureProblem(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return null // JPEG cannot animate
  const tag = (/** @type {number} */ at) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return 'type'
  const chunk = tag(12)
  if (chunk === 'VP8 ' || chunk === 'VP8L') return null
  if (chunk !== 'VP8X') return 'type'
  // An animated WebP has an extended header (VP8X) with the animation flag set.
  return bytes[20] & 0x02 ? 'animated' : null
}
