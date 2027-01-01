// @ts-check
// Stand-in (docs/guides/launch.md) that reserves the final aspect ratio, so an <img> swap changes no layout.
// `name` is the asset path stem to create; `alt` is the real alt text (empty = decorative).
/** @param {{ name: string, width: number, height: number, alt?: string, className?: string }} props */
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
