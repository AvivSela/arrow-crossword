import { COLORS } from './editorStyles'

export default function ValidationList({ errors, warnings }) {
  return (
    <div>
      <strong>{errors.length ? `${errors.length} error${errors.length > 1 ? 's' : ''}` : 'No errors'}</strong>
      <ul style={{ margin: '4px 0 0', paddingInlineStart: 18, fontSize: 13, color: '#b00020' }}>
        {errors.map((e, i) => (
          <li key={i}>
            [{e.rule}]{e.placementId ? ` ${e.placementId}:` : ''} {e.message}
          </li>
        ))}
      </ul>
      {warnings.length > 0 && (
        <ul style={{ margin: '4px 0 0', paddingInlineStart: 18, fontSize: 13, color: COLORS.placeholder }}>
          {warnings.map((w, i) => (
            <li key={i}>
              [{w.rule}]{w.placementId ? ` ${w.placementId}:` : ''} {w.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
