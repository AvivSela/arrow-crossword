// @ts-check
// English copy for the moderation page (/admin); same shape as admin.he.js.

/** @import { AdminCopy } from '../types.js' */

/** @satisfies {AdminCopy} */
const en = {
  loading: 'Loading…',
  cancel: 'Cancel',
  retry: 'Retry',
  backToPuzzles: 'Back to puzzles',
  signInPrompt: 'Sign in to continue.',
  notFound: 'Page not found.',
  loadError: "Couldn't load the boards.",
  title: 'Catalog moderation',
  tabs: { label: 'Board lists', queue: (n) => `Queue (${n})`, all: 'All boards', pictures: 'Pictures' },
  emptyQueue: 'Nothing is waiting for review.',
  emptyAll: 'No published boards yet.',
  untitled: '(untitled)',
  owner: 'Author',
  description: 'Description:',
  noOwner: 'none',
  state: { listed: 'listed', unlisted: 'unlisted', removed: 'removed', waiting: 'waiting for review' },
  noClues: 'This board has no clues.',
  picture: (n) => `Picture ${n}`,
  pictureProblem: {
    checking: 'Checking the picture…',
    animated: 'Warning: this picture is animated, so players may see frames you have not seen.',
    type: 'Warning: this file is not a WebP or JPEG picture.',
    unchecked: "Couldn't check this picture.",
  },
  open: 'Open board page',
  list: 'List',
  keepListed: 'Keep listed',
  unlist: 'Unlist',
  keepUnlisted: 'Keep unlisted',
  remove: 'Take down',
  confirmRemove:
    'Take this board down? Its page and session links will show not-found from the next load (open tabs keep playing until reloaded), its likes are deleted for good, and it can only be restored in the database.',
  stale: 'The board changed since this list was loaded.',
  reload: 'Reload the list',
  reloadError: "Couldn't reload the list, so it may be out of date. Saved decisions are kept.",
  truncated: (shown, total) => `Only ${shown} of ${total} boards were loaded. The counts and lists are incomplete.`,
  pictureOf: (owner) => `Picture by ${owner}`,
  boardStatus: { published: 'published', removed: 'taken down' },
  usedByClues: (n) => `${n} ${n === 1 ? 'clue' : 'clues'} in the clue bank carry it`,
  unusedPicture: 'No board and no clue uses this picture.',
  heldByDrafts: (n) =>
    `${n} ${n === 1 ? 'draft board holds' : 'draft boards hold'} this picture. Drafts are private, so they are not listed.`,
  confirmDrafts: (n) =>
    `${n === 1 ? 'A draft still uses it' : `${n} drafts still use it`}, and the author's ${n === 1 ? 'draft' : 'drafts'} will show a missing picture.`,
  storageTotal: (n, size) => `${n} ${n === 1 ? 'picture' : 'pictures'}, ${size}`,
  unusedOnly: 'Unused pictures only (at least a day old)',
  noPictures: 'No pictures.',
  loadMore: 'Load more',
  picturesLoadError: "Couldn't load the pictures.",
  removeUnusedOf: (name) => `Delete unused pictures of ${name}`,
  nothingToRemove: (name) => `${name} has no unused pictures.`,
  confirmBatch: (name, n, size) =>
    `Delete ${n} unused ${n === 1 ? 'picture' : 'pictures'} of ${name} (${size}) for good?`,
  deletePicture: 'Delete',
  confirmDelete: 'Delete this picture file for good?',
  confirmTakeDown: (boards, clues) =>
    `Take this picture down? ${boards} published ${boards === 1 ? 'board' : 'boards'} that use it are taken down, ${clues} ${clues === 1 ? 'clue' : 'clues'} that carry it are deleted from the clue bank, and the file is deleted for good.`,
  pictureActionFailed: "The picture action didn't go through:",
  cacheNote:
    'Deleted files can still show from caches for up to an hour (a year for files uploaded before this version).',
  actionFailed: "The action didn't go through:",
}

export default en
