// @ts-check
// The cell keys of a `flash` broadcast, which another player's browser sends.

const KEY = /^[0-9]{1,3},[0-9]{1,3}$/
/** @param {unknown} k */
export const isCellKey = (k) => typeof k === 'string' && KEY.test(k)
// A full 21x21 board.
const MOST = 441

/** @param {any} payload @returns {string[]} empty if the payload is not a list of cell keys */
export function flashKeys(payload) {
  const keys = payload?.keys
  const valid = Array.isArray(keys) && keys.length <= MOST && keys.every(isCellKey)
  return valid ? keys : []
}
