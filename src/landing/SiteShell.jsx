// @ts-check
import Header from './Header'
import SiteFooter from './SiteFooter'
import { useLang } from './useLang'
import { cx } from '../cx'
import { SiteNameContext } from '../useDocumentTitle'
import '../styles/landing.css'

/** @import { SiteCopy } from '../types.js' */

// On a game's address the fragment is the session id, so the skip link moves focus and leaves the address alone.
/** @param {import('react').MouseEvent} event */
function focusMain(event) {
  event.preventDefault()
  document.getElementById('main')?.focus()
}

// Frame of every page. The wrapper carries lang/dir, so <html lang="he"> stays right for the rest of the app.
// children is a render function of { lang, t }. onSkipToBoard, on a game being solved, makes the skip link lead
// into the grid. account adds sign-in; only pages inside AuthProvider (see App.jsx) may pass it.
/**
 * @param {{
 *   home?: boolean,
 *   game?: boolean,
 *   cta?: boolean,
 *   account?: boolean,
 *   onSkipToBoard?: () => void,
 *   children: (page: { lang: 'he' | 'en', t: SiteCopy }) => import('react').ReactNode,
 * }} props
 */
export default function SiteShell({
  home = false,
  game = false,
  cta = !game,
  account = false,
  onSkipToBoard,
  children,
}) {
  const { lang, t, toggle } = useLang()
  const skipToBoard = (/** @type {import('react').MouseEvent} */ event) => {
    event.preventDefault()
    // Only the link of a page that passed it calls this.
    ;/** @type {() => void} */ (onSkipToBoard)()
  }
  return (
    <div
      className={cx('lp-page', game && 'lp-page--game', account && 'lp-page--account')}
      id="top"
      lang={lang}
      dir={t.dir}
    >
      <a className="lp-skip" href="#main" onClick={onSkipToBoard ? skipToBoard : game ? focusMain : undefined}>
        {onSkipToBoard ? t.skipToBoard : t.skip}
      </a>
      <Header t={t} home={home} cta={cta} account={account} onToggleLang={toggle} />
      <main id="main" tabIndex={game ? -1 : undefined}>
        <SiteNameContext.Provider value={t.logo.alt}>{children({ lang, t })}</SiteNameContext.Provider>
      </main>
      <SiteFooter t={t} />
    </div>
  )
}
