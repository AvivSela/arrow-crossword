# Asset checklist and image prompts

> **Status:** target. Part of the [homepage kit](README.md).

Paths are relative to the repo root. `public/` files are served as-is at the site root; `src/assets/` files go through Vite hashing. Palette hex values come from `src/styles/tokens.css`.

**Not needed:** app-store badges and a store app icon (browser-only). A home-screen icon is covered by the favicon set.

## Checklist

| File | Purpose | Dimensions | Format | Where used | Creator |
| --- | --- | --- | --- | --- | --- |
| `src/assets/brand/logo-mark.svg` | Symbol only (arrow-in-cell square) | 64x64 viewBox | SVG | header on small screens, footer | designer, or AI sketch then redraw as SVG |
| `src/assets/brand/logo-wordmark-light.svg` | Mark + Hebrew name, ink text for cream backgrounds | 240x64 viewBox | SVG | header | designer |
| `src/assets/brand/logo-wordmark-dark.svg` | Same, paper text for navy/ink backgrounds | 240x64 viewBox | SVG | final CTA band, footer | designer |
| `src/assets/brand/logo-wordmark-light.png` | Raster fallback for emails / press | 960x256 | PNG | press kit, not the page | export from SVG (you) |
| `src/assets/brand/logo-wordmark-dark.png` | Same, dark | 960x256 | PNG | press kit | export from SVG (you) |
| `public/favicon.svg` | Modern favicon; can switch colors via `prefers-color-scheme` | 32x32 viewBox | SVG | `<link rel="icon">` | you, from logo-mark |
| `public/favicon.ico` | Legacy fallback | 16, 32, 48 in one file | ICO | `<link rel="icon" sizes="48x48">` | export (realfavicongenerator.net or `sharp`) |
| `public/apple-touch-icon.png` | iOS home screen; opaque paper `#f6f0e2` background | 180x180 | PNG | `<link rel="apple-touch-icon">` | you |
| `public/icon-192.png` | Android / PWA | 192x192 | PNG | `manifest.webmanifest` | you |
| `public/icon-512.png` | Android / PWA | 512x512 | PNG | `manifest.webmanifest` | you |
| `public/icon-512-maskable.png` | Maskable variant, art inside the central 80% | 512x512 | PNG | `manifest.webmanifest` | you |
| `public/manifest.webmanifest` | Name, colors, icons (optional; only for "Add to home screen") | n/a | JSON | `<link rel="manifest">` | you (see technical.md) |
| `public/og-image.png` | Social share card (WhatsApp, Facebook, Telegram, LinkedIn); under 300 KB, text inside a centered 1000x500 safe area | 1200x630 | PNG or JPG | `og:image` | AI backdrop + you add logo/text in Figma |
| `public/og-image-en.png` | English variant, same layout | 1200x630 | PNG or JPG | `og:image` on `/en` later | same |
| `public/twitter-card.png` | Only if the OG crop looks wrong on X; otherwise reuse `og-image.png` | 1200x600 (2:1) | PNG | `twitter:image` | crop of OG |
| `src/assets/hero/hero-board.avif` + `.webp` + `.jpg` | Hero visual: tilted board with two player chips. Provide 1600x1200 and 800x600 via `srcset`; AVIF at 1600 under 120 KB | 1600x1200 (4:3) | AVIF, WebP, JPG fallback | hero | AI backdrop + real screenshot composited (you) |
| `src/assets/hero/hero-loop.mp4` + `.webm` | Optional muted loop, 6-8 s, under 1.5 MB | 1280x960, 30 fps | MP4 (H.264) + WebM (VP9) | hero (nice-to-have) | you (screen recording of two browsers) |
| `src/assets/hero/hero-poster.avif` | Video poster and LCP image | 1280x960 | AVIF | hero | you |
| `src/assets/shots/solve.avif` + `.webp` | Mid-solve board with a highlighted clue. Two files: phone 1080x1920 and desktop 1440x900 | see left | AVIF + WebP | gameplay strip | you (real app) |
| `src/assets/shots/together.avif` + `.webp` | Two player chips, cells filled by different people | same two sizes | AVIF + WebP | gameplay strip | you (two browsers) |
| `src/assets/shots/pencil-check.avif` + `.webp` | Pencil letters and a Check result | same two sizes | AVIF + WebP | gameplay strip, features | you |
| `src/assets/shots/solved.avif` + `.webp` | Solved overlay | same two sizes | AVIF + WebP | gameplay strip, final CTA | you |
| `src/assets/explainer/arrow-grid.svg` | Annotated 5x5 mini-grid: clue cell, arrow, answer path bending | 600x600 viewBox | SVG, hand-built (reuse `Grid`/`Arrow` styles) | "what is an arrow crossword" | you or dev, **not AI** (letters must be correct) |
| `src/assets/icons/together.svg` | Feature icon: two cursors/people on one grid | 48x48 viewBox, 2 px ink stroke, one accent fill | SVG | features | designer, or AI then vectorize |
| `src/assets/icons/link.svg` | Feature icon: share link | 48x48 | SVG | features | same |
| `src/assets/icons/no-signup.svg` | Feature icon: open door | 48x48 | SVG | features | same |
| `src/assets/icons/pencil.svg` | Feature icon: pencil | 48x48 | SVG | features | same |
| `src/assets/icons/check.svg` | Feature icon: check mark in a cell | 48x48 | SVG | features | same |
| `src/assets/icons/phone.svg` | Feature icon: phone with a small grid | 48x48 | SVG | features | same |
| `src/assets/bg/paper-grain.webp` | Subtle tileable paper texture (optional; flat `--paper` also works) | 512x512, under 40 KB | WebP | page background | AI or free texture |
| `src/assets/bg/grid-pattern.svg` | Faint grid lines for section dividers (or a CSS gradient) | 120x120 tile | SVG | hero and CTA backgrounds | you |
| Press kit zip | Logos + 3 screenshots + one-paragraph description | n/a | ZIP | `/press` (later) | you |
| Sound / music | **None.** A quiet puzzle page should not autoplay audio. | n/a | n/a | n/a | n/a |

