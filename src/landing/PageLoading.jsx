// @ts-check
// The whole-page loading state inside the site frame.
/** @param {{ text: string }} props */
export default function PageLoading({ text }) {
  return (
    <section className="lp-intro lp-section">
      <p role="status">{text}</p>
    </section>
  )
}
