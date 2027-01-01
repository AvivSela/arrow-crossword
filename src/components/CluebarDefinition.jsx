// @ts-check
import { wordLengths } from '../boardRender'
import { imageUrl } from '../boardImages'
import { keepFocus } from '../useSolverCursor'

/** @import { Placement, SiteCopy } from '../types.js' */

// The word lengths of an answer of several words, as `(4, 2)`. Right to left, with the space after the comma, or
// `4,2` would read backwards. Screen readers get `text` instead, as a new node for each clue.
/**
 * @param {{ id: string | undefined, lengths: number[], text: SiteCopy['solver']['wordLengths'],
 *   lang: 'he' | 'en' }} props
 */
function WordLengths({ id, lengths, text, lang }) {
  return (
    <>
      <span className="sv-enum" dir="rtl" aria-hidden="true">
        {`(${lengths.join(', ')})`}
      </span>
      <span key={id} className="lp-sr" lang={lang}>
        {text(lengths)}
      </span>
    </>
  )
}

// Text, or a picture button that shows it large, with the description (cut at two lines; the large view has all).
// `onEnlarge` gets the click, to tell a pointer from a keyboard.
/**
 * @param {{ placement: Placement, t: SiteCopy, lang: 'he' | 'en',
 *   onEnlarge: (e: import('react').MouseEvent<HTMLButtonElement>) => void }} props
 */
export function CluebarDefinition({ placement, t, lang, onEnlarge }) {
  const { snapshot } = placement
  const lengths = wordLengths(snapshot.answer)
  const note = lengths.length > 1 && (
    <WordLengths id={placement.id} lengths={lengths} text={t.solver.wordLengths} lang={lang} />
  )
  // Inside a text clue, so it follows the last line; the no-break space keeps it with the last word.
  if (!snapshot.image)
    return (
      <span lang="he">
        {snapshot.clue}
        {note && '\u00a0'}
        {note}
      </span>
    )
  return (
    <>
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={onEnlarge}
        className="sv-btn sv-cluebar-enlarge"
        aria-label={t.solver.enlarge}
      >
        <img className="sv-cluebar-picture" src={imageUrl(snapshot.image)} alt="" />
        <span className="sv-cluebar-badge" aria-hidden="true">
          ⤢
        </span>
      </button>
      <span className="sv-cluebar-desc" lang={snapshot.clue ? 'he' : undefined}>
        {snapshot.clue || t.solver.picture}
      </span>
      {/* Outside the description, whose two-line cut would hide it. */}
      {note}
    </>
  )
}
