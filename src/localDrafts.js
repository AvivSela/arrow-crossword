// @ts-check
// The author's local draft copies (`author:draft:<id>`, written by DraftEditorPage and by importing a file;
// `author:draft` is the dev-only editor's). They are removed on sign-out (ADR 0034) so the next person on a shared computer
// cannot read them. Language and zoom keys are never touched.

const DRAFT_PREFIX = 'author:draft:'
const LEGACY_KEY = 'author:draft'

// Set by a sign-out until the next sign-in: an editor still mounted must not write a copy back.
let signedOut = false
export const canWriteDrafts = () => !signedOut
export const allowDrafts = () => {
  signedOut = false
}

/** @param {string} id */
export const localKey = (id) => `${DRAFT_PREFIX}${id}`
// A tab in conflict keeps its edits here, so another tab's saves (which rewrite `localKey`) cannot erase them.
/** @param {string} id */
export const conflictKey = (id) => `${DRAFT_PREFIX}${id}:conflict`
// Text the row cannot hold (a clue not yet in the bank): only the local copy keeps it.
/** @param {{ placements: import('./types.js').Placement[] }} d */
export const hasPendingText = (d) =>
  d.placements.some((p) => p.clueId == null && (p.snapshot.clue || p.snapshot.answer))

/** @param {string} key */
function readKey(key) {
  try {
    const v = JSON.parse(/** @type {string} */ (localStorage.getItem(key)))
    return v?.draft && typeof v.dirty === 'boolean' ? v : null
  } catch {
    return null
  }
}

// A conflicted tab's copy comes first: it holds edits the shared copy never saw.
/** @param {string} id */
export function readLocal(id) {
  const held = readKey(conflictKey(id))
  return held?.dirty ? held : readKey(localKey(id))
}

/** @param {string} id */
export function removeConflictCopy(id) {
  try {
    localStorage.removeItem(conflictKey(id))
  } catch {
    // nothing to clear
  }
}

// `base` is the `updated_at` of the saved row the draft was edited from. Returns false when no copy could be
// written (storage full or blocked).
/** @param {string} id @param {unknown} draft @param {boolean} dirty @param {string | null | undefined} base */
export function writeLocal(id, draft, dirty, base, conflict = false) {
  // Signed out, or the board was deleted here: the copies were removed on purpose.
  if (!canWriteDrafts() || deleted.has(id)) return true
  try {
    localStorage.setItem(conflict ? conflictKey(id) : localKey(id), JSON.stringify({ draft, dirty, base }))
    return true
  } catch {
    return false
  }
}

/** @returns {string[]} */
function draftKeys() {
  try {
    /** @type {string[]} */
    const keys = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k === LEGACY_KEY || k?.startsWith(DRAFT_PREFIX)) keys.push(/** @type {string} */ (k))
    }
    return keys
  } catch {
    return [] // storage blocked: nothing was kept
  }
}

// Pictures on their way to a draft: in no copy yet, and lost by signing out.
let uploads = 0
// Returns the release, which answers how many are still on their way.
export function holdUpload() {
  uploads++
  return () => --uploads
}

// True when a copy holds edits the server row may not have (`dirty`), or a picture is still uploading.
export function hasUnsavedDrafts() {
  if (uploads) return true
  return draftKeys().some((k) => {
    try {
      return JSON.parse(/** @type {string} */ (localStorage.getItem(k)))?.dirty === true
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

const deleted = new Set()

// A deleted board's copy: call only after the server confirmed the delete. Nothing writes it again.
/** @param {string} id */
export function clearDraft(id) {
  deleted.add(id)
  try {
    localStorage.removeItem(localKey(id))
    localStorage.removeItem(conflictKey(id))
  } catch {
    // storage blocked
  }
}
