// Shared handling for Supabase errors, so a failed call is never silent.

// Postgres error codes this app tells apart.
export const UNIQUE_VIOLATION = '23505'
export const CHECK_VIOLATION = '23514'
export const QUOTA_EXCEEDED = '54000'

// The database refused a new board: this author already has as many as it allows.
export const isBoardLimit = (e) => e.code === QUOTA_EXCEEDED || /board limit/i.test(e.message ?? '')

const REJECTED_STATUSES = new Set([400, 403, 409, 413, 422])

// True when the server clearly rejected a write: one of these statuses plus an error code, even if
// the cause is on our side (a function broken by a schema change answers 400). Everything else is
// transient, including every 401, because giving up destroys the player's input.
export const isPermanentWrite = ({ error, status }) => REJECTED_STATUSES.has(status) && Boolean(error?.code)

// Runs a Supabase write (a thenable builder or promise), logs a failure with its name, and calls
// `onError(error)` for both a returned error and a rejection (e.g. the network went away), or
// `onOk()` when it succeeded.
export function watchWrite(name, request, onError, onOk) {
  const fail = (error) => {
    console.error(`${name} failed`, error)
    onError?.(error)
  }
  Promise.resolve(request).then(({ error }) => (error ? fail(error) : onOk?.()), fail)
}
