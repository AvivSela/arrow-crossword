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

  it('nginx logs session ids as "-"', () => {
    const conf = read('nginx.conf')
    expect(conf).toMatch(/access_log \S+ redacted;/)
    const format = conf.match(/log_format redacted ([^;]*);/)[1]
    expect(format).not.toMatch(/\$(request|request_uri|uri|args|http_referer)\b/)
    // The map patterns, read as the regular expressions nginx makes of them.
    const patterns = [...conf.matchAll(/"~\*([^"]+)" "\$\{\w+\}-";/g)].map((m) => new RegExp(m[1], 'i'))
    const [uri, referer] = patterns
    expect('/b/b1/s/abc?x=1'.match(uri)[0]).toBe('/b/b1/s/')
    expect('https://example.com/B/b1/S/abc'.match(referer)[0]).toBe('https://example.com/B/b1/S/')
  })

  it('Vercel sends them for every path', () => {
    const { headers } = JSON.parse(read('vercel.json'))
    const all = headers.find((h) => h.source === '/(.*)').headers
    expect(Object.fromEntries(all.map((h) => [h.key, h.value]))).toEqual(HEADERS)
  })
})
