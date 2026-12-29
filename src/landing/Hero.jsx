import { useState } from 'react'
import { Link } from 'react-router-dom'
import { gamePath, getLastGame } from '../lastGame'

export default function Hero({ t }) {
  const h = t.hero
  const [lastGame] = useState(getLastGame)
  return (
    <section className="lp-hero lp-section" aria-labelledby="hero-title">
      <div className="lp-hero__text">
        <h1 id="hero-title" className="lp-title lp-title--block">
          {h.title}
        </h1>
        <p className="lp-lead">{h.sub}</p>
        <div className="lp-actions">
          <Link to="/play" className="lp-cta lp-cta--wrap">
            {h.primary}
          </Link>
          <Link to="/play" className="lp-cta lp-cta--ghost">
            {h.secondary}
          </Link>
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
        <p className="lp-note">{h.note}</p>
        <p className="lp-hero__all">
          <Link to="/play">{h.all}</Link>
        </p>
      </div>
    </section>
  )
}
