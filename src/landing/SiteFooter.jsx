import { Link } from 'react-router-dom'

export default function SiteFooter({ t }) {
  const f = t.footer
  return (
    <footer className="lp-footer">
      <div className="lp-footer__inner">
        <p className="lp-footer__name">{t.logo.alt}</p>
        <p>{f.tagline}</p>
        <nav className="lp-footer__links" aria-label={f.navLabel}>
          <Link to="/privacy">{f.privacy}</Link>
          <Link to="/terms">{f.terms}</Link>
          <Link to="/storage">{f.storage}</Link>
          <Link to="/accessibility">{f.accessibility}</Link>
          <Link to="/contact">{f.contact}</Link>
        </nav>
        <p>{f.copy(new Date().getFullYear())}</p>
      </div>
    </footer>
  )
}
