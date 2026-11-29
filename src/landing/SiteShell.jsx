import Header from './Header'
import SiteFooter from './SiteFooter'
import { useLang } from './useLang'
import '../styles/landing.css'

// Page frame shared by the landing, board list and legal pages: skip link, header with the language toggle,
// <main>, footer. The wrapper carries lang/dir so <html lang="he"> stays right for the rest of the app.
// children is a render function receiving { lang, t } so pages can pick their copy.
export default function SiteShell({ home = false, children }) {
  const { lang, t, toggle } = useLang()
  return (
    <div className="lp-page" id="top" lang={lang} dir={t.dir}>
      <a className="lp-skip" href="#main">
        {t.skip}
      </a>
      <Header t={t} home={home} onToggleLang={toggle} />
      <main id="main">{children({ lang, t })}</main>
      <SiteFooter t={t} />
    </div>
  )
}
