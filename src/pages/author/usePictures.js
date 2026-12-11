// The editor's picture mode: choose a free area, pick a file, upload it and put it on the board; select a
// picture to describe or remove it. `latest` reads the draft as it is now, since an upload takes a while.

import { useEffect, useRef, useState } from 'react'
import { imageCells } from '../../boardRender'
import { toMessage } from './messages'
import { pictureArea } from './pictureArea'

export function usePictures({ draft, latest, emit, onUploadImage }) {
  const [selectedSrc, setSelectedSrc] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState(null)
  const input = useRef(null)
  const target = useRef(null) // the cell the file is being chosen for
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
  const selected = images.find((image) => image.src === selectedSrc) ?? null

  function clickCell(r, c) {
    if (uploading) return
    setMessage(null)
    const here = images.find((image) => imageCells(image).some((q) => q.r === r && q.c === c))
    setSelectedSrc(here?.src ?? null)
    if (here) return
    if (!pictureArea(draft, r, c)) {
      setMessage({ key: 'imageSpace' })
      return
    }
    target.current = { r, c }
    input.current.click()
  }

  function replace() {
    setMessage(null)
    target.current = { src: selected.src }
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
    emit({ ...now, images: [...(now.images ?? []), { ...area, src }] })
  }

  async function choose(file) {
    if (!file) return
    const { data: src, error } = await upload(file)
    if (!mounted.current) return
    if (error) return setMessage(toMessage(error))
    place(src)
    setSelectedSrc(src)
  }

  const describe = (alt) =>
    emit({
      ...draft,
      images: images.map((image) => {
        if (image !== selected) return image
        const { alt: _, ...rest } = image
        return alt ? { ...rest, alt } : rest
      }),
    })

  // Answers that start from it stay, as ordinary clues.
  function remove() {
    emit({ ...draft, images: images.filter((image) => image !== selected) })
    setSelectedSrc(null)
  }

  return { input, selected, uploading, message, clickCell, replace, choose, describe, remove }
}
