# Technical files, performance and accessibility

> **Status:** target. Part of the [homepage kit](README.md).

## Folder structure

The homepage lives inside the existing Vite app (no second project). Only new paths are shown.

```
public/
  favicon.svg  favicon.ico  apple-touch-icon.png
  icon-192.png  icon-512.png  icon-512-maskable.png
  manifest.webmanifest
  og-image.png
  robots.txt  sitemap.xml            (already created)
  fonts/                             (self-hosted woff2, see legal.md)
src/
  assets/
    brand/  hero/  shots/  explainer/  icons/  bg/
  pages/
    LandingPage.jsx                  (sections composed in order)
    PrivacyPage.jsx  TermsPage.jsx  ContactPage.jsx
  landing/                           (section components, one per section)
    Hero.jsx  Explainer.jsx  Features.jsx  HowToPlay.jsx
    Gameplay.jsx  BoardPicker.jsx  Faq.jsx  FinalCta.jsx  SiteFooter.jsx
  styles/
    tokens.css                       (exists: palette and shadows, do not duplicate)
    landing.css                      (new, below)
  copy/
    he.js  en.js                     (the copy deck as plain objects, keyed as in copy-deck.md)
e2e/
  landing.spec.js
```

`BoardPicker` and `HomePage.jsx` share `landing/BoardList.jsx` (and through it the Supabase query). Route plan (open item 3 in the README): `/` becomes `LandingPage`, the old list moves to `/play`. Lazy-load the legal pages with `lazy()` like `AuthorRoutes`, so the landing chunk stays small and the solver bundle is untouched.

## Naming conventions

| Thing | Rule | Example |
| --- | --- | --- |
| Asset files | `kebab-case`, noun first, variant last, no spaces, ASCII only | `logo-wordmark-dark.svg`, `shot-solve-phone.avif` |
| Sized raster variants | width suffix | `hero-board-800.avif`, `hero-board-1600.avif` |
| React components | `PascalCase.jsx`, one per section | `HowToPlay.jsx` |
| CSS classes | `lp-` prefix to avoid clashing with solver `sv-` styles | `lp-hero`, `lp-card` |
| Copy keys | dot path as in copy-deck.md | `f.together.title` |
| Hebrew text in files | UTF-8, no escapes; keep `dir="rtl"` on the root | |

Run `npm run format` before committing (Prettier ignores `*.md`). New components must pass `npm run quality`; `knip` will flag unused assets-exporting modules.

## Starter `index.html`

Replaces the current file. The head tags come from [seo.md](seo.md); only the structural parts are shown here. Fonts are already self-hosted through `@font-face` rules in `src/styles/fonts.css` (ADR 0006, 0013), so skip the `@font-face` blocks and font preloads below and the `public/fonts/` folder; they are kept only as an alternative.

```html
<!doctype html>
<html lang="he" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <!-- title, description, canonical, OG, Twitter, icons, JSON-LD: see seo.md -->
    <link rel="preload" href="/fonts/heebo-400.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/fonts/suez-one-400.woff2" as="font" type="font/woff2" crossorigin />
  </head>
  <body>
    <a class="skip-link" href="#main">דלגו לתוכן</a>
    <div id="root"></div>
    <noscript>האתר דורש JavaScript כדי להציג את התשבץ.</noscript>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```

## Starter `src/styles/landing.css`

Reuses the tokens already in `src/styles/tokens.css` (`--paper`, `--ink`, `--tomato`, `--teal`, `--sunshine`, `--navy`, `--shadow`). Only landing-specific tokens are added.

```css
@font-face {
  font-family: 'Heebo';
  src: url('/fonts/heebo-400.woff2') format('woff2');
  font-weight: 400;
  font-display: swap;
}
@font-face {
  font-family: 'Suez One';
  src: url('/fonts/suez-one-400.woff2') format('woff2');
  font-weight: 400;
  font-display: swap;
}
@font-face {
  font-family: 'Frank Ruhl Libre';
  src: url('/fonts/frank-ruhl-libre-700.woff2') format('woff2');
  font-weight: 700;
  font-display: swap;
}

:root {
  --font-ui: 'Heebo', system-ui, sans-serif;
  --font-display: 'Suez One', serif;
  --font-text: 'Frank Ruhl Libre', serif;

  --lp-max: 1100px;
  --lp-gutter: clamp(16px, 4vw, 32px);
  --lp-section-gap: clamp(56px, 9vw, 112px);
  --lp-radius: 0; /* the brand is square with hard shadows */
  --lp-border: 2px solid var(--ink);
  --lp-cta-bg: var(--tomato);
  --lp-cta-ink: var(--paper-light);
  --lp-focus: 3px solid var(--navy);
}

html {
  scroll-behavior: smooth;
}
@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
  * {
    animation: none !important;
    transition: none !important;
  }
}

body {
  margin: 0;
  background: var(--paper);
  color: var(--ink);
  font-family: var(--font-ui);
  line-height: 1.6;
}

.skip-link {
  position: absolute;
  inset-inline-start: 8px;
  top: -48px;
  background: var(--paper-light);
  padding: 8px 12px;
  border: var(--lp-border);
  z-index: 10;
}
.skip-link:focus {
  top: 8px;
}

.lp-section {
  max-width: var(--lp-max);
  margin-inline: auto;
  padding: var(--lp-section-gap) var(--lp-gutter) 0;
}
.lp-title {
  font-family: var(--font-display);
  font-weight: 400;
  font-size: clamp(34px, 6.5vw, 64px);
  line-height: 1.1;
}
.lp-title--block {
  display: inline-block;
  color: var(--paper-light);
  background: var(--tomato);
  padding: 4px 22px 8px;
  transform: rotate(-1.5deg);
  text-shadow: 3px 3px 0 var(--navy);
  box-shadow: var(--shadow-lg);
}

.lp-cta {
  display: inline-flex;
  align-items: center;
  min-height: 48px;
  padding: 10px 28px;
  font: 700 18px var(--font-ui);
  color: var(--lp-cta-ink);
  background: var(--lp-cta-bg);
  border: var(--lp-border);
  box-shadow: var(--shadow);
  text-decoration: none;
}
.lp-cta:hover {
  transform: translate(-1px, -1px);
  box-shadow: 6px 6px 0 var(--ink);
}
.lp-cta:active {
  transform: translate(2px, 2px);
  box-shadow: var(--shadow-sm);
}
.lp-cta--ghost {
  background: var(--paper-light);
  color: var(--ink);
}

:focus-visible {
  outline: var(--lp-focus);
  outline-offset: 3px;
}

.lp-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 20px;
}
.lp-card {
  background: var(--paper-light);
  border: var(--lp-border);
  box-shadow: var(--shadow);
  padding: 20px;
}
```

