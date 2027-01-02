// @ts-check
// Errors and notices are kept in state as { key } into copy.messages, so they follow a language switch,
// or as { raw } text from the server. <Msg> renders either.

import { isBoardLimit, UNIQUE_VIOLATION, CHECK_VIOLATION } from '../../supabaseErrors'

// error.reason is a key of copy.messages, set by clueBankRules.js, clueBank.js and the picture upload.
/** @typedef {import('../../types.js').AppError} AppError */

/** @param {AppError} error */
export const toMessage = (error) =>
  error.reason
    ? { key: error.reason }
    : error.code === UNIQUE_VIOLATION
      ? { key: 'clueDuplicate' }
      : { raw: error.message }

// What a refused draft save shows after "Save rejected": nothing for a database constraint (its text is English
// and internal), the server's text otherwise.
/** @param {AppError} error */
export const saveRejectedDetail = (error) => (error.code === CHECK_VIOLATION ? null : { raw: error.message })

// The server refused to publish ("invalid board: <rule>: p1 ...; ..."). Its text is English, with ids and
// zero-based cells, so only the rule's kind and the clue numbers are kept: the server's p<n> is the editor's clue n.
/** @param {AppError} error */
export const publishMessage = (error) =>
  error.message?.startsWith('invalid board: ')
    ? {
        key: error.message.startsWith('invalid board: picture-missing: ') ? 'publishPictureGone' : 'publishInvalid',
        clues: clueNumbers(error.message),
      }
    : error.message?.includes('a clue was not found in your clue bank')
      ? { key: 'publishClueGone' }
      : toMessage(error)

/** @param {string} text */
const clueNumbers = (text) =>
  [...new Set(Array.from(text.matchAll(/\bp(\d+)\b/g), ([, n]) => Number(n)))].sort((a, b) => a - b)

/** @param {AppError} error */
export const insertMessage = (error) => (isBoardLimit(error) ? { key: 'boardLimit' } : toMessage(error))
