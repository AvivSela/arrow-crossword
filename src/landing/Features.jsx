import Placeholder from './Placeholder'

export default function Features({ t }) {
  return (
    <section className="lp-section" aria-labelledby="features-title">
      <h2 id="features-title" className="lp-h2">
        {t.features.title}
      </h2>
      <ul className="lp-cards">
        {t.features.items.map((f) => (
          <li key={f.key} className="lp-card">
            {/* assets: src/assets/icons/<key>.svg, 48x48 */}
            <Placeholder name={`icons/${f.key}`} width={48} height={48} className="lp-card__icon" />
            <h3 className="lp-h3">{f.title}</h3>
            <p>{f.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
