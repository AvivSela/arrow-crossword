import { Link, useMatch } from 'react-router-dom'
import Placeholder from './Placeholder'
import AccountControl from './AccountControl'
import { cx } from '../cx'

export default function Header({ t, home, cta, account, onToggleLang }) {
  // No "Play now" button on the page it leads to, during a game or while authoring (cta is false).
  const onPlay = useMatch('/play')
  return (
    <header className="lp-header">
      <div className={cx('lp-header__inner', account && 'lp-header__inner--account', home && 'lp-header__inner--home')}>
        {/* assets: src/assets/brand/logo-mark.svg (64x64) and logo-wordmark-light.svg (240x64) */}
        <Link className="lp-logo" to="/">
          <Placeholder name="logo-mark.svg" width={64} height={64} className="lp-logo__mark" />
          <span className="lp-logo__name">{t.logo.alt}</span>
        </Link>
        {/* The section anchors only exist on the landing page. */}
        <nav className="lp-nav" aria-label={t.nav.label}>
          {home && (
            <>
              <a href="#how" className="lp-nav__link">
                {t.nav.how}
              </a>
              <a href="#faq" className="lp-nav__link">
                {t.nav.faq}
              </a>
            </>
          )}
        </nav>
        <button type="button" className="lp-lang" onClick={onToggleLang} lang={t.dir === 'rtl' ? 'en' : 'he'}>
          {t.switchTo}
        </button>
        {account && <AccountControl t={t} />}
        {cta && !onPlay && (
          <Link to="/play" className="lp-cta lp-cta--sm">
            {t.nav.cta}
          </Link>
        )}
      </div>
    </header>
  )
}
