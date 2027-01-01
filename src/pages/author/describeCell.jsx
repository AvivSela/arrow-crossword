// What an editor grid cell is, looks like and says: its class names, style and content, and the clue texts to peek at.

import { Arrow } from '../../components/Arrow'
import { answerLetters, cellKey, getCellInfo, layoutClues, normalizeLetter, pictureAt } from '../../boardRender'
import { imageUrl } from '../../boardImages'
import { cx } from '../../cx'
import { ClueHalf, Spoken } from './EditorCellParts'

const idToIndex = (id) => Number(id.slice(1)) - 1

function clueCell({ r, c, here, info, ctx }) {
  const {
    draft,
    readOnly,
    mode,
    sel,
    copy,
    counts,
    inWords,
    roomForSlot,
    touch,
    onSelect,
    onAddSecondClue,
    setDragging,
  } = ctx
  // Pathless (pending) clues aren't in `analysis`, so only some of the cell's
  // clues may have arrow info; the rest are drawn as tinted halves without one.
  const arrows = new Map((info.clues ?? []).map((cl) => [idToIndex(cl.placement.id), cl]))
  let halves = here.map((i) => ({ i, arrow: arrows.get(i) ?? null }))
  let orientation = halves.length > 1 ? 'stacked' : 'single'
  if (halves.length > 1 && halves.every((h) => h.arrow)) {
    const laid = layoutClues(halves.map((h) => h.arrow))
    orientation = laid.orientation
    halves = laid.clues.map((cl) => ({ i: idToIndex(cl.placement.id), arrow: cl }))
  }
  const editable = !readOnly && mode === 'clues'
  // On touch two targets do not fit in a cell, so there is no slot.
  const showSlot = !touch && editable && halves.length === 1 && halves[0].i === sel && roomForSlot
  if (showSlot) orientation = 'stacked'

  return {
    texts: halves.map(({ i }) => draft.placements[i].snapshot.clue).filter(Boolean),
    kind: cx(
      'au-cell--clue',
      (halves.length > 1 || showSlot) && 'au-cell--split',
      orientation === 'side' && 'au-cell--side'
    ),
    content: (
      <>
        {halves.map(({ i: pi }, n) => (
          <ClueHalf
            key={pi}
            pi={pi}
            n={n}
            count={halves.length}
            placement={draft.placements[pi]}
            isSel={pi === sel}
            editable={editable}
            onSelect={onSelect}
            setDragging={setDragging}
            options={counts?.get(pi)}
            inWords={inWords}
          />
        ))}
        {showSlot && (
          // Mouse only; the keyboard has "Add second clue here" in the clue form.
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation()
              onAddSecondClue({ r, c })
            }}
            className="au-slot"
          >
            <Spoken>{copy.slotLabel}</Spoken>
            <span aria-hidden="true">{copy.slot}</span>
          </button>
        )}
        {halves.map(
          ({ i: pi, arrow }, n) =>
            arrow && (
              <Arrow
                key={pi}
                entry={arrow.arrowDirection}
                turn={arrow.turnDirection}
                slot={n}
                orientation={orientation}
              />
            )
        )}
      </>
    ),
  }
}

// A cell's quarter of its picture. Column 0 of the picture is its right half, as in the grid.
const pictureStyle = (image, r, c) => ({
  backgroundImage: `url("${imageUrl(image.src)}")`,
  backgroundSize: '200% 200%',
  backgroundPosition: `${c === image.c ? '100%' : '0%'} ${r === image.r ? '0%' : '100%'}`,
})

// The picture is the clue, so no text is drawn over it, only its answer's arrow.
function pictureCell({ r, c, picture, here, info, ctx }) {
  const { draft, sel, copy, missingPictures } = ctx
  const missing = missingPictures.has(picture.src)
  const selected = draft.placements[sel]
  const isSelected = selected != null && picture.placement === selected
  return {
    kind: cx(
      'au-cell--picture',
      r === picture.r ? 'au-cell--picture-top' : 'au-cell--picture-bottom',
      c === picture.c ? 'au-cell--picture-right' : 'au-cell--picture-left',
      isSelected && 'au-cell--picture-active',
      missing && 'au-cell--picture-missing'
    ),
    style: pictureStyle(picture, r, c),
    content: (
      <>
        <Spoken>
          {copy.picture}
          {missing && `, ${copy.pictureMissing}`}
          {here.length > 0 && draft.placements[here[0]].path.length === 0 && ` ${copy.needsPath}`}
        </Spoken>
        {missing && r === picture.r && c === picture.c && (
          <span aria-hidden="true" className="au-missing">
            !
          </span>
        )}
        {(info.clues ?? []).map((cl) => (
          <Arrow
            key={cl.placement.id}
            entry={cl.arrowDirection}
            turn={cl.turnDirection}
            slot={0}
            orientation="single"
          />
        ))}
      </>
    ),
  }
}

function answerCell(info, { marks, step, copy }) {
  // Cells hold the regular letter (a crossing may sit mid-word in another answer).
  const { placement, index } = info.entries[0]
  const raw = answerLetters(placement.snapshot.answer)[index] ?? ''
  const letter = normalizeLetter(raw) ?? raw
  return {
    kind: cx('au-cell--answer', marks),
    content: (
      <>
        <Spoken>{letter ? copy.letter : copy.noLetter} </Spoken>
        {letter}
        {step}
      </>
    ),
  }
}

// An empty or answer cell, with its place on the selected path.
function pathCell(r, c, info, ctx) {
  const { selPathOrder, nextKeys, copy } = ctx
  const order = selPathOrder.get(cellKey(r, c))
  const onPath = order !== undefined
  const step = onPath && (
    <>
      <span aria-hidden="true" className="au-order">
        {order}
      </span>
      <Spoken>, {copy.pathStep(order)}</Spoken>
    </>
  )
  const next = !onPath && ctx.mode === 'clues' && !ctx.readOnly && nextKeys.has(cellKey(r, c))
  const marks = cx(onPath && 'au-cell--path', next && 'au-cell--next')
  if (info.type === 'answer') return answerCell(info, { marks, step, copy })
  return {
    kind: marks,
    content: (
      <>
        <Spoken>{copy.empty}</Spoken>
        {step}
      </>
    ),
  }
}

export function describeCell(r, c, ctx) {
  const { draft, analysis, renderBoard, cluesAt, copy } = ctx
  if (draft.cells[r][c].role === 'block') return { kind: 'au-cell--block', content: <Spoken>{copy.block}</Spoken> }

  const info = analysis ? getCellInfo(renderBoard, analysis, r, c, { rtl: true }) : { type: 'empty' }
  const here = cluesAt(r, c)
  const picture = pictureAt(draft.placements, r, c)
  if (picture) return pictureCell({ r, c, picture, here, info, ctx })
  if (here.length > 0) return clueCell({ r, c, here, info, ctx })

  return pathCell(r, c, info, ctx)
}
