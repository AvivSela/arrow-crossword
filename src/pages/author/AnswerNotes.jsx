// @ts-check
// Under the answer field: its clashes, the alphabet, the letter count and the key that leads back to the grid.

import { answerLetters } from '../../boardRender'
import { cx } from '../../cx'
import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'

/**
 * @param {{
 *   problems: string[],
 *   problemsId: string,
 *   notHebrew: boolean,
 *   errorId: string,
 *   answer: string,
 *   length: number,
 *   readOnly: boolean,
 *   hintId: string,
 * }} props
 */
export default function AnswerNotes(props) {
  const { problems, problemsId, notHebrew, errorId, answer, length, readOnly, hintId } = props
  const { form: a } = useAuthorCopy()
  const letterCount = answerLetters(answer).length
  return (
    <>
      {problems.length > 0 && (
        <span id={problemsId} className="au-error">
          {problems.map((text) => (
            <span key={text} className="au-clash">
              {text}
            </span>
          ))}
        </span>
      )}
      {notHebrew && (
        <span id={errorId} role="alert" className="au-error">
          <Msg m={{ key: 'answerNotHebrew' }} />
        </span>
      )}
      <span className={cx('au-state', !notHebrew && letterCount === length ? 'au-state--ok' : 'au-state--bad')}>
        {a.letters(letterCount, length)}
      </span>
      {!readOnly && (
        <span id={hintId} className="au-hint au-keys">
          {a.backHint}
        </span>
      )}
    </>
  )
}
