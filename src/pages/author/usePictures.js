// The editor's pictures: upload one and put it on the board with its clue (the picture is the clue), then move,
// describe, replace or remove it. `latest` reads the draft as it is now, since an upload takes a while.

import { useEffect, useRef, useState } from 'react'
import { imageCells, isAdjacent } from '../../boardRender'
import { PICTURE_CLUE } from '../../clueBankRules'
import { toMessage } from './messages'
import { pictureArea, pictureFits } from './pictureArea'

const under = (image, pos) => imageCells(image).some((q) => q.r === pos.r && q.c === pos.c)

// `onAdded(index)` selects the new picture's clue.
export function usePictures({ draft, latest, emit, onUploadImage, onAdded }) {
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState(null)
  const input = useRef(null)
  const target = useRef(null) // the cell, or the picture to replace, the file is being chosen for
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

  const images = draft.images ?? []

  function add(r, c) {
    if (uploading) return
    setMessage(null)
    if (!pictureArea(draft, r, c)) {
      setMessage({ key: 'imageSpace' })
      return
    }
    target.current = { r, c }
    input.current.click()
  }

  function replace(src) {
    setMessage(null)
    target.current = { src }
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

  // Puts the new file on the board as it is by now, which may differ from when the upload began.
  function place(src) {
    const now = latest.current
    const { src: old, r, c } = target.current
    if (old) {
      // The description was of the old picture.
      return emit({ ...now, images: now.images.map((i) => (i.src === old ? { r: i.r, c: i.c, src } : i)) })
    }
    const area = pictureArea(now, r, c)
    if (!area) return setMessage({ key: 'imageSpace' })
    const clue = { clueCellPos: area, path: [], snapshot: { clue: PICTURE_CLUE, answer: '' } }
    emit({ ...now, images: [...(now.images ?? []), { ...area, src }], placements: [...now.placements, clue] })
    onAdded(now.placements.length)
  }

  async function choose(file) {
    if (!file) return
    const { data: src, error } = await upload(file)
    if (!mounted.current) return
    if (error) return setMessage(toMessage(error))
    place(src)
  }

  const describe = (image, alt) =>
    emit({
      ...draft,
      images: images.map((other) => {
        if (other !== image) return other
        const { alt: _, ...rest } = other
        return alt ? { ...rest, alt } : rest
      }),
    })

  const canMove = (image, anchor) => pictureFits(draft, anchor, image.src)

  // The picture's clue moves with it. As for a text clue, a path that no longer starts beside it is cleared.
  function move(image, anchor) {
    if (!canMove(image, anchor)) return
    const moved = { ...image, r: anchor.r, c: anchor.c }
    emit({
      ...draft,
      images: images.map((other) => (other === image ? moved : other)),
      placements: draft.placements.map((p) => {
        if (!under(image, p.clueCellPos)) return p
        const clueCellPos = {
          r: p.clueCellPos.r + moved.r - image.r,
          c: p.clueCellPos.c + moved.c - image.c,
        }
        const keeps = p.path.length > 0 && isAdjacent(clueCellPos, p.path[0]) && !p.path.some((q) => under(moved, q))
        return { ...p, clueCellPos, path: keeps ? p.path : [] }
      }),
    })
  }

  // Its clue goes with it.
  function remove(image) {
    emit({
      ...draft,
      images: images.filter((other) => other !== image),
      placements: draft.placements.filter((p) => !under(image, p.clueCellPos)),
    })
  }

  return { input, uploading, message, add, replace, choose, describe, canMove, move, remove }
}
