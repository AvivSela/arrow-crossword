// A whole-page state (load error, not found) inside the site frame. children are the ways out.
export default function PageMessage({ title, children }) {
  return (
    <section className="lp-intro lp-section">
      <h1 className="lp-h2">{title}</h1>
      <div className="lp-actions">{children}</div>
    </section>
  )
}
