// @ts-check
// The owner's Publish button on a draft, and its confirmation.

import { useAuthorCopy } from './authorCopy'
import { BTN, BTN_GHOST } from './ui'

// Why Publish is disabled, the first reason that applies.
/** @param {{ errors: number, unsaved?: boolean, pending: number }} props */
function PublishHint({ errors, unsaved = false, pending }) {
  const e = useAuthorCopy().editor
  if (errors > 0) return <span>{e.fixErrors(errors)}</span>
  if (unsaved) return <span>{e.waitingSave}</span>
  return pending > 0 && <span>{e.savedOnLeave}</span>
}

/**
 * @param {{
 *   confirming: boolean,
 *   onConfirming: (confirming: boolean) => void,
 *   onPublish: () => void,
 *   publishing: boolean,
 *   confirmDisabled: boolean,
 *   blocked: boolean,
 *   buttonRef: import('react').Ref<HTMLButtonElement>,
 *   errors: number,
 *   unsaved: boolean,
 *   pending: number,
 * }} props
 */
export default function PublishBar(props) {
  const { confirming, onConfirming, onPublish, publishing, confirmDisabled, blocked, buttonRef } = props
  const { errors, unsaved, pending } = props
  const a = useAuthorCopy()
  const e = a.editor
  return (
    <div className="au-bar">
      {confirming ? (
        <>
          <span>{e.publishWarning}</span>
          <button type="button" onClick={onPublish} disabled={confirmDisabled} className={BTN}>
            {publishing ? e.publishing : e.publish}
          </button>
          <button
            type="button"
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the confirmation opens on a user click; focus the safe choice
            autoFocus
            onClick={() => onConfirming(false)}
            disabled={publishing}
            className={BTN_GHOST}
          >
            {a.cancel}
          </button>
          <PublishHint errors={errors} pending={pending} />
        </>
      ) : (
        <>
          <button type="button" ref={buttonRef} onClick={() => onConfirming(true)} disabled={blocked} className={BTN}>
            {e.publish}
          </button>
          <PublishHint errors={errors} unsaved={unsaved} pending={pending} />
        </>
      )}
    </div>
  )
}
