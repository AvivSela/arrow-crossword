// src/boardImages.js: imageSrc, the inverse of imageUrl (which picture addresses in a file are ours), and
// uploadReason (what a failed upload is told).

import { strict as assert } from 'node:assert'
import { describe, it, vi } from 'vitest'
import { imageSrc, imageUrl, uploadReason } from './boardImages.js'

vi.mock('./supabaseClient', () => ({
  supabase: {
    storage: {
      from: (bucket) => ({
        getPublicUrl: (path) => ({
          data: { publicUrl: `https://proj.supabase.test/storage/v1/object/public/${bucket}/${path}` },
        }),
      }),
    },
  },
}))

const name = `${'0a'.repeat(18)}/${'1b'.repeat(18)}`

describe('imageSrc', () => {
  it('reads back a .webp and a .jpg name from our bucket', () => {
    for (const src of [`${name}.webp`, `${name}.jpg`]) assert.equal(imageSrc(imageUrl(src)), src)
  })

  it('refuses other hosts, buckets and names', () => {
    const url = imageUrl(`${name}.webp`)
    for (const bad of [
      url.replace('proj.', 'other.'),
      url.replace('board-images', 'avatars'),
      imageUrl('u/pic.webp'),
      imageUrl(`${name}.png`),
      imageUrl(`${name}.webp?x=1`),
      imageUrl(`x/${name}.webp`),
      `${name}.webp`,
      '',
      undefined,
    ]) {
      assert.equal(imageSrc(bad), null, String(bad))
    }
  })
})

describe('uploadReason', () => {
  const refused = (message, statusCode = '403', status = 400) => ({
    name: 'StorageApiError',
    message,
    status,
    statusCode,
  })

  it.each([
    ['imageOffline', { name: 'StorageUnknownError', message: 'Failed to fetch' }],
    ['imageSession', refused('jwt expired')],
    ['imageSession', refused('"exp" claim timestamp check failed')],
    ['imageSession', refused('token expired')],
    ['imageSession', refused('Unauthorized', '401', 401)],
    ['imageSession', refused('The token is not valid', 'InvalidJWT')],
    ['imageLimit', refused('new row violates row-level security policy')],
    ['imageLimit', refused('picture limit reached (200)', '500', 500)],
    ['imageRefused', refused('The object exceeded the maximum allowed size', '413')],
    ['imageRefused', refused('mime type image/png is not supported', '415')],
    ['imageRefused', refused('Internal Server Error', '500', 500)],
  ])('says %s for %o', (reason, error) => {
    assert.equal(uploadReason(error), reason)
  })
})
