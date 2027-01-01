// @ts-check
// The tab a key moves to, in a row of `count` tabs laid out in direction `dir`: arrows follow what is on screen
// and wrap, Home and End go to the ends. null for any other key.
/** @param {string} key @param {number} index @param {number} count @param {string} dir */
export function tabAfterKey(key, index, count, dir) {
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return null
  const forward = (key === 'ArrowRight') === (dir === 'ltr')
  return (index + (forward ? 1 : count - 1)) % count
}
