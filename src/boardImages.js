// @ts-check
// The only caller of Supabase Storage: the files of picture clues.

import { pictureProblem } from './pictureCheck'
import { supabase } from './supabaseClient'

const BUCKET = 'board-images'
const MAX_SIDE = 600
const MAX_BYTES = 300 * 1024 // the bucket's limit (migration 0020)
const QUALITIES = [0.85, 0.7, 0.5]
// Short, so that a file the operator removes soon stops being served (docs/guides/pictures.md).
const CACHE_SECONDS = '3600'
const EXISTS_TIMEOUT = 10_000

/** @param {HTMLCanvasElement} canvas @param {string} type @param {number} quality @returns {Promise<Blob | null>} */
const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality))

// The middle square of the file, at most MAX_SIDE wide. Drawing it again also drops the photo's metadata
// (location included). Returns null for a file the browser cannot decode.
/** @param {Blob} file */
async function squarePicture(file) {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return null
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.min(side, MAX_SIDE)
  const context = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'))
  context.fillStyle = '#fff' // JPEG has no transparency
  context.fillRect(0, 0, canvas.width, canvas.height)
  const x = (bitmap.width - side) / 2
  const y = (bitmap.height - side) / 2
  context.drawImage(bitmap, x, y, side, side, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas
}

// WebP where the browser can write it (Safari answers with a PNG), else JPEG.
/** @param {HTMLCanvasElement} canvas */
async function encode(canvas) {
  for (const quality of QUALITIES) {
    let blob = await toBlob(canvas, 'image/webp', quality)
    if (blob?.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality)
    if (blob && blob.size <= MAX_BYTES) return blob
  }
  return null
}

// A refused token comes as HTTP 400 with statusCode "403", like a policy refusal, so its message is read first.
const SESSION_RE = /jwt|"exp" claim|token.*expired|invalid signature|compact jws/i
// The insert policy (which holds the quota) does not say which of its conditions failed; the trigger of migration
// 0031 names the limit.
const LIMIT_RE = /row-level security|picture limit/i

// Which message a failed upload gets: a key of the author copy's messages.
/** @param {{ name?: string, message?: string, status?: number, statusCode?: string }} error from supabase-js */
export function uploadReason({ name, message = '', status, statusCode }) {
  if (name === 'StorageUnknownError') return 'imageOffline' // no reply at all
  if (status === 401 || statusCode === '401' || statusCode === 'InvalidJWT' || SESSION_RE.test(message))
    return 'imageSession'
  return LIMIT_RE.test(message) ? 'imageLimit' : 'imageRefused'
}

// Adds a file under the author's own folder; files are never replaced. Resolves { data: src } or
// { error }, where `error.reason` is a key of the author copy's messages.
/** @param {Blob} file @param {string} userId */
export async function uploadImage(file, userId) {
  const canvas = await squarePicture(file)
  if (!canvas) return { error: { reason: 'imageType' } }
  const blob = await encode(canvas)
  if (!blob) return { error: { reason: 'imageTooBig' } }
  const src = `${userId}/${crypto.randomUUID()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(src, blob, { contentType: blob.type, cacheControl: CACHE_SECONDS })
  if (!error) return { data: src }
  console.error('picture upload failed', error)
  return { error: { reason: uploadReason(error) } }
}

/** @param {string} src an object name, as stored in `clue_bank.image` and `snapshot.image` */
export function imageUrl(src) {
  return supabase.storage.from(BUCKET).getPublicUrl(src).data.publicUrl
}

// The inverse of imageUrl: the object name, or null for any other address. The pattern is the one the database
// requires (migration 0021).
const NAME_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/

/** @param {string} url @returns {string | null} */
export function imageSrc(url) {
  const prefix = imageUrl('')
  if (typeof url !== 'string' || !url.startsWith(prefix)) return null
  const name = url.slice(prefix.length)
  return NAME_RE.test(name) ? name : null
}

// Reads a stored file and says what is wrong with it: a result of pictureProblem, or 'unchecked' when it cannot
// be read.
/** @param {string} src */
export async function checkImage(src) {
  try {
    const response = await fetch(imageUrl(src))
    if (!response.ok) return 'unchecked'
    return pictureProblem(new Uint8Array(await response.arrayBuffer()))
  } catch {
    return 'unchecked'
  }
}

// Whether there is no file under the name. Storage answers 400 (with "404" in the body) for a missing public
// file. Only that answer counts: offline, slow or failing storage says nothing about the file.
/** @param {string} src */
export async function isImageMissing(src) {
  try {
    const response = await fetch(imageUrl(src), { method: 'HEAD', signal: AbortSignal.timeout(EXISTS_TIMEOUT) })
    return response.status === 400 || response.status === 404
  } catch {
    return false
  }
}

// Moderators only (the delete policy of migration 0032). Storage answers success for a file the policy hides, so
// the count of removed files is compared. Resolves { error } or {}.
/** @param {string[]} names */
export async function removeImages(names) {
  const { data, error } = await supabase.storage.from(BUCKET).remove(names)
  if (error) return { error }
  if ((data?.length ?? 0) < names.length) return { error: new Error('some files were not deleted') }
  return {}
}
