// Errors and notices are kept in state as { key } into copy.messages, so they follow a language switch,
// or as { raw } text from the server. <Msg> renders either.

import { isBoardLimit, UNIQUE_VIOLATION, CHECK_VIOLATION } from '../../supabaseErrors'

// error.reason comes from the clue rules (clueBankRules.js).
export const toMessage = (error) =>
  error.reason
    ? { key: error.reason }
    : error.code === UNIQUE_VIOLATION
      ? { key: 'clueDuplicate' }
      : { raw: error.message }

// What a refused draft save shows after "Save rejected": nothing for a database constraint (its text is English
// and internal), the server's text otherwise.
export const saveRejectedDetail = (error) => (error.code === CHECK_VIOLATION ? null : { raw: error.message })

// The server refused to publish: its text ("invalid board: <rule>: ...") says which rule failed.
export const publishMessage = (error) =>
  error.message?.startsWith('invalid board: ')
    ? { key: 'publishInvalid', detail: error.message.slice('invalid board: '.length) }
    : toMessage(error)

export const insertMessage = (error) => (isBoardLimit(error) ? { key: 'boardLimit' } : toMessage(error))
