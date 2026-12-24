// imageSrc (src/boardImages.js), the inverse of imageUrl: it decides which picture addresses in a file are ours.

import { strict as assert } from 'node:assert'
import { describe, it, vi } from 'vitest'
import { imageSrc, imageUrl } from './boardImages.js'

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