Screenshot rules: real published board with real Hebrew clues, 100% browser zoom, no dev tools. For two-player shots open two browsers (the two-browser rule in `docs/architecture/authoring-area.md`). The random session names are safe to show. Export at 2x the display size, then compress.

## AI image prompts

Use AI only for backdrops, mood art and icon *sketches*. **Never let AI render crossword letters or UI**: generated Hebrew is unreliable and RTL gets garbled. Composite real screenshots and real text on top.

Style anchors shared by all prompts: flat vector-print look, thick ink outlines `#1b1b1f`, hard offset shadows, cream paper `#f6f0e2`, accents tomato `#e8452c`, teal `#1f9e94`, sunshine `#f7c531`, navy `#1e2a5a`, sky `#5ba8e0`, pink `#f28fb0`.

**Shared negative prompt:** `text, letters, words, Hebrew, Arabic, English, watermark, signature, logo, photorealistic, 3d render, gradient mesh, glossy, neon, dark background, blurry, extra fingers, distorted hands, clutter, blurred drop shadows, stock-photo look`

| Asset | Prompt | Aspect | Notes |
| --- | --- | --- | --- |
| Hero backdrop (`hero-board`) | `Overhead flat illustration of a cream-colored table with a blank square puzzle board tilted 4 degrees at center (leave the board area plain, it will be replaced), two hands from opposite sides holding colored pencils, one tomato red and one teal, a coffee cup and a folded newspaper at the edges, thick ink outlines, hard offset shadows, retro weekend-newspaper supplement style, warm cozy mood, generous empty space in the center` | 4:3 (1600x1200) | Keep the center empty; paste a real screenshot there |
| OG image backdrop | `Wide banner, cream paper background with a subtle faint grid, a large tilted tomato-red rectangle on the right side as an empty title block with hard navy offset shadow, scattered small sunshine-yellow and teal square tiles with thick ink outlines, retro newspaper puzzle supplement style, flat vector, lots of empty space in the center-left` | 1.91:1 (1200x630) | Add Hebrew name and logo in Figma; RTL means the logo sits on the right |
| Grid pattern | `Seamless tile, thin ink grid lines on cream paper, a few cells filled solid ink like crossword blocks, very low contrast, flat vector` | 1:1 (1024, downscale) | SVG/CSS is usually better |
| Paper grain | `Seamless tileable subtle cream paper texture with fine fibers, very low contrast, color #f6f0e2` | 1:1 (1024, downscale to 512) | Check that it tiles |
| Feature icon sketches (6) | `Single icon, [SUBJECT], bold 2px ink outline, one flat accent fill ([COLOR]), centered on plain cream background, simple geometric shapes, 48 px grid, no text`. Subjects: two cursors sharing a grid (teal); a chain link (sky); an open door (sunshine); a pencil (pencil gray `#7e8f8c`); a check mark in a square (teal); a phone showing a small grid (pink) | 1:1 | Vectorize afterwards; keep one stroke width across all six |
| Logo exploration | `Logo mark, a rounded square crossword cell with a bold bent arrow inside pointing left and down, thick ink outline, tomato red fill, hard navy offset shadow, flat vector, centered on cream background, no text` | 1:1 | Exploration only; redraw final as clean SVG. Arrow bends left (RTL) |
| Empty / error spot art | `Small flat illustration of a crossword cell holding a pencil shaped like a question mark, thick ink outline, cream background, teal accent, friendly` | 1:1 (512) | Optional, for 404 and "no boards yet" |

Tips: generate 8 variants per prompt and pick one; keep each winning prompt, seed and model in a note so it can be reproduced; check the tool's commercial-use terms before shipping.
