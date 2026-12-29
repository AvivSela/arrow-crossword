import { cellKey, getCellInfo, layoutClues, wordLengths } from '../boardRender'
import { Arrow } from './Arrow'
import { PictureCell } from './PictureCell'
import { fitClues } from '../fitClues'
import { cx } from '../cx'

// Where other players are: a ring in the first one's colour and a marker for each, so colour is not the only sign.
// Hidden from screen readers: the cell's label names them.
function PeerCursor({ players }) {
  return (
    <span className={`sv-peer sv-peer--${players[0].slot}`} aria-hidden="true">
      {players.slice(0, 2).map((p) => (
        <bdi key={p.clientId} className={`sv-peer-mark sv-peer--${p.slot}`}>
          {p.mark}
        </bdi>
      ))}
    </span>
  )
}

// The solver grid. Pure rendering: all state comes in as props and every
// interaction goes out through the callbacks, so there are no Supabase calls here.
export function Grid({
  board,
  analysis,
  active,
  activeCell,
  activePathKeys,
  filled,
  pencil,
  checked,
  revealedCells = {},
  pendingCells = [],
  pendingText,
  pendingLang,
  pictureText,
  gridLabel,
  cellLabel,
  wordLengthsText,
  flash,
  peers = new Map(),
  letterSlots = {}, // cell key -> the colour slot of the player whose letter it is, where it is shown
  onSelectPlacement,
  onSelectCell,
  keepFocus,
}) {
  const { rows, cols } = board
  const pendingSet = new Set(pendingCells)
  const spokenClue = ({ snapshot }) => {
    const clue = snapshot.clue || pictureText
    const lengths = wordLengths(snapshot.answer)
    return lengths.length > 1 ? `${clue}, ${wordLengthsText(lengths)}` : clue
  }
  return (
    <div
      className="sv-grid"
      role="grid"
      aria-label={gridLabel}
      ref={fitClues}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} role="row" className="sv-row" aria-rowindex={r + 1}>
          {Array.from({ length: cols }).map((_, c) => {
            const info = getCellInfo(board, analysis, r, c, { rtl: true })
            const key = `${r}-${c}`
            const col = c + 1

            if (info.type === 'block')
              return <div key={key} role="gridcell" aria-colindex={col} className="sv-cell sv-cell--block" />

            if (info.type === 'image') {
              // One element spans the whole picture, so the cells under it render nothing.
              if (!info.anchor) return null
              return (
                <PictureCell
                  key={key}
                  board={board}
                  analysis={analysis}
                  image={info.image}
                  col={col}
                  active={active}
                  fallbackAlt={pictureText}
                  fallbackLang={pendingLang}
                  onSelectPlacement={onSelectPlacement}
                  keepFocus={keepFocus}
                />
              )
            }

            if (info.type === 'clue') {
              const { orientation, clues } = layoutClues(info.clues)
              return (
                <div
                  key={key}
                  role="gridcell"
                  aria-colindex={col}
                  className={cx(
                    'sv-cell sv-cell--clue',
                    orientation === 'side' && 'sv-cell--side',
                    orientation === 'stacked' && 'sv-cell--stacked'
                  )}
                >
                  {clues.map((clue) => (
                    <div
                      key={clue.placement.id}
                      onMouseDown={keepFocus}
                      onClick={() => onSelectPlacement(clue.placement)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onSelectPlacement(clue.placement)
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      aria-current={active?.pid === clue.placement.id ? 'true' : undefined}
                      className={cx('sv-clue', active?.pid === clue.placement.id && 'sv-clue--active')}
                    >
                      {clue.placement.snapshot.clue}
                    </div>
                  ))}
                  {clues.map((clue, i) => (
                    <Arrow
                      key={clue.placement.id}
                      entry={clue.arrowDirection}
                      turn={clue.turnDirection}
                      slot={i}
                      orientation={orientation}
                      inset={0.5}
                    />
                  ))}
                </div>
              )
            }

            if (info.type === 'answer') {
              const cellId = cellKey(r, c)
              const isCursor = activeCell && activeCell.r === r && activeCell.c === c
              const isPending = pendingSet.has(cellId)
              const clues = info.entries.map((e) => e.placement)
              const current = clues.filter((p) => p.id === active?.pid)
              const here = peers.get(cellId) ?? []
              const label = cellLabel(
                r + 1,
                col,
                filled[cellId] || pencil[cellId],
                !filled[cellId] && !!pencil[cellId],
                isPending ? pendingText : '',
                (current.length ? current : clues).map(spokenClue),
                here.map((p) => p.name),
                !!revealedCells[cellId]
              )
              return (
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- answer cells are a pointer shortcut only: a keyboard user selects a word via its clue button (Enter/Space) and then moves with arrows/Tab in the hidden input, so a tab stop on every cell would only add noise.
                <div
                  key={key}
                  id={`sv-cell-${r}-${c}`}
                  role="gridcell"
                  aria-colindex={col}
                  aria-label={label}
                  aria-selected={isCursor ? 'true' : undefined}
                  lang={pendingLang}
                  onMouseDown={keepFocus}
                  onClick={() => onSelectCell(r, c)}
                  className={cx(
                    'sv-cell sv-cell--answer',
                    activePathKeys.has(cellId) && 'is-word',
                    isCursor && 'is-cursor',
                    flash[cellId] && 'is-right',
                    checked[cellId] && 'is-wrong',
                    isPending && 'is-pending'
                  )}
                >
                  {filled[cellId] ? (
                    <span
                      className={cx(
                        'sv-letter',
                        letterSlots[cellId] && `sv-letter--theirs sv-peer--${letterSlots[cellId]}`
                      )}
                    >
                      {filled[cellId]}
                    </span>
                  ) : (
                    pencil[cellId] && <span className="sv-pencil">{pencil[cellId]}</span>
                  )}
                  {revealedCells[cellId] && <span className="sv-reveal-mark" aria-hidden="true" />}
                  {here.length > 0 && <PeerCursor players={here} />}
                </div>
              )
            }

            return <div key={key} role="gridcell" aria-colindex={col} className="sv-cell sv-cell--empty" />
          })}
        </div>
      ))}
    </div>
  )
}
