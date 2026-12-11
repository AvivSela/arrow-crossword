// Choosing a picture for a clue, uploading it and putting it on the board. `latest` reads the draft as it is
// now, since an upload takes a while.

import { useEffect, useRef, useState } from 'react'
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

// `onPlaced(index)` follows a picture that reached the board.
export function usePictureUpload({ latest, emit, onUploadImage, onPlaced }) {
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState(null)
  const input = useRef(null)
  const target = useRef(null) // { pos, image? } of the clue the file is being chosen for
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // Closing the tab now would lose the picture.
  useEffect(() => {
    if (!uploading) return
    const warn = (e) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [uploading])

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
      if (mounted.current) setUploading(false)
    }
  }

  // The picture replaces the definition, text or picture, on the board as it is by now.
  function place(src) {
    const draft = latest.current
    const index = targetIndex(draft, target.current)
    if (index < 0) return setMessage({ key: 'imageDropped' })
    const { clueId: _, ...placement } = draft.placements[index]
    const pictureAt = placement.pictureAt ?? pictureArea(draft, index)
    if (!pictureAt) return noRoom()
    const snapshot = { clue: '', answer: placement.snapshot.answer, image: src }
    emit({
      ...draft,
      placements: draft.placements.map((p, i) => (i === index ? { ...placement, pictureAt, snapshot } : p)),
    })
    onPlaced(index)
  }

  async function receive(file) {
    if (!file) return
    const { data: src, error } = await upload(file)
    if (!mounted.current) return
    if (error) return setMessage(toMessage(error))
    place(src)
  }

  return { input, uploading, message, setMessage, noRoom, choose, receive }
}
