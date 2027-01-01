// @ts-check
// Importing a board from an ipuz file: the button with its file input and refusal, and the preview card.

import { useId, useRef, useState } from 'react'
import { hasVisibleText } from '../../clueBankRules'
import { MAX_TITLE_LENGTH } from '../../validateBoard'
import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'
import { BTN, BTN_GHOST } from './ui'

/** @import { Message } from './Msg' */
/** @import { readImportFile } from './readImportFile' */
/** @typedef {Extract<Awaited<ReturnType<typeof readImportFile>>, { title: string }>} Preview */

const MAX_FIELDS_SHOWN = 10
const MAX_FIELD_LENGTH = 40

// Belongs in an .au-bar: the help line and the refusal take lines of their own.
/**
 * @param {{
 *   buttonRef?: import('react').Ref<HTMLButtonElement>,
 *   disabled?: boolean,
 *   refusal?: { key: string, clue?: { n: number, text: string } } | null,
 *   onFile: (file: File) => void,
 * }} props
 */
export function ImportFile({ buttonRef, disabled, refusal, onFile }) {
  const a = useAuthorCopy()
  const input = useRef(/** @type {HTMLInputElement | null} */ (null))
  const help = useId()
  return (
    <>
      <button
        type="button"
        ref={buttonRef}
        disabled={disabled}
        aria-describedby={help}
        onClick={() => /** @type {HTMLInputElement} */ (input.current).click()}
        className={BTN_GHOST}
      >
        {a.boards.import.button}
      </button>
      {/* No `accept`: phones may grey out an extension they do not know. */}
      <input
        ref={input}
        type="file"
        hidden
        onChange={(e) => {
          const file = /** @type {FileList} */ (e.target.files)[0]
          e.target.value = '' // the same file can be chosen again
          if (file) onFile(file)
        }}
      />
      <p id={help} className="au-hint au-line">
        {a.boards.import.help}
      </p>
      {refusal && (
        <p role="alert" className="au-error">
          {refusal.clue && (
            <>
              <bdi>{a.issues.clue(refusal.clue.n, refusal.clue.text)}</bdi>:{' '}
            </>
          )}
          <Msg m={{ key: refusal.key }} />
        </p>
      )}
    </>
  )
}

// The names come from the file: cut without splitting a surrogate pair, and only the first few.
/** @param {{ names: string[] }} props */
function LeftOutFields({ names }) {
  const a = useAuthorCopy().boards.import
  const shown = names
    .map((name) => name.slice(0, MAX_FIELD_LENGTH).replace(/\p{Surrogate}$/u, ''))
    .filter(hasVisibleText)
  if (shown.length === 0) return null
  const more = shown.length - MAX_FIELDS_SHOWN
  return (
    <p>
      {a.fields}{' '}
      {shown.slice(0, MAX_FIELDS_SHOWN).map((name, i) => (
        <span key={i}>
          {i > 0 && ', '}
          <bdi dir="ltr">{name}</bdi>
        </span>
      ))}
      {more > 0 && ` ${a.more(more)}`}
    </p>
  )
}

// `preview` is what readImportFile resolved; `busy` while it is being saved.
/**
 * @param {{
 *   preview: Preview,
 *   busy?: boolean,
 *   error?: Message | null,
 *   onImport: (title: string) => void,
 *   onCancel: () => void,
 * }} props
 */
export function ImportPreview({ preview, busy, error, onImport, onCancel }) {
  const a = useAuthorCopy()
  const copy = a.boards.import
  const { draft, leftOut, bankCount, pendingCount } = preview
  const [title, setTitle] = useState(preview.title)
  const heading = useId()
  const summary = useId()
  const submit = useRef(/** @type {HTMLButtonElement | null} */ (null))
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        // A submit by Enter from the title would lose focus when the input is disabled.
        ;/** @type {HTMLButtonElement} */ (submit.current).focus()
        onImport(title)
      }}
      noValidate
      aria-labelledby={heading}
      aria-describedby={summary}
      className="lp-card au-form"
    >
      <h2 id={heading} className="lp-h3 au-line">
        {copy.heading}
      </h2>
      <label className="au-field au-field--grow">
        {a.boards.form.title}
        <input
          value={title}
          disabled={busy}
          maxLength={MAX_TITLE_LENGTH}
          dir="auto"
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the card opens on a user's choice; focus is the expected result
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          className="au-input"
        />
      </label>
      <div id={summary} className="au-line">
        <p>
          <bdi>
            {draft.rows}×{draft.cols}
          </bdi>
          , {copy.clues(draft.placements.length)}
        </p>
        {bankCount > 0 && <p>{copy.bank(bankCount)}</p>}
        {pendingCount > 0 && <p>{copy.pending(pendingCount)}</p>}
        {leftOut.pictures.length > 0 && <p>{copy.pictures(leftOut.pictures)}</p>}
        <LeftOutFields names={leftOut.fields} />
        {leftOut.formatting && <p>{copy.formatting}</p>}
        {leftOut.titleCut && <p>{copy.titleCut}</p>}
        {leftOut.descriptionCut && <p>{copy.descriptionCut}</p>}
      </div>
      <div className="au-bar">
        {/* aria-disabled rather than disabled, so that it keeps focus; the page ignores a second press. */}
        <button type="submit" ref={submit} aria-disabled={busy} className={BTN}>
          {busy ? copy.importing : copy.confirm}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className={BTN_GHOST}>
          {a.cancel}
        </button>
      </div>
      {error && (
        <p role="alert" className="au-error">
          <Msg m={error} />
        </p>
      )}
    </form>
  )
}
