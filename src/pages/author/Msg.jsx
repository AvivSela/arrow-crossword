// @ts-check
import { useAuthorCopy } from './authorCopy'

/** @typedef {keyof import('../../types.js').AuthorCopy['messages']} Key */

/** @typedef {{ key?: string, clues?: number[], raw?: string }} Message */

// A message descriptor (see messages.js) as text.
/** @param {{ m: Message }} props */
export default function Msg({ m }) {
  const a = useAuthorCopy()
  // Keys are set as plain strings; only the publish refusals, functions, come with `clues`.
  if (m.clues) return /** @type {(clues: number[]) => string} */ (a.messages[/** @type {Key} */ (m.key)])(m.clues)
  if (m.key) return /** @type {string} */ (a.messages[/** @type {Key} */ (m.key)])
  return (
    <bdi dir="ltr" lang="en">
      {m.raw}
    </bdi>
  )
}
