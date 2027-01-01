// @ts-check
import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { gamePath, getLastGame } from '../lastGame'
import { useStartSession } from '../sessions'
import ErrorBoundary from '../components/ErrorBoundary'
import LoadFailed from './LoadFailed'
import { useHeroBoard } from './useHeroBoard'

/** @import { SiteCopy } from '../types.js' */

// The board's code and styles load after the page, into room that is already kept for it.
const DemoBoard = lazy(() => import('./DemoBoard'))
const demoRoom = (
  <div className="lp-demo">
    <div className="lp-demo__board" />
    <div className="lp-demo__partner" />
    <p className="lp-demo__clue" />
  </div>
)

/** @param {{ t: SiteCopy, lang: 'he' | 'en' }} props */
export default function Hero({ t, lang }) {
  const h = t.hero
  const [lastGame] = useState(getLastGame)
  const { board, boards, failed: listFailed } = useHeroBoard()
  // One for both buttons, so that two taps make one game.
  const { start, starting, failed: startFailed } = useStartSession(board?.id, board?.title)
  const unavailable = !board || starting
  // What the last attempt ran into; offline explains a failure better than the failure does.
  const offline = (listFailed || startFailed) && !navigator.onLine
  return (
    <section className="lp-hero lp-section" aria-labelledby="hero-title">
      <div className="lp-hero__intro">
        <h1 id="hero-title" className="lp-title lp-title--block">
          {h.title}
        </h1>
        <p className="lp-lead">{h.sub}</p>
      </div>
      <div className="lp-hero__demo">
        {/* The page works without it, so a board whose code does not load leaves its room empty. */}
        <ErrorBoundary fallback={demoRoom}>
          <Suspense fallback={demoRoom}>
            <DemoBoard t={t} lang={lang} />
          </Suspense>
        </ErrorBoundary>
      </div>
      <div className="lp-hero__do">
        <div className="lp-actions">
          <button
            type="button"
            className="lp-cta lp-cta--wrap"
            onClick={() => start({ invite: true })}
            disabled={unavailable}
          >
            {h.primary}
          </button>
          <button type="button" className="lp-cta lp-cta--ghost" onClick={start} disabled={unavailable}>
            {h.secondary}
          </button>
          {lastGame && (
            <Link to={gamePath(lastGame)} className="lp-cta lp-cta--ghost lp-cta--wrap">
              <span>
                {t.board.resume}
                {lastGame.title && (
                  <>
                    : <bdi>{lastGame.title}</bdi>
                  </>
                )}
              </span>
            </Link>
          )}
        </div>
        <p role="status" className="lp-sr">
          {starting ? t.board.starting : ''}
        </p>
        {/* A list that did not load keeps its retry button, offline too: nothing fetches it again by itself. */}
        {listFailed ? (
          <LoadFailed message={offline ? h.offline : t.picker.error} retry={t.picker.retry} />
        ) : offline ? (
          <p role="alert" className="lp-note">
            {h.offline}
          </p>
        ) : boards?.length === 0 ? (
          <p role="alert" className="lp-note">
            {h.noBoard}
          </p>
        ) : (
          startFailed && (
            <p role="alert" className="lp-note">
              {t.board[startFailed]}
            </p>
          )
        )}
        <p className="lp-note">{h.note}</p>
        <p className="lp-hero__all">
          <Link to="/play">{h.all}</Link>
        </p>
      </div>
    </section>
  )
}
