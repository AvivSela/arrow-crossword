// @ts-check
// Shared handling for Supabase errors, so a failed call is never silent.

// Postgres error codes this app tells apart.
export const UNIQUE_VIOLATION = '23505'
export const CHECK_VIOLATION = '23514'
export const QUOTA_EXCEEDED = '54000'

// The database refused a new board: this author already has as many as it allows.
/** @param {{ code?: string, message?: string }} e */
export const isBoardLimit = (e) => e.code === QUOTA_EXCEEDED || /board limit/i.test(e.message ?? '')

const REJECTED_STATUSES = new Set([400, 403, 409, 413, 422])

// True for a clear rejection, even if the fault is ours (a function broken by a schema change answers 400). All
// else, every 401 included, is transient: giving up destroys the player's input.
/** @param {{ error?: { code?: string } | null, status: number }} reply */
export const isPermanentWrite = ({ error, status }) => REJECTED_STATUSES.has(status) && Boolean(error?.code)

// Logs a failed write by name. `onError` gets both a returned error and a rejection (e.g. the network went away).
/**
 * @param {string} name
 * @param {PromiseLike<{ error: any }>} request
 * @param {(error: any) => void} [onError]
 * @param {() => void} [onOk]
 */
export function watchWrite(name, request, onError, onOk) {
  const fail = (/** @type {unknown} */ error) => {
    console.error(`${name} failed`, error)
    onError?.(error)
  }
  Promise.resolve(request).then(({ error }) => (error ? fail(error) : onOk?.()), fail)
}
