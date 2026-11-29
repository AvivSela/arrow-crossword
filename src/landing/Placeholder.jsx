// Clearly marked stand-in for a real asset (docs/homepage/assets.md). It reserves the final
// aspect ratio, so swapping in an <img width={width} height={height}> changes no layout.
// `name` is the asset path stem to create; `alt` is the real alt text (empty = decorative).
export default function Placeholder({ name, width, height, alt = '', className = '' }) {
  const a11y = alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true }
  return (
    <div className={`lp-ph ${className}`} style={{ aspectRatio: `${width} / ${height}` }} {...a11y}>
      <span dir="ltr">
        PLACEHOLDER
        <br />
        {name}
        <br />
        {width}×{height}
      </span>
    </div>
  )
}
