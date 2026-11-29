// Vite plugin: fills {{TOKENS}} from src/siteConfig.js at build time (and in the dev server) in
//   - index.html (title, meta, Open Graph, Twitter, JSON-LD),
//   - public/robots.txt, sitemap.xml and manifest.webmanifest (kept as templates; the rendered copy is what is served/emitted).
// Set the real values in src/siteConfig.js once; nothing else needs editing.
import fs from 'node:fs'
import path from 'node:path'
import * as site from '../src/siteConfig.js'

const TEMPLATES = ['robots.txt', 'sitemap.xml', 'manifest.webmanifest']
const isToken = (v) => /^\{\{.*\}\}$/.test(v)

const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const escXml = (s) => escHtml(s).replace(/'/g, '&apos;')
const escJson = (s) => JSON.stringify(s).slice(1, -1)
const identity = (s) => s
const escaperFor = (name) => (name.endsWith('.xml') ? escXml : name.endsWith('.webmanifest') ? escJson : identity)
const contentType = (name) =>
  name.endsWith('.xml')
    ? 'application/xml'
    : name.endsWith('.webmanifest')
      ? 'application/manifest+json'
      : 'text/plain; charset=utf-8'

function renderTokens(text, escape = identity, config = site) {
  return text.replace(/\{\{([A-Z_]+)\}\}/g, (whole, name) => (name in config ? escape(config[name]) : whole))
}

// schema.org WebSite + VideoGame (docs/homepage/seo.md). Only true facts; "free" is an [ASSUMPTION] from the owner.
function jsonLd(config = site) {
  const base = `https://${config.DOMAIN}/`
  return JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', '@id': `${base}#website`, url: base, name: config.GAME_NAME, inLanguage: 'he' },
        {
          '@type': 'VideoGame',
          '@id': `${base}#game`,
          name: config.GAME_NAME,
          alternateName: config.GAME_NAME_EN,
          description: 'תשבצי חצים בעברית לפתרון משותף בזמן אמת בדפדפן.',
          url: base,
          image: `${base}og-image.png`,
          inLanguage: 'he',
          genre: ['Puzzle', 'Word game'],
          gamePlatform: 'Web browser',
          applicationCategory: 'Game',
          operatingSystem: 'Any',
          playMode: ['SinglePlayer', 'CoOp', 'MultiPlayer'],
          numberOfPlayers: { '@type': 'QuantitativeValue', minValue: 1 },
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'ILS', availability: 'https://schema.org/InStock' },
        },
      ],
    },
    null,
    2
  ).replace(/</g, '\\u003c')
}

export default function siteMeta() {
  let publicDir = 'public'
  let outDir = 'dist'
  const read = (name) => fs.readFileSync(path.join(publicDir, name), 'utf8')
  const render = (name) => renderTokens(read(name), escaperFor(name))

  return {
    name: 'site-meta',
    configResolved(cfg) {
      publicDir = cfg.publicDir
      outDir = path.resolve(cfg.root, cfg.build.outDir)
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        renderTokens(
          html.replace(
            '<!--JSON_LD-->',
            `<script type="application/ld+json">
${jsonLd()}
</script>`
          ),
          escHtml
        ),
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = TEMPLATES.find((t) => req.url?.split('?')[0] === `/${t}`)
        if (!name) return next()
        res.setHeader('content-type', contentType(name))
        res.end(render(name))
      })
    },
    writeBundle() {
      for (const name of TEMPLATES) fs.writeFileSync(path.join(outDir, name), render(name))
      const left = Object.entries(site)
        .filter(([, v]) => isToken(v))
        .map(([k]) => k)
      if (left.length) this.warn(`siteConfig still has placeholder values: ${left.join(', ')}`)
    },
  }
}
