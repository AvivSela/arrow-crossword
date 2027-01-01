// @ts-check
import { answerCellClass, answerCellLabel } from './gridText'
import { cx } from '../cx'

/** @import { CellInfo, SiteCopy } from '../types.js' */
/** @typedef {{ clientId: string, name: string, mark: string, slot?: string }} Peer another player on a cell */

// Where other players are: a ring in the first one's colour and a marker for each, so colour is not the only sign.
// Hidden from screen readers: the cell's label names them.
/** @param {{ players: Peer[] }} props */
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

// A typed letter, in its player's colour where that is shown, or else the pencil letter.
/** @param {{ letter?: string, pencilLetter?: string, theirSlot?: string }} props */
function CellLetter({ letter, pencilLetter, theirSlot }) {
  if (!letter) return pencilLetter ? <span className="sv-pencil">{pencilLetter}</span> : null
  return <span className={cx('sv-letter', theirSlot && `sv-letter--theirs sv-peer--${theirSlot}`)}>{letter}</span>
}

/**
 * @param {{
 *   info: Extract<CellInfo, { type: 'answer' }>,
 *   r: number,
 *   c: number,
 *   activePid?: string,
 *   inWord: boolean,
 *   isCursor?: boolean | null,
 *   isRight?: boolean,
 *   isWrong?: boolean,
 *   isPending: boolean,
 *   revealed: boolean,
 *   letter?: string,
 *   pencilLetter?: string,
 *   theirSlot?: string,
 *   here: Peer[],
 *   pendingText?: string,
 *   lang?: string,
 *   pictureText: string,
 *   cellLabel: SiteCopy['solver']['cellLabel'],
 *   wordLengthsText: SiteCopy['solver']['wordLengths'],
 *   onSelectCell: (r: number, c: number) => void,
 *   keepFocus: (e: import('react').MouseEvent) => void,
 * }} props
 */
export function AnswerCell({
  info,
  r,
  c,
  activePid,
  inWord,
  isCursor,
  isRight,
  isWrong,
  isPending,
  revealed,
  letter,
  pencilLetter,
  theirSlot,
  here,
  pendingText,
  lang,
  pictureText,
  cellLabel,
  wordLengthsText,
  onSelectCell,
  keepFocus,
}) {
  const label = answerCellLabel({
    cellLabel,
    row: r + 1,
    col: c + 1,
    letter,
    pencilLetter,
    pendingText: isPending ? pendingText : '',
    entries: info.entries,
    activePid,
    pictureText,
    wordLengthsText,
    players: here,
    revealed,
  })
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- answer cells are a pointer shortcut only: a keyboard user selects a word via its clue button (Enter/Space) and then moves with arrows/Tab in the hidden input, so a tab stop on every cell would only add noise.
    <div
      id={`sv-cell-${r}-${c}`}
      role="gridcell"
      aria-colindex={c + 1}
      aria-label={label}
      aria-selected={isCursor ? 'true' : undefined}
      lang={lang}
      onMouseDown={keepFocus}
      onClick={() => onSelectCell(r, c)}
      className={answerCellClass({ inWord, isCursor, isRight, isWrong, isPending })}
    >
      <CellLetter letter={letter} pencilLetter={pencilLetter} theirSlot={theirSlot} />
      {revealed && <span className="sv-reveal-mark" aria-hidden="true" />}
      {here.length > 0 && <PeerCursor players={here} />}
    </div>
  )
}
