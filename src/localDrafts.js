// The author's local draft copies (`author:draft:<id>`, written by DraftEditorPage; `author:draft` is the
// dev-only editor's). They are removed on sign-out (ADR 0034) so the next person on a shared computer
// cannot read them. Language and zoom keys are never touched.

export const DRAFT_PREFIX = 'author:draft:'
const LEGACY_KEY = 'author:draft'

// Set by a sign-out until the next sign-in: an editor still mounted must not write a copy back.
let signedOut = false
export const canWriteDrafts = () => !signedOut
export const allowDrafts = () => {
  signedOut = false
}

function draftKeys() {
  try {
    const keys = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k === LEGACY_KEY || k?.startsWith(DRAFT_PREFIX)) keys.push(k)
    }
    return keys
  } catch {
    return [] // storage blocked: nothing was kept
  }
}

// True when a copy holds edits the server row may not have (`dirty`).
export function hasUnsavedDrafts() {
  return draftKeys().some((k) => {
    try {
      return JSON.parse(localStorage.getItem(k))?.dirty === true
    } catch {
      return false
    }
  })
}

export function clearDrafts() {
  signedOut = true
  for (const k of draftKeys()) {
    try {
      localStorage.removeItem(k)
    } catch {
      // storage blocked
    }
  }
}

// A deleted board's copy: call only after the server confirmed the delete.
export function clearDraft(id) {
  try {
    localStorage.removeItem(DRAFT_PREFIX + id)
    localStorage.removeItem(`${DRAFT_PREFIX}${id}:conflict`)
  } catch {
    // storage blocked
  }
}
