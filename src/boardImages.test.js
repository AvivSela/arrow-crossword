// imageSrc (src/boardImages.js), the inverse of imageUrl: it decides which picture addresses in a file are ours.
// isImageMissing: which answers of Storage mean that there is no file.

import { strict as assert } from 'node:assert'
import { afterEach, describe, it, vi } from 'vitest'
import { imageSrc, imageUrl, isImageMissing } from './boardImages.js'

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

describe('isImageMissing', () => {
  afterEach(() => vi.unstubAllGlobals())

  const answers = (reply) => {
    const fetch = vi.fn(reply)
    vi.stubGlobal('fetch', fetch)
    return fetch
  }

  it('asks for the headers of the public file', async () => {
    const fetch = answers(async () => ({ status: 200 }))
    assert.equal(await isImageMissing(`${name}.webp`), false)
    assert.equal(fetch.mock.calls[0][0], imageUrl(`${name}.webp`))
    assert.equal(fetch.mock.calls[0][1].method, 'HEAD')
  })

  it('takes only "not found" as missing', async () => {
    for (const [status, missing] of [
      [400, true],
      [404, true],
      [403, false],
      [429, false],
      [500, false],
    ]) {
      answers(async () => ({ status }))
      assert.equal(await isImageMissing(`${name}.webp`), missing, String(status))
    }
  })

  it('does not call a file missing when the request fails', async () => {
    answers(async () => {
      throw new TypeError('offline')
    })
    assert.equal(await isImageMissing(`${name}.webp`), false)
  })
})
