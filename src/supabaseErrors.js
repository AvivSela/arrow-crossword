// Shared handling for Supabase errors, so a failed call is never silent.

export function insertErrorMessage(e) {
  if (e.code === '54000' || /board limit/i.test(e.message ?? '')) {
    return 'You have reached the limit of 50 boards. Delete a draft to make room.'
  }
  return e.message
}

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
