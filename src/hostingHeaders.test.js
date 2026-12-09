import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

const HEADERS = {
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
}

describe('security headers', () => {
  it('nginx sends them from the server and from every location with its own add_header', () => {
    const conf = read('nginx.conf').replace(/#.*/g, '')
    const locations = [...conf.matchAll(/location[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/g)].map((m) => m[0])
    const server = locations.reduce((rest, block) => rest.replace(block, ''), conf)
    for (const block of [server, ...locations.filter((l) => l.includes('add_header'))])
      for (const [name, value] of Object.entries(HEADERS))
        expect(block).toMatch(new RegExp(`add_header ${name} "?${value}"? always;`))
  })

  it('Vercel sends them for every path', () => {
    const { headers } = JSON.parse(read('vercel.json'))
    const all = headers.find((h) => h.source === '/(.*)').headers
    expect(Object.fromEntries(all.map((h) => [h.key, h.value]))).toEqual(HEADERS)
  })
})
