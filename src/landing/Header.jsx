// @ts-check
import { useState } from 'react'
import { Link, useMatch } from 'react-router-dom'
import { gamePath, getLastGame } from '../lastGame'
import Placeholder from './Placeholder'
import AccountControl from './AccountControl'

/** @import { SiteCopy } from '../types.js' */

/** @param {{ t: SiteCopy, home: boolean, cta: boolean, account: boolean, onToggleLang: () => void }} props */
export default function Header({ t, home, cta, account, onToggleLang }) {
  // No "Play now" button on the home page (its hero has the buttons), during a game or while authoring (cta is false),
  // or on the page it leads to.
  const onPlay = useMatch('/play')
  const [lastGame] = useState(() => (home ? getLastGame() : null))
  return (
    <header className="lp-header">
      <div className="lp-header__inner">
        {/* assets: src/assets/brand/logo-mark.svg (64x64) and logo-wordmark-light.svg (240x64) */}
        <Link className="lp-logo" to="/">
          <Placeholder name="logo-mark.svg" width={64} height={64} className="lp-logo__mark" />
          <span className="lp-logo__name">{t.logo.alt}</span>
        </Link>
        <nav className="lp-nav" aria-label={t.nav.label}>
          {lastGame && (
            <Link to={gamePath(lastGame)} className="lp-nav__link">
              {t.nav.lastGame}
            </Link>
          )}
        </nav>
        <button type="button" className="lp-lang" onClick={onToggleLang} lang={t.dir === 'rtl' ? 'en' : 'he'}>
          {t.switchTo}
        </button>
        {account && <AccountControl t={t} />}
        {/* On /play the button's room stays empty, so the second click of a double-click finds no other control. */}
        {cta &&
          !home &&
          (onPlay ? (
            <span className="lp-cta lp-cta--sm lp-cta--vacant">{t.nav.cta}</span>
          ) : (
            <Link to="/play" className="lp-cta lp-cta--sm">
              {t.nav.cta}
            </Link>
          ))}
      </div>
    </header>
  )
}
