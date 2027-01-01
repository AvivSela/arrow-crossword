// @ts-check
import { useEffect, useState } from 'react'
import { DEFAULT_ZOOM, ZOOM_STORAGE_KEY, parseZoom } from './zoomLevels'

/** @param {string} key */
function readStored(key) {
  try {
    return parseZoom(localStorage.getItem(key))
  } catch {
    return DEFAULT_ZOOM // storage blocked (private mode)
  }
}

/** @typedef {[string, import('react').Dispatch<import('react').SetStateAction<string>>]} ZoomLevelState */

// A zoom level remembered on this device under `key` (the solver's by default). `setZoom` takes a level or a
// function of the current one.
/** @returns {ZoomLevelState} */
export function useZoomLevel(key = ZOOM_STORAGE_KEY) {
  const [zoom, setZoom] = useState(() => readStored(key))
  useEffect(() => {
    try {
      localStorage.setItem(key, zoom)
    } catch {
      // not persisted; the level still applies for this visit
    }
  }, [key, zoom])
  return [zoom, setZoom]
}
