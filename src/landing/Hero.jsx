import { useState } from 'react'
import { Link } from 'react-router-dom'
import { gamePath, getLastGame } from '../lastGame'
import { useStartSession } from '../sessions'
import LoadFailed from './LoadFailed'
import { useHeroBoard } from './useHeroBoard'

export default function Hero({ t }) {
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
      <div className="lp-hero__text">
        <h1 id="hero-title" className="lp-title lp-title--block">
          {h.title}
        </h1>
        <p className="lp-lead">{h.sub}</p>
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
        {offline ? (
          <p role="alert" className="lp-note">
            {h.offline}
          </p>
        ) : listFailed ? (
          <LoadFailed message={t.picker.error} retry={t.picker.retry} />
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