Notes: contrast of `--paper-light` on `--tomato` is about 3.7:1, which passes only for large text (18 px bold counts); for smaller button text use `--tomato-deep` (`#b8321c`, about 5.6:1). Verify with a contrast checker before shipping.

## `public/manifest.webmanifest` (optional)

```json
{
  "name": "{{GAME_NAME}}",
  "short_name": "{{GAME_NAME}}",
  "lang": "he",
  "dir": "rtl",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#f6f0e2",
  "theme_color": "#f6f0e2",
  "icons": [
    { "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "/icon-512-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

No service worker is proposed; adding offline support for a realtime game is out of scope.

## Performance targets

| Metric / item | Target |
| --- | --- |
| LCP (mobile, 4G) | under 2.5 s; the LCP element is the hero image |
| CLS | under 0.1: give every `<img>` explicit `width`/`height` |
| INP | under 200 ms |
| Landing JS (gzip) | under 100 KB, excluding the shared React/router chunk; the solver and author code must not load on `/` |
| Total page weight at first load | under 600 KB, excluding below-the-fold images |
| Hero image | AVIF under 120 KB at 1600 px, WebP and JPG fallbacks, `fetchpriority="high"`, never lazy |
| Other images | `loading="lazy"` and `decoding="async"`; screenshots under 90 KB each (AVIF), served through `srcset` at 480/960/1440 px |
| Hero video (if added) | under 1.5 MB, `muted loop playsinline`, `preload="none"`, poster shown first, not loaded on `prefers-reduced-motion` or data-saver |
| SVG | run through SVGO; icons under 2 KB each |
| Fonts | woff2 only, subset to Hebrew + Latin, 3 files at most (about 25 KB each); `font-display: swap`; preload only the two used above the fold |
| OG image | under 300 KB |
| Caching | hashed assets: `Cache-Control: public, max-age=31536000, immutable`; `index.html`: `no-cache` |
| Lighthouse (mobile) | Performance 90+, Accessibility 100, Best practices 100, SEO 100 |

Image pipeline: `sharp` or `squoosh-cli` in a one-off script under `scripts/` (not part of the app build); keep originals outside the repo or in a git-ignored folder to avoid bloating history.

## Accessibility checklist

| Check | How to verify |
| --- | --- |
| `<html lang="he" dir="rtl">` set | view source |
| One `<h1>` (the hero title), headings in order | axe or the browser outline |
| Landmarks: `header`, `nav`, `main id="main"`, `footer`; skip link works | keyboard |
| Every interactive element reachable and operable by keyboard, visible focus ring | tab through the page |
| Tap targets at least 44x44 px (CTA 48 px high) | mobile emulation |
| Text contrast at least 4.5:1 (3:1 for large text and UI borders); verified pairs listed in a comment | contrast checker |
| Color is never the only signal (arrows and labels accompany color) | review |
| All meaningful images have Hebrew `alt` as in the copy deck; decorative ones `alt=""` | lint rule `jsx-a11y` if added, or manual |
| Explainer diagram has a text description | `alt` or adjacent text |
| FAQ uses native `<details>/<summary>` or a button with `aria-expanded` | screen reader |
| `prefers-reduced-motion` stops tilt animations, smooth scroll and video | OS setting |
| Zoom to 200% and 400% without horizontal scroll; layout from 320 px | browser |
| Mixed Hebrew/English/number text keeps order (use `dir="ltr"` or `<bdi>` around emails, URLs, `5×5`) | visual check |
| Forms (none at launch) would need labels and error text | n/a |
| Video, if any, has no autoplaying sound and a pause control | review |
| Screen-reader pass with NVDA (Windows) or VoiceOver (iOS) in Hebrew | manual, 20 min |
| Accessibility statement page with a named coordinator and contact (Israeli requirement for most sites) | footer link; tracked in legal.md |

Automate what you can: add `@axe-core/playwright` to `e2e/landing.spec.js` to fail on serious violations, and run Lighthouse CI in a manual check before launch. The stubbed-Supabase approach used in `e2e/` works here too, since the landing page's only network call is the board list.
