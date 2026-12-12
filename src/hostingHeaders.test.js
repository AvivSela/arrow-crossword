import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data: https://*.supabase.co",
  "font-src 'self'",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ')

const HEADERS = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
}

describe('security headers', () => {
  it('nginx sends them from the server and from every location with its own add_header', () => {
    const conf = read('nginx.conf').replace(/#.*/g, '')
    const locations = [...conf.matchAll(/^\s*location\s[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/gm)].map((m) => m[0])
    const server = locations.reduce((rest, block) => rest.replace(block, ''), conf)
    for (const block of [server, ...locations.filter((l) => l.includes('add_header'))])
      for (const [name, value] of Object.entries(HEADERS))
        expect(block).toMatch(new RegExp(`add_header ${name} "?${escapeRe(value)}"? always;`))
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
    expect(Object.fromEntries(all.map((h) => [h.key, h.value]))).toEqual({
      ...HEADERS,
      // The container serves plain HTTP behind a TLS proxy, which sets HSTS there (ADR 0037).
      'Strict-Transport-Security': 'max-age=31536000',
    })
  })

  it('the CSP lets no script or style element run inline, and the page has none', () => {
    expect(CSP).not.toMatch(/unsafe-eval/)
    expect(CSP).not.toMatch(/(script|style)-src [^;]*unsafe-inline/)
    const html = read('index.html')
    expect(html).not.toMatch(/<style/)
    const scripts = [...html.matchAll(/<script([^>]*)>/g)].map((m) => m[1])
    for (const attrs of scripts) expect(attrs).toMatch(/src=|type="application\/ld\+json"/)
  })
})
