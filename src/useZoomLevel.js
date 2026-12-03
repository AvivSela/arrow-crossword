import { useEffect, useState } from 'react'
import { DEFAULT_ZOOM, ZOOM_STORAGE_KEY, parseZoom } from './zoomLevels'

function readStored() {
  try {
    return parseZoom(localStorage.getItem(ZOOM_STORAGE_KEY))
  } catch {
    return DEFAULT_ZOOM // storage blocked (private mode)
  }
}

// The solver zoom level, remembered on this device. `setZoom` takes a level or a function of the current one.
export function useZoomLevel() {
  const [zoom, setZoom] = useState(readStored)
  useEffect(() => {
    try {
      localStorage.setItem(ZOOM_STORAGE_KEY, zoom)
    } catch {
      // not persisted; the level still applies for this visit
    }
  }, [zoom])
  return [zoom, setZoom]
}
