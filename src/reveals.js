// @ts-check
// Reveals used to be kept per browser; they are now part of the session (ADR 0064). Removes what was kept.
export function dropOldReveals() {
  try {
    // Collected first: removing while iterating would skip keys.
    const keys = /** @type {string[]} */ (Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)))
    for (const key of keys) if (key.startsWith('solver:reveals:')) localStorage.removeItem(key)
  } catch {
    /* storage unavailable: nothing was kept */
  }
}
