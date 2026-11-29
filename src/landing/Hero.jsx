import { Link } from 'react-router-dom'
import Placeholder from './Placeholder'

export default function Hero({ t }) {
  const h = t.hero
  return (
    <section className="lp-hero lp-section" aria-labelledby="hero-title">
      <div className="lp-hero__text">
        <p className="lp-eyebrow">{h.eyebrow}</p>
        <h1 id="hero-title" className="lp-title lp-title--block">
          {h.title}
        </h1>
        <p className="lp-lead">{h.sub}</p>
        <div className="lp-actions">
          <Link to="/play" className="lp-cta">
            {h.primary}
          </Link>
          <a href="#how" className="lp-cta lp-cta--ghost">
            {h.secondary}
          </a>
        </div>
        <p className="lp-note">{h.note}</p>
      </div>
      {/* assets: src/assets/hero/hero-board.avif/.webp/.jpg, 1600x1200; this is the LCP image:
          when real, use fetchpriority="high" and never loading="lazy". */}
      <Placeholder name="hero-board" width={1600} height={1200} alt={h.imgAlt} className="lp-hero__img" />
    </section>
  )
}
