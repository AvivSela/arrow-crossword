import Placeholder from './Placeholder'

export default function Explainer({ t }) {
  const e = t.explain
  return (
    <section className="lp-section lp-explain" aria-labelledby="explain-title">
      <div>
        <h2 id="explain-title" className="lp-h2">
          {e.title}
        </h2>
        <p className="lp-lead">{e.body}</p>
        <ol className="lp-legend">
          {e.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
      {/* assets: src/assets/explainer/arrow-grid.svg, 600x600, hand-built (not AI: letters must be correct) */}
      <Placeholder name="explainer/arrow-grid.svg" width={600} height={600} alt={e.alt} className="lp-explain__img" />
    </section>
  )
}
