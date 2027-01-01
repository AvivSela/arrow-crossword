// @ts-check
import { FEATURED_BOARD_ID } from '../siteConfig'
import { useListedBoards } from '../useListedBoards'

// The board the home page's buttons open: the featured one if it is listed, else the first /play lists.
// board is null while the list loads, and when there is none; boards and failed are the list's own.
export function useHeroBoard() {
  const { boards, failed } = useListedBoards()
  const board = boards?.find((b) => b.id === FEATURED_BOARD_ID) ?? boards?.[0] ?? null
  return { board, boards, failed }
}
