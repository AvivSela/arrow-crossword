# SEO and metadata

> **Status:** target. Part of the [homepage kit](README.md).

Because the app is a client-rendered SPA, crawlers and link-preview bots (WhatsApp, Facebook, Telegram) read only the static `index.html`. Put every tag below in `index.html`, not in React (open item 4 in the README). Replace `{{DOMAIN}}` and the name tokens first.

## Tags for `index.html` `<head>`

Change `<html lang="en">` to `<html lang="he" dir="rtl">`: the app is Hebrew and the current `lang="en"` is wrong for screen readers and search engines.

```html
<title>{{GAME_NAME}} – תשבצי חצים בעברית לפתרון משותף</title>
<meta
  name="description"
  content="פותרים תשבצי חצים בעברית ביחד, בזמן אמת. ההגדרות בתוך הרשת, חץ מראה לאן התשובה ממשיכה, ושולחים קישור לחברים. בלי הרשמה."
/>
<link rel="canonical" href="https://{{DOMAIN}}/" />
<meta name="theme-color" content="#f6f0e2" />
<meta name="color-scheme" content="light" />

<!-- Open Graph -->
<meta property="og:type" content="website" />
<meta property="og:site_name" content="{{GAME_NAME}}" />
<meta property="og:locale" content="he_IL" />
<meta property="og:title" content="{{GAME_NAME}} – פותרים תשבץ. ביחד." />
<meta
  property="og:description"
  content="תשבצי חצים בעברית: ההגדרה בתוך המשבצת, החץ מראה את הדרך, וקישור אחד מזמין את כולם."
/>
<meta property="og:url" content="https://{{DOMAIN}}/" />
<meta property="og:image" content="https://{{DOMAIN}}/og-image.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="לוח תשבץ חצים בעברית עם שני שחקנים" />

<!-- Twitter / X -->
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="{{GAME_NAME}} – פותרים תשבץ. ביחד." />
<meta
  name="twitter:description"
  content="תשבצי חצים בעברית לפתרון משותף בזמן אמת. בלי הרשמה."
/>
<meta name="twitter:image" content="https://{{DOMAIN}}/og-image.png" />

<!-- Icons -->
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="icon" href="/favicon.ico" sizes="48x48" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<link rel="manifest" href="/manifest.webmanifest" />
```

Length guide: title up to about 60 characters, description 120-155. Absolute URLs are required for `og:image`. After deploying, force a re-scrape: Facebook Sharing Debugger (also refreshes WhatsApp), and test a real WhatsApp message since that is the main channel.

Do not add `og:locale:alternate` or `hreflang` until an `/en` page exists. When it does: `<link rel="alternate" hreflang="he" href="https://{{DOMAIN}}/">`, the same for `en` and `x-default`.

## schema.org markup

`VideoGame` fits a playable browser game; add `WebSite` for the name. Only fields that are true are included: no `aggregateRating` (no reviews exist) and no price claims beyond the **[ASSUMPTION]** that it is free. Put it in `index.html` just before `</head>`.

```html
<script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": "https://{{DOMAIN}}/#website",
        "url": "https://{{DOMAIN}}/",
        "name": "{{GAME_NAME}}",
        "inLanguage": "he"
      },
      {
        "@type": "VideoGame",
        "@id": "https://{{DOMAIN}}/#game",
        "name": "{{GAME_NAME}}",
        "alternateName": "{{GAME_NAME_EN}}",
        "description": "תשבצי חצים בעברית לפתרון משותף בזמן אמת בדפדפן.",
        "url": "https://{{DOMAIN}}/",
        "image": "https://{{DOMAIN}}/og-image.png",
        "inLanguage": "he",
        "genre": ["Puzzle", "Word game"],
        "gamePlatform": "Web browser",
        "applicationCategory": "Game",
        "operatingSystem": "Any",
        "playMode": ["SinglePlayer", "CoOp", "MultiPlayer"],
        "numberOfPlayers": { "@type": "QuantitativeValue", "minValue": 1 },
        "offers": {
          "@type": "Offer",
          "price": "0",
          "priceCurrency": "ILS",
          "availability": "https://schema.org/InStock"
        }
      }
    ]
  }
</script>
```

`playMode` accepts `SinglePlayer`, `MultiPlayer`, `CoOp`. If it turns out the game is not free, drop `offers`. Add an `FAQPage` block only if the FAQ text on the page matches it word for word; Google ignores mismatches.

## `public/robots.txt` and `public/sitemap.xml`

Both files already exist in `public/` with `{{DOMAIN}}` still in them. What they decide:

| Path | Crawl? | Why |
| --- | --- | --- |
| `/` | yes | the homepage |
| `/privacy`, `/terms`, `/storage`, `/accessibility`, `/contact` | yes | trust pages, listed in the sitemap |
| `/b/:boardId` | allowed, not in the sitemap | individual boards are dynamic (the SPA would need prerendering to be useful); revisit when SEO per board matters |
| `/b/:boardId/s/:sessionId` | **disallowed** | private-ish shared sessions; must not be indexed |
| `/me`, `/me/boards`, `/me/clues` | **disallowed** | the signed-in visitor's own area |
| `/author/:boardId` (and the `/author` redirects) | **disallowed** | auth-guarded editor |

Notes: `Disallow` hides URLs from crawlers but is not access control; sessions rely on unguessable ids, which is the app's existing design. The sitemap lists `lastmod` dates; update them when the page changes. Vite copies `public/` unchanged to `dist/`, and the host must serve `robots.txt` and `sitemap.xml` with HTTP 200 (check the SPA fallback does not return `index.html` for them).

## Keywords (Hebrew)

Primary: תשבץ חצים, תשבצים אונליין, תשבץ חצים אונליין. Secondary: תשבץ משותף, תשבץ עם חברים, תשבצים בעברית, פתרון תשבץ ביחד. Use them naturally in the H1/H2s and FAQ questions, not in a keyword list. **[ASSUMPTION]** search volumes are unverified; check Google Search Console after launch and adjust.

## Post-launch checklist

| Task | Where |
| --- | --- |
| Verify the property and submit `sitemap.xml` | Google Search Console |
| Check mobile usability and Core Web Vitals | Search Console, PageSpeed Insights |
| Test link previews | WhatsApp, Telegram, Facebook Sharing Debugger, LinkedIn Post Inspector |
| Validate JSON-LD | validator.schema.org and Google Rich Results Test |
