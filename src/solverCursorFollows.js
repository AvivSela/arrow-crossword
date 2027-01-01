// A stand-in for useKeepCursorInView that records each follow(). Apart from the harness, which imports the hook
// under test: the mock factory that loads this file must not.
export const follows = []
export const keepThroughZoom = () => {}
export const useKeepCursorInView = () => ({
  follow: (options) => follows.push(options?.ifHidden ? 'ifHidden' : 'always'),
  keepThroughZoom,
  typing: 'typing',
})
