// Choosing a picture for a clue, uploading it and putting it on the board. `latest` reads the draft as it is
// now, since an upload takes a while. Leaving the editor doesn't stop it: the picture still goes on the board,
// and a reason it could not is shown on the way back.

import { useEffect, useRef, useState } from 'react'
import { unlink } from '../../boardDrafts'
import { holdUpload } from '../../localDrafts'
import { toMessage } from './messages'
import { pictureArea } from './pictureArea'

const same = (a, b) => a.r === b.r && a.c === b.c

// The clue a file was chosen for, as the board is now, or -1. A picture being replaced is known by its old
// file, since it may have moved; a text clue by its cell, where a picture needs it to be the only one.
function targetIndex({ placements }, { image, pos }) {
  if (!image) return placements.findIndex((p) => !p.pictureAt && same(p.clueCellPos, pos))
  const holds = (p) => p.pictureAt && p.snapshot.image === image
  const there = placements.findIndex((p) => holds(p) && same(p.clueCellPos, pos))
  return there < 0 ? placements.findIndex(holds) : there
}

// Per board id, outliving the editor: the uploads under way, and why one that ended after it closed failed.
const pending = new Map()
const missed = new Map()

// The board's uploads under way (placing and saving their clues included), or undefined.
export const pendingUpload = (boardId) => pending.get(boardId)

const warnBeforeUnload = (e) => e.preventDefault()

// `onPlaced(index)` follows a picture that reached the board.
export function usePictureUpload({ boardId, latest, emit, onUploadImage, onPlaced }) {
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState(() => missed.get(boardId) ?? null)
  const input = useRef(null)
  const target = useRef(null) // { pos, image? } of the clue the file is being chosen for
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
  function choose(index) {
    if (uploading) return
    setMessage(null)
    const draft = latest.current
    if (!draft.placements[index].pictureAt && !pictureArea(draft, index)) return noRoom()
    const { clueCellPos, pictureAt, snapshot } = draft.placements[index]
    target.current = { pos: clueCellPos, ...(pictureAt && { image: snapshot.image }) }
    input.current.click()
  }

  // The upload can also throw (no memory for the canvas, an insecure origin).
  async function upload(file) {
    setUploading(true)
    try {
      return await onUploadImage(file)
    } catch (error) {
      console.error('picture upload failed', error)
      return { error: { reason: 'imageRefused' } }
    } finally {
      setUploading(false)
    }
  }

  // Why the chosen picture is not on the board.
  function fail(why) {
    if (mounted.current) setMessage(why)
    else missed.set(boardId, why)
  }

  // The picture replaces the definition, text or picture, on the board as it is by now.
  function place(src) {
    const draft = latest.current
    const index = targetIndex(draft, target.current)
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

  async function uploadAndPlace(file) {
    const { data: src, error } = await upload(file)
    if (error) return fail(toMessage(error))
    // Saving the clue failed: the editor shows that itself, unless it closed.
    const why = await place(src)
    if (why && !mounted.current) fail(why)
  }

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
