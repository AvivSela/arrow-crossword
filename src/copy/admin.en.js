// English copy for the moderation page (/admin); same shape as admin.he.js.

const en = {
  loading: 'Loading…',
  cancel: 'Cancel',
  retry: 'Retry',
  backToPuzzles: 'Back to puzzles',
  signInPrompt: 'Sign in to continue.',
  notFound: 'Page not found.',
  loadError: "Couldn't load the boards.",
  title: 'Catalog moderation',
  tabs: { label: 'Board lists', queue: (n) => `Queue (${n})`, all: 'All boards' },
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
  actionFailed: "The action didn't go through:",
}

export default en
