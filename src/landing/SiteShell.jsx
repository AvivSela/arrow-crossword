import Header from './Header'
import SiteFooter from './SiteFooter'
import { useLang } from './useLang'
import { cx } from '../cx'
import '../styles/landing.css'

// Page frame shared by every page (landing, board list, board, game, legal, author): skip link, header with the language toggle,
// <main>, footer. The wrapper carries lang/dir so <html lang="he"> stays right for the rest of the app.
// children is a render function receiving { lang, t } so pages can pick their copy.
export default function SiteShell({ home = false, game = false, cta = !game, children }) {
  const { lang, t, toggle } = useLang()
  return (
    <div className={cx('lp-page', game && 'lp-page--game')} id="top" lang={lang} dir={t.dir}>
      <a className="lp-skip" href="#main">
        {t.skip}
      </a>
      <Header t={t} home={home} cta={cta} onToggleLang={toggle} />
      <main id="main">{children({ lang, t })}</main>
      <SiteFooter t={t} />
    </div>
  )
}
