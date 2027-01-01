// @ts-check
// Fill these in once. The landing and legal pages read them at runtime; index.html, robots.txt
// and sitemap.xml get them at build time (scripts/siteMetaPlugin.js, wired in vite.config.js).
// Until then the literal {{TOKENS}} stay visible, and the build warns about them.
export const GAME_NAME = '{{GAME_NAME}}' // Hebrew name
export const GAME_NAME_EN = '{{GAME_NAME_EN}}'
export const DOMAIN = '{{DOMAIN}}' // no scheme, e.g. example.com
export const CONTACT_EMAIL = '{{CONTACT_EMAIL}}'
export const OPERATOR_NAME = '{{OPERATOR_NAME}}' // legal name of whoever runs the service
export const OPERATOR_ADDRESS = '{{OPERATOR_ADDRESS}}'

// The board the home page's two buttons open: the id of a listed Hebrew board, other than the demo's board-4.
// Empty, or not listed, means the first board /play lists.
export const FEATURED_BOARD_ID = ''

// Sections of the home page. The gift section also needs the number its button writes to: digits only, in
// international format (9725XXXXXXXX). Once set, the number is public in the repo and in the built site.
export const SHOW_PLAYER_COLORS = true
export const SHOW_GIFT = false
export const WHATSAPP_NUMBER = ''
