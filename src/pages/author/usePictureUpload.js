// @ts-check
// Choosing a picture for a clue, uploading it and putting it on the board. `latest` reads the draft as it is
// now, since an upload takes a while. Leaving the editor doesn't stop it: the picture still goes on the board,
// and a reason it could not is shown on the way back.

import { useEffect, useRef, useState } from 'react'
import { heldClueId, unlink } from '../../boardDrafts'
import { holdUpload } from '../../localDrafts'
import { toMessage } from './messages'
import { pictureArea } from './pictureArea'

/** @import { AppError, Draft, Placement, Pos } from '../../types.js' */

/**
 * @typedef {{ data: string, error?: undefined }
 *   | { data?: undefined, error: { reason: string, message?: string } }} UploadResult
 * @typedef {(file: File) => Promise<UploadResult>} UploadImage
 * @typedef {ReturnType<typeof toMessage>} UploadMessage
 * @typedef {{ pos: Pos, image?: string, id?: string }} Target
 */

/** @type {(a: Pos, b: Pos) => boolean} */
const same = (a, b) => a.r === b.r && a.c === b.c

// The clue a file was chosen for, as the board is now, or -1. A picture being replaced is known by its old
// file, since it may have moved. One with no file (a text clue, or one whose picture was taken down) is known by the
// bank entry it held, else by its cell, where a new picture needs it to be the only one.
/**
 * @param {{ placements: Placement[] }} draft
 * @param {Target} target
 */
function targetIndex({ placements }, { image, pos, id }) {
  /** @type {(p: Placement) => unknown} */
  const holds = image
    ? (p) => p.pictureAt && p.snapshot.image === image
    : (p) => id != null && !p.snapshot.image && heldClueId(p) === id
  const there = placements.findIndex((p) => holds(p) && same(p.clueCellPos, pos))
  const index = there < 0 ? placements.findIndex(holds) : there
  if (index >= 0 || image) return index
  return placements.findIndex((p) => !p.snapshot.image && same(p.clueCellPos, pos))
}

// Per board id, outliving the editor: the uploads under way, and why one that ended after it closed failed.
/** @type {Map<string, Promise<void>>} */
const pending = new Map()
/** @type {Map<string, UploadMessage>} */
const missed = new Map()

// The board's uploads under way (placing and saving their clues included), or undefined.
export const pendingUpload = (/** @type {string} */ boardId) => pending.get(boardId)

const warnBeforeUnload = (/** @type {Event} */ e) => e.preventDefault()

// `onPlaced(index)` follows a picture that reached the board.
/**
 * @param {{
 *   boardId: string,
 *   latest: { current: Draft },
 *   emit: (draft: Draft) => unknown,
 *   onUploadImage?: UploadImage,
 *   onPlaced: (index: number) => Promise<UploadMessage | undefined>,
 * }} options
 */
export function usePictureUpload({ boardId, latest, emit, onUploadImage, onPlaced }) {
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState(() => /** @type {UploadMessage | null} */ (missed.get(boardId) ?? null))
  const input = useRef(/** @type {HTMLInputElement | null} */ (null))
  const target = useRef(/** @type {Target | null} */ (null)) // { pos, image? } of the clue the file is being chosen for
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    missed.delete(boardId) // shown now
    return () => {
      mounted.current = false
    }
  }, [boardId])

  const noRoom = () => setMessage({ key: 'imageSpace' })

  // Asks for a file for placement `index`: its first picture, or another one in the same place.
  /** @param {number} index */
  function choose(index) {
    if (uploading) return
    setMessage(null)
    const draft = latest.current
    if (!draft.placements[index].pictureAt && !pictureArea(draft, index)) return noRoom()
    const placement = draft.placements[index]
    const { clueCellPos, pictureAt, snapshot } = placement
    target.current = { pos: clueCellPos, id: heldClueId(placement), ...(pictureAt && { image: snapshot.image }) }
    ;/** @type {HTMLInputElement} */ (input.current).click()
  }

  // The upload can also throw (no memory for the canvas, an insecure origin).
  /**
   * @param {File} file
   * @returns {Promise<UploadResult>}
   */
  async function upload(file) {
    setUploading(true)
    try {
      // Missing without uploads; then nothing offers to choose a file.
      return await /** @type {UploadImage} */ (onUploadImage)(file)
    } catch (error) {
      console.error('picture upload failed', error)
      return { error: { reason: 'imageRefused' } }
    } finally {
      setUploading(false)
    }
  }

  /** @param {UploadMessage} why */
  function fail(why) {
    if (mounted.current) setMessage(why)
    else missed.set(boardId, why)
  }

  // The picture replaces the definition, text or picture, on the board as it is by now.
  /** @param {string} src */
  function place(src) {
    const draft = latest.current
    // choose() set it before it asked for the file.
    const index = targetIndex(draft, /** @type {Target} */ (target.current))
    if (index < 0) return fail({ key: 'imageDropped' })
    const placement = unlink(draft.placements[index])
    const pictureAt = placement.pictureAt ?? pictureArea(draft, index)
    if (!pictureAt) return fail({ key: 'imageSpace' })
    const snapshot = { clue: '', answer: placement.snapshot.answer, image: src }
    const next = draft.placements.map((p, i) => (i === index ? { ...placement, pictureAt, snapshot } : p))
    // False: this editor was replaced by a reload, so there is no clue to save either.
    if (emit({ ...draft, placements: next }) === false) return
    return onPlaced(index)
  }

  /** @param {File} file */
  async function uploadAndPlace(file) {
    const { data: src, error } = await upload(file)
    // It has a `reason`, so toMessage never reads the missing `message`.
    if (error) return fail(toMessage(/** @type {AppError} */ (error)))
    // Saving the clue failed: the editor shows that itself, unless it closed.
    const why = await place(src)
    if (why && !mounted.current) fail(why)
  }

  /** @param {File | null | undefined} file */
  function receive(file) {
    if (!file) return
    // Closing the tab before the picture is placed would lose it, in the editor or after leaving it. All the
    // uploads share the one listener, so the last to finish removes it.
    window.addEventListener('beforeunload', warnBeforeUnload)
    const release = holdUpload()
    const run = uploadAndPlace(file)
      .catch((error) => console.error('placing the picture failed', error))
      .finally(() => {
        if (release() === 0) window.removeEventListener('beforeunload', warnBeforeUnload)
      })
    const job = Promise.all([pending.get(boardId), run]).then(() => {
      if (pending.get(boardId) === job) pending.delete(boardId)
    })
    pending.set(boardId, job)
  }

  return { input, uploading, message, setMessage, noRoom, choose, receive }
}

/** @typedef {ReturnType<typeof usePictureUpload>} PictureUploadState */
