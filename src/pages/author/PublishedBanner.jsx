// @ts-check
// Above a board that is no longer a draft: why it is read-only, the owner's fork button and stale clues.

import { useAuthorCopy } from './authorCopy'
import { BTN, BTN_GHOST } from './ui'

/**
 * @param {{
 *   row: Pick<import('../../dbTypes.js').BoardsRow, 'status' | 'listed'>,
 *   canFork: boolean,
 *   forking: boolean,
 *   onFork: () => void,
 *   stale: ReturnType<typeof import('./draftState').staleClues>,
 *   refreshing: string,
 *   onRefresh: (placementId: string) => void,
 * }} props
 */
export default function PublishedBanner({ row, canFork, forking, onFork, stale, refreshing, onRefresh }) {
  const a = useAuthorCopy()
  const e = a.editor
  return (
    <div role="status" className="au-banner">
      <span>
        {row.status === 'published'
          ? e.publishedReadOnly(row.listed)
          : e.otherReadOnly(a.boards.status[row.status] ?? row.status)}
      </span>
      {canFork && (
        <button type="button" onClick={onFork} disabled={forking} className={BTN}>
          {a.boards.fork}
        </button>
      )}
      {stale.map((s) => (
        <div key={s.id} className="au-stale">
          <span>
            {e.staleClue(s.n)} “<bdi>{s.from}</bdi>” {e.staleDiffers} (“<bdi>{s.to}</bdi>”).
          </span>
          <button type="button" onClick={() => onRefresh(s.id)} disabled={!!refreshing} className={BTN_GHOST}>
            {e.refresh}
          </button>
        </div>
      ))}
    </div>
  )
}
