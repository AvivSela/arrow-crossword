import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

// The CSP in public/_headers names the production project only (ADR 0049).
const SUPABASE = 'zkaqtoaduzjbbtnasvik.supabase.co'

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  `img-src 'self' data: https://${SUPABASE}`,
  "font-src 'self'",
  `connect-src 'self' https://${SUPABASE} wss://${SUPABASE}`,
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
  it('_headers sends them once for every path, and the asset rule replaces the cache header', () => {
    const rules = {}
    let path
    for (const line of read('public/_headers').split('\n')) {
      if (!line.trim() || line.trim().startsWith('#')) continue
      if (!line.startsWith(' ')) rules[(path = line.trim())] = []
      else rules[path].push(line.trim())
    }
    expect(Object.keys(rules)).toEqual(['/*', '/assets/*'])
    expect(rules['/*']).toEqual([
      ...Object.entries(HEADERS).map(([name, value]) => `${name}: ${value}`),
      'Strict-Transport-Security: max-age=31536000',
    ])
    expect(rules['/assets/*']).toEqual(['! Cache-Control', 'Cache-Control: public, max-age=86400'])
    expect(CSP).not.toMatch(/\*/)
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
