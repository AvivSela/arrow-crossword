// @ts-check
// Section colour per board. There is no column yet; a future `board.section`
// is read here, otherwise the board id picks one. Sunshine and tomato stay out
// of the hash pool because the grid uses them for the active word and the cursor.
const DARK = { ink: 'var(--paper-light)', shadow: '3px 3px 0 var(--navy)' }
const LIGHT = { ink: 'var(--ink)', shadow: 'none' }

const SECTIONS = {
  teal: { color: 'var(--teal)', ...DARK },
  sky: { color: 'var(--sky)', ...LIGHT },
  pink: { color: 'var(--pink)', ...LIGHT },
  tomato: { color: 'var(--tomato)', ...DARK },
  sunshine: { color: 'var(--sunshine)', ...LIGHT },
}
/** @type {(keyof typeof SECTIONS)[]} */
const POOL = ['teal', 'sky', 'pink']

/** @param {{ id: string, section?: string }} board */
export function sectionFor(board) {
  let name = /** @type {keyof typeof SECTIONS} */ (board.section)
  if (!Object.hasOwn(SECTIONS, name)) {
    let h = 0
    for (const ch of String(board.id)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0
    name = POOL[h % POOL.length]
  }
  return { name, ...SECTIONS[name] }
}
