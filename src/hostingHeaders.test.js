import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

// The production project's origin; the CSP in public/_headers names this one only.
const PRODUCTION_SUPABASE = 'https://zkaqtoaduzjbbtnasvik.supabase.co'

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

  it('_headers sends them once for every path, and the asset rule replaces the cache header', () => {
    const rules = {}
    let path
    for (const line of read('public/_headers').split('\n')) {
      if (!line.trim() || line.trim().startsWith('#')) continue
      if (!line.startsWith(' ')) rules[(path = line.trim())] = []
      else rules[path].push(line.trim())
    }
    expect(Object.keys(rules)).toEqual(['/*', '/assets/*'])
    // The production project only (ADR 0049): a Supabase origin in place of the wildcard.
    const origin = PRODUCTION_SUPABASE
    const pinned = CSP.replaceAll('https://*.supabase.co', origin).replaceAll(
      'wss://*.supabase.co',
      origin.replace('https', 'wss')
    )
    expect(rules['/*']).toEqual([
      `Content-Security-Policy: ${pinned}`,
      ...Object.entries(HEADERS)
        .slice(1)
        .map(([name, value]) => `${name}: ${value}`),
      'Strict-Transport-Security: max-age=31536000',
    ])
    expect(rules['/assets/*']).toEqual(['! Cache-Control', 'Cache-Control: public, max-age=86400'])
    expect(pinned).not.toMatch(/\*/)
  })

  it('Workers serves the app for unknown paths without a redirect or 404 file', () => {
    const config = JSON.parse(
      read('wrangler.jsonc')
        .replace(/^\s*\/\/.*$/gm, '')
        .replace(/,(\s*[}\]])/g, '$1')
    )
    expect(config.assets.not_found_handling).toBe('single-page-application')
    expect(config.preview_urls).toBe(false)
    expect(existsSync(new URL('../public/_redirects', import.meta.url))).toBe(false)
    expect(existsSync(new URL('../public/404.html', import.meta.url))).toBe(false)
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
