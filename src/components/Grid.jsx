import { cellKey, getCellInfo, layoutClues } from '../boardRender'
import { Arrow } from './Arrow'
import { PictureCell } from './PictureCell'
import { fitClues } from '../fitClues'
import { cx } from '../cx'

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
  pendingCells = [],
  pendingLang,
  pictureText,
  labels,
  flash,
  onSelectPlacement,
  onSelectCell,
  keepFocus,
}) {
  const { rows, cols } = board
  const pendingSet = new Set(pendingCells)
  return (
    <div
      className="sv-grid"
      ref={fitClues}
      role="grid"
      aria-label={labels.grid}
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} role="row" className="sv-row">
          {Array.from({ length: cols }).map((_, c) => {
            const info = getCellInfo(board, analysis, r, c, { rtl: true })
            const key = `${r}-${c}`
            // DOM order is logical (column 0 first), so the index needs no mirroring for RTL.
            const cell = { role: 'gridcell', 'aria-colindex': c + 1 }

            if (info.type === 'block') return <div key={key} {...cell} className="sv-cell sv-cell--block" />

            if (info.type === 'image') {
              // One element spans the whole picture, so the cells under it render nothing.
              if (!info.anchor) return null
              return (
                <PictureCell
                  key={key}
                  cell={cell}
                  board={board}
                  analysis={analysis}
                  image={info.image}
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
                  {...cell}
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
              // The active word's clue when the cell is in it, else every word through the cell.
              const mine = info.entries.find((e) => e.placement.id === active?.pid)
              const clues = (mine ? [mine] : info.entries).map((e) => e.placement.snapshot.clue)
              return (
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- answer cells are a pointer shortcut only: a keyboard user selects a word via its clue button (Enter/Space) and then moves with arrows/Tab in the hidden input, so a tab stop on every cell would only add noise.
                <div
                  key={key}
                  {...cell}
                  id={`sv-cell-${r}-${c}`}
                  lang={pendingLang}
                  aria-label={labels.cell(
                    r + 1,
                    c + 1,
                    filled[cellId] || pencil[cellId],
                    !filled[cellId],
                    isPending,
                    clues
                  )}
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
                    <span className="sv-letter">{filled[cellId]}</span>
                  ) : (
                    pencil[cellId] && <span className="sv-pencil">{pencil[cellId]}</span>
                  )}
                </div>
              )
            }

            return <div key={key} {...cell} className="sv-cell sv-cell--empty" />
          })}
        </div>
      ))}
    </div>
  )
}
