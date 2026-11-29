export default function HowToPlay({ t }) {
  return (
    <section id="how" className="lp-section" aria-labelledby="how-title">
      <h2 id="how-title" className="lp-h2">
        {t.how.title}
      </h2>
      <ol className="lp-cards">
        {t.how.steps.map((s, i) => (
          <li key={s.title} className="lp-card">
            <span className="lp-step-no" aria-hidden="true">
              {i + 1}
            </span>
            <h3 className="lp-h3">{s.title}</h3>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
