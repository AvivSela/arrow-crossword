import Header from './Header'
import SiteFooter from './SiteFooter'
import { useLang } from './useLang'
import { cx } from '../cx'
import { SiteNameContext } from '../useDocumentTitle'
import '../styles/landing.css'

// On a game's address the fragment is the session id, so the skip link moves focus and leaves the address alone.
function focusMain(event) {
  event.preventDefault()
  document.getElementById('main')?.focus()
}

// Page frame shared by every page (landing, board list, board, game, legal, author): skip link, header with the language toggle,
// <main>, footer. The wrapper carries lang/dir so <html lang="he"> stays right for the rest of the app.
// children is a render function receiving { lang, t } so pages can pick their copy.
// onSkipToBoard, on a game being solved, turns the skip link into the way into the grid.
// account adds the sign-in control to the header; only pages inside AuthProvider (see App.jsx) may pass it.
export default function SiteShell({
  home = false,
  game = false,
  cta = !game,
  account = false,
  onSkipToBoard,
  children,
}) {
  const { lang, t, toggle } = useLang()
  const skipToBoard = (event) => {
    event.preventDefault()
    onSkipToBoard()
  }
  return (
    <div
      className={cx('lp-page', game && 'lp-page--game', account && 'lp-page--account', home && 'lp-page--home')}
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
