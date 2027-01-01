// @ts-check
// Above the grid of a draft page: the way back, what an import left out, edits found in this browser, and the
// save state or the conflict warning.

import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { useAuthorCopy } from './authorCopy'
import { noticeKind } from './draftState'
import Msg from './Msg'
import SaveProblemBar from './SaveProblemBar'
import { BTN, BTN_GHOST } from './ui'

/** @import { ReactNode } from 'react' */
/** @import { Status } from './draftAutosave.js' */
/** @import { Message } from './Msg' */
/** @import { Imported } from './useDraftRestore' */
/** @import { SaveProblem } from './useSaveProblem' */

/**
 * @typedef {{
 *   status: Status,
 *   noCopy: boolean,
 *   detail: object | null,
 *   onReload: () => void,
 *   onOverwrite: () => void,
 *   overwriteFailed: boolean,
 * }} SaveStateProps
 * @typedef {SaveStateProps & {
 *   readOnly: boolean,
 *   restorable: object | null,
 *   onRestore: () => void,
 *   onDiscard: () => void,
 *   sessionRejected: boolean,
 *   imported: Imported | null,
 *   onDismissImported: () => void,
 *   problem: SaveProblem | null,
 * }} DraftNoticeProps
 */

// A banner that takes focus when it appears, so that it is read out and in view; role="alert" would announce it twice.
/** @param {{ className: string, text: ReactNode, children: ReactNode }} props */
function FocusedNotice({ className, text, children }) {
  const group = useRef(/** @type {HTMLDivElement | null} */ (null))
  const textId = useId()
  useEffect(() => /** @type {HTMLDivElement} */ (group.current).focus(), [])
  return (
    <div ref={group} role="group" aria-labelledby={textId} tabIndex={-1} className={className}>
      <span id={textId}>{text}</span>
      {children}
    </div>
  )
}

/** @param {Imported & { onDismiss: () => void }} props */
function ImportNotice({ pictures, textKept, onDismiss }) {
  const e = useAuthorCopy().editor
  return (
    <FocusedNotice
      className="au-banner au-banner--warn"
      text={
        <>
          {pictures.length > 0 && e.importedPictures(pictures)} {!textKept && e.importTextLost}
        </>
      }
    >
      <button type="button" onClick={onDismiss} className={BTN_GHOST}>
        {e.dismiss}
      </button>
    </FocusedNotice>
  )
}

// A reload keeps the scroll position, which can leave this notice above the screen.
/** @param {{ onRestore: () => void, onDiscard: () => void }} props */
function RestoreNotice({ onRestore, onDiscard }) {
  const e = useAuthorCopy().editor
  return (
    <FocusedNotice className="au-banner" text={e.restorable}>
      <button type="button" onClick={onRestore} className={BTN}>
        {e.restore}
      </button>
      <button type="button" onClick={onDiscard} className={BTN_GHOST}>
        {e.discard}
      </button>
    </FocusedNotice>
  )
}

// The save state, or the warning that takes its place.
/**
 * @param {SaveStateProps & {
 *   kind: NonNullable<ReturnType<typeof noticeKind>>,
 *   warningRef: (element: HTMLElement | null) => void,
 * }} props
 */
function SaveState({ kind, warningRef, status, noCopy, detail, onReload, onOverwrite, overwriteFailed }) {
  const { signIn } = useAuth()
  const a = useAuthorCopy()
  const e = a.editor

  if (kind === 'deleted') {
    return (
      <div ref={warningRef} tabIndex={-1} role="alert" className="au-banner au-banner--warn">
        <span>{e.deleted}</span>
      </div>
    )
  }
  if (kind === 'conflict') {
    return (
      <div ref={warningRef} tabIndex={-1} role="alert" className="au-banner au-banner--warn">
        <span>{e.conflict}</span>
        {noCopy && <span>{e.noLocalCopy}</span>}
        <button type="button" onClick={onReload} className={BTN}>
          {e.reload}
        </button>
        <button type="button" onClick={onOverwrite} className={BTN_GHOST}>
          {e.overwrite}
        </button>
        {overwriteFailed && <span className="au-error">{a.messages.rereadFailed}</span>}
      </div>
    )
  }
  if (kind === 'sessionRejected') {
    // Signing in redirects and comes back here, where the browser copy is offered. Never sign out first:
    // that deletes the copy (ADR 0034).
    return (
      <div ref={warningRef} tabIndex={-1} role="alert" className="au-banner au-banner--warn">
        <span>{e.sessionRejected}</span>
        {noCopy && <span>{e.noLocalCopy}</span>}
        <button type="button" onClick={signIn} className={BTN}>
          {a.signIn.button}
        </button>
      </div>
    )
  }
  return (
    <p ref={warningRef} tabIndex={-1} role="status" className="au-savestate">
      {/* 'conflict' and 'deleted' have their own kind above */}
      {e.status[/** @type {keyof typeof e.status} */ (status)]}
      {status === 'error' && detail && (
        <>
          {/* the autosave only sets message descriptors */}: <Msg m={/** @type {Message} */ (detail)} />
        </>
      )}
      {noCopy && status !== 'saved' && <> {e.noLocalCopy}</>}
    </p>
  )
}

/** @param {DraftNoticeProps} props */
export default function DraftNotice(props) {
  const { readOnly, restorable, onRestore, onDiscard, imported, onDismissImported, problem } = props
  // The element of the save state or the warning, whichever is shown.
  const [warning, setWarning] = useState(/** @type {HTMLElement | null} */ (null))
  const a = useAuthorCopy()
  const back = useRef(/** @type {HTMLAnchorElement | null} */ (null))
  const kind = noticeKind(props)

  function dismissImported() {
    ;/** @type {HTMLAnchorElement} */ (back.current).focus() // the button goes with the notice
    onDismissImported()
  }
  return (
    <>
      <Link ref={back} to="/me/boards">
        {a.backToBoards}
      </Link>
      {imported && <ImportNotice {...imported} onDismiss={dismissImported} />}
      {!readOnly && restorable && <RestoreNotice onRestore={onRestore} onDiscard={onDiscard} />}
      {kind && <SaveState {...props} kind={kind} warningRef={setWarning} />}
      {!readOnly && problem && <SaveProblemBar problem={problem} warning={warning} />}
    </>
  )
}
