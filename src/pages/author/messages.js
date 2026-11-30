// Errors and notices are kept in state as { key } into copy.messages, so they follow a language switch,
// or as { raw } text from the server. <Msg> renders either.

import { isBoardLimit } from '../../supabaseErrors'

// error.reason comes from the clue rules (clueBankRules.js).
export const toMessage = (error) => (error.reason ? { key: error.reason } : { raw: error.message })

export const insertMessage = (error) => (isBoardLimit(error) ? { key: 'boardLimit' } : toMessage(error))
