import { GAME_NAME_EN } from '../siteConfig'

// English copy deck; same shape as he.js.
const en = {
  dir: 'ltr',
  langName: 'English',
  switchTo: 'עברית',
  skip: 'Skip to content',
  nav: { label: 'Main navigation', how: 'How to play', faq: 'FAQ', cta: 'Play now' },
  logo: { alt: GAME_NAME_EN },
  hero: {
    eyebrow: 'Hebrew arrow crosswords',
    title: 'Solve a crossword. Together.',
    sub: 'The clues sit inside the grid, an arrow shows where the answer runs, and one link lets friends solve with you in real time. No sign-up.',
    primary: 'Play now',
    secondary: 'How does it work?',
    note: 'Free, in your browser, phone included',
    imgAlt: 'An arrow crossword board with two players filling it in together',
  },
  shots: {
    title: 'What it looks like',
    items: [
      { key: 'solve', caption: 'The clue in the cell, an arrow toward the answer' },
      { key: 'together', caption: 'More players, each with their own chip' },
      { key: 'pencil-check', caption: 'Pencil for doubts, check for certainty' },
      { key: 'solved', caption: 'Board complete!' },
    ],
  },
  explain: {
    title: 'What is an arrow crossword?',
    body: 'An arrow crossword has no clue list on the side. The clue is written in a cell, and its arrow points to where the answer begins. The answer can run straight, or even bend along the way.',
    steps: ['The clue', 'The arrow', 'The answer'],
    alt: 'Diagram: a clue cell, an arrow, and an answer winding through adjacent cells',
  },
  features: {
    title: "What's inside",
    items: [
      {
        key: 'together',
        title: 'Solve together, live',
        text: 'Every letter anyone types shows up for everyone within seconds. You can see who else is in.',
      },
      {
        key: 'link',
        title: 'One link is all it takes',
        text: 'Send the link by chat or anywhere else and friends land right on the board.',
      },
      {
        key: 'no-signup',
        title: 'No sign-up',
        text: 'No account, no password. You get a random name for the session and start.',
      },
      { key: 'pencil', title: 'Pencil mode', text: 'Not sure? Write in gray, and switch to ink once you are.' },
      {
        key: 'check',
        title: 'Check and reveal',
        text: 'Check whether your letters are right, or reveal one when you are really stuck.',
      },
      {
        key: 'phone',
        title: 'Works on your phone',
        text: 'The board and keyboard are made for touch, so you can solve from the couch.',
      },
    ],
  },
  how: {
    title: 'Three steps and you are in',
    steps: [
      { title: 'Pick a puzzle', text: 'Browse the list and choose a board.' },
      { title: 'Invite friends', text: 'Tap the invite button and share the link. You can also solve solo.' },
      {
        title: 'Solve it together',
        text: 'Fill in letters, check, and wait for the celebration when the board is complete.',
      },
    ],
  },
  picker: {
    title: 'Choose a board',
    loading: 'Loading puzzles…',
    empty: 'No puzzles here yet. Come back soon.',
    error: "We couldn't load the puzzles.",
    retry: 'Try again',
  },
  board: {
    loading: 'Loading puzzle…',
    error: "We couldn't load the puzzle.",
    retry: 'Try again',
    missing: "This puzzle isn't available right now.",
    back: 'Back to puzzles',
    size: 'Board size:',
    start: 'Start a new game',
    starting: 'Starting…',
    startFailed: "We couldn't start a game. Try again.",
    published: 'Published, unlisted. Share this link.',
    copy: 'Copy link',
    copied: 'Copied ✓',
    copyPrompt: 'Copy this link:',
  },
  faq: {
    title: 'FAQ',
    items: [
      { q: 'Do I need to sign up?', a: 'No. Open a board and start. Every session gets a random name.' },
      { q: 'How much does it cost?', a: 'Nothing. No payments and no ads for now.' },
      {
        q: 'How do I invite friends?',
        a: 'Inside the board, tap the invite button and share the link. Anyone who opens it joins the same session.',
      },
      {
        q: 'How many people can solve together?',
        a: 'No fixed limit has been set. We will update this if one appears.',
      },
      {
        q: 'How is it different from a regular crossword?',
        a: 'There is no "across" and "down" list. The clue sits in a cell, and the arrow shows where the answer continues, sometimes bending.',
      },
      {
        q: 'Can I play on my phone?',
        a: 'Yes, it is a website that works in the browser, phone included. There is no app to download.',
      },
      {
        q: 'Is my progress saved?',
        a: "Yes, the session's board is saved on the server. Go back to the same link and carry on.",
      },
      {
        q: 'What is pencil mode?',
        a: 'Gray letters that are easy to change. Once you are sure, write in ink. A board counts as solved by the ink letters only.',
      },
      {
        q: 'What happens to my data?',
        a: 'Almost nothing is kept: a random name in your browser and the state of the board. Details on the {privacy} page.',
        privacyLabel: 'privacy policy',
      },
      { q: 'I found a mistake in a clue', a: 'We would love to know: {email}.' },
    ],
  },
  cta: { title: 'A crossword is waiting', sub: 'One link, a few friends, and a pleasant hour.', button: 'Play now' },
  footer: {
    tagline: 'Hebrew arrow crosswords, solved together.',
    privacy: 'Privacy policy',
    terms: 'Terms of use',
    storage: 'Browser storage',
    navLabel: 'Legal and contact links',
    accessibility: 'Accessibility',
    contact: 'Contact',
    copy: (year) => `© ${year} ${GAME_NAME_EN}. All rights reserved.`,
  },
}

export default en
