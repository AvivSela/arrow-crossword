// @ts-check
import InviteDialog from '../InviteDialog'
import PictureViewer from '../PictureViewer'
import SolvedOverlay from '../SolvedOverlay'

/** @import { ComponentProps } from 'react' */
/** @import { SiteCopy, Snapshot } from '../types.js' */

// What opens over the solver page: the large picture, the invite dialog and the solved dialog.
/**
 * @param {{
 *   t: SiteCopy,
 *   title: string,
 *   viewing: Snapshot | null,
 *   onCloseViewer: () => void,
 *   invite: { open: boolean, close: () => void },
 *   celebrate: boolean,
 *   solvedDialog: Omit<ComponentProps<typeof SolvedOverlay>, 't'>,
 * }} props
 */
export function SolverOverlays({ t, title, viewing, onCloseViewer, invite, celebrate, solvedDialog }) {
  return (
    <>
      {/* Outside the clue bar, which is a live region. */}
      {viewing && (
        <PictureViewer
          t={t}
          // Only a picture clue has the button that opens this.
          image={/** @type {string} */ (viewing.image)}
          description={viewing.clue}
          alt={viewing.clue || t.solver.picture}
          onClose={onCloseViewer}
        />
      )}
      <InviteDialog t={t} title={title} open={invite.open} onClose={invite.close} />
      {celebrate && <SolvedOverlay t={t} {...solvedDialog} />}
    </>
  )
}
