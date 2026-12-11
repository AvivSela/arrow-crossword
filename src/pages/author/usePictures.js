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

  async function choose(file) {
    if (!file) return
    setUploading(true)
    const { data: src, error } = await onUploadImage(file)
    if (!mounted.current) return
    setUploading(false)
    if (error) {
      setMessage(toMessage(error))
      return
    }
    // The board may have changed while the file was on its way.
    const now = latest.current
    const area = pictureArea(now, target.current.r, target.current.c)
    if (!area) {
      setMessage({ key: 'imageSpace' })
      return
    }
    emit({ ...now, images: [...(now.images ?? []), { ...area, src }] })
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

  return { input, selected, uploading, message, clickCell, choose, describe, remove }
}
