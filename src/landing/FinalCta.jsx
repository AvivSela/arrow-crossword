import { Link } from 'react-router-dom'

export default function FinalCta({ t }) {
  return (
    <section className="lp-section" aria-labelledby="cta-title">
      <div className="lp-band">
        <h2 id="cta-title" className="lp-h2">
          {t.cta.title}
        </h2>
        <p>{t.cta.sub}</p>
        <Link to="/play" className="lp-cta lp-cta--light">
          {t.cta.button}
        </Link>
      </div>
    </section>
  )
}
