# 0024. Screen states are tested as components, starting with /admin

> **Status:** accepted.

- **Context:** Anything that showed on screen needed an end-to-end test, at about a second each on CI. A pilot moved 10 of the 22 `/admin` tests to Vitest with jsdom and Testing Library; they run in about 2 s including startup.
- **Decision:** New screen states on the admin and author pages get component tests (`*.test.jsx`, Supabase mocked). End-to-end keeps the main flows and whatever needs a real browser or the real request: layout, accessibility, focus that depends on the browser, page reloads, response headers. Existing specs are not converted in bulk.
- **Consequences:** Faster feedback while working on those pages; only a small CI saving. There is a second way of stubbing Supabase, which can drift from what the server sends. jsdom has no layout, so a component test cannot show that something is visible or fits.
