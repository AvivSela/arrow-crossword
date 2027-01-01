// @ts-check
import { lazy, Suspense } from 'react'
import { SHOW_GIFT, SHOW_PLAYER_COLORS, WHATSAPP_NUMBER } from '../siteConfig'
import ErrorBoundary from '../components/ErrorBoundary'
import Gift from './Gift'

/** @import { SiteCopy } from '../types.js' */

// It uses the board's styles, which load with the demo board's code.
const Together = lazy(() => import('./Together'))

// The sections between the hero and the FAQ. Each is behind a flag in siteConfig.js, and leaves nothing when off.
/** @param {{ t: SiteCopy }} props */
export default function Extras({ t }) {
  return (
    <>
      {SHOW_PLAYER_COLORS && (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <Together t={t} />
          </Suspense>
        </ErrorBoundary>
      )}
      {SHOW_GIFT && WHATSAPP_NUMBER && <Gift t={t} />}
    </>
  )
}
