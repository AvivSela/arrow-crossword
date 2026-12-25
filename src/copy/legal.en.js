import { CONTACT_EMAIL, GAME_NAME_EN, OPERATOR_ADDRESS, OPERATOR_NAME } from '../siteConfig'

// DRAFT legal texts, English; same shape and facts as legal.he.js. Not legal advice.
// [REVIEW] = needs a lawyer; [ASSUMPTION] = not verified in the code.
const legalEn = {
  updatedLabel: 'Last updated',
  updated: '2026-12-26 [REVIEW: real effective date]',
  draftNote:
    'Draft: this text has not been reviewed by a professional. Clauses marked [REVIEW] need legal review before launch.',
  privacy: {
    title: 'Privacy policy',
    intro: `This explains what data is kept when you use ${GAME_NAME_EN}, where, and who receives it. We describe only what the site actually does.`,
    sections: [
      {
        id: 'who',
        h: 'Who we are',
        p: [`Operator: ${OPERATOR_NAME}, ${OPERATOR_ADDRESS}. [REVIEW]`, `Privacy contact: ${CONTACT_EMAIL}.`],
      },
      {
        id: 'collect',
        h: 'What data is collected',
        ul: [
          'Random session name: a number picked automatically for each participant. It is stored in your browser (`localStorage`, key `player:<session id>`) together with a random browser id, and shared with the other participants of the session while you are connected (Supabase Realtime Presence). The square you are on is shared with them in the same way (Supabase Realtime Broadcast). Neither is stored in a server table.',
          'Session progress: ink and pencil letters, check marks, completion time, and creation and last-activity timestamps. Stored in the database (Supabase) against the session id and the board, not against an account or a person.',
          'Use of Reveal: when you, or other players while you are connected, reveal letters, your browser keeps (`localStorage`, key `solver:reveals:<session id>`) the squares you revealed and the time of your last visit, so the marks and the finish message stay after a reload. The entry is removed when the site loads more than 90 days after your last visit to the session.',
          'Unsaved letters: while a letter you typed has not been confirmed by the server (for example when you are offline), your browser keeps it (`localStorage`, key `solver:unsaved:<session id>`), so it is not lost on a reload. It is removed once the letter is saved, refused by the server, or dropped because the square was changed by someone else or the game was finished. Otherwise (for example when the game was deleted) it is removed when the site loads more than 90 days after the entry was last changed.',
          'Language choice: key `landing:lang` in your browser `localStorage` only.',
          'Last unfinished game: the board id, session id and board title are kept in your browser `localStorage` (key `solver:last-game:v1`), so the site can offer you a way back to it.',
          'Request logs: when your browser loads the site, the board list or a session, it contacts our web host (Cloudflare) and database provider (Supabase), who may log your IP address, browser type and request time. We have not turned on request logging of our own at our web host. The providers keep internal logs that we do not control. Our web host also asks your browser (Network Error Logging) to send it a report when a connection to the site fails. [REVIEW]',
          'If you choose to sign in with Google (optional): Supabase stores your email address and basic Google profile details (which may include your name and a picture address), a sign-in token is kept in your browser, and we store which boards you liked and when. [REVIEW]',
          'Puzzle authors (the board list at `/me/boards`, the clue bank at `/me/clues` and the board editor under `/author`), in addition: your board drafts, published boards and clue bank are saved on the server, and a local copy of drafts is kept in the browser. A published board carries an opaque account id that anyone can read: it holds no name or email, but it links boards by the same author. [REVIEW]',
          'Pictures that authors upload for clues are kept in public storage: anyone who has a file’s address can view it, even before the board is published. The site stores a cropped, resized copy without the photo’s metadata (such as location). [REVIEW]',
          'Moderation: moderators appointed by the operator can review published boards with their title, description, clues and answers and a shortened account id, and list, unlist or take them down. We keep a record of each decision: the board, its title, the action, the time and the moderator’s account id. [REVIEW: retention, and whether an author must be told the reason for a take-down]',
        ],
      },
      {
        id: 'not-collect',
        h: 'What we do not collect',
        ul: [
          'You need no account to solve, share or join a puzzle, and solving asks for no name or email. Signing in with Google is optional. Your account is not recorded in a session, and other players do not see its details. [REVIEW]',
          'We found no ads, analytics or cross-site tracking in the site code. The site sets no cookies of its own. Our database provider (Supabase) may set a security cookie named `__cf_bm` on its own domain, used to tell people from automated traffic. [REVIEW]',
          'Fonts are hosted by us and not loaded from Google, so visiting a page sends nothing to Google because of fonts.',
        ],
      },
      {
        id: 'basis',
        h: 'Purposes and legal basis',
        p: [
          'We use data to run the service (syncing the session between participants and saving progress) and for security and abuse prevention. If you sign in, we also use your account details to keep the boards you liked and your own boards on your account. [REVIEW] We will not add a non-essential tracker without updating this policy and asking for consent where required. [REVIEW: GDPR art. 6 basis and Israeli Privacy Protection Law]',
        ],
      },
      {
        id: 'recipients',
        h: 'Who receives data',
        ul: [
          'Supabase: the database, realtime and sign-in service. Server region: Frankfurt, Germany (eu-central-1). [REVIEW: international transfer and contractual clauses]',
          'Cloudflare: web hosting. The site is served from Cloudflare’s global network, so a request is usually handled by a location near you. [REVIEW: international transfer and contractual clauses]',
          'Google: only if you choose to sign in with Google. [REVIEW]',
        ],
      },
      {
        id: 'retention',
        h: 'How long data is kept',
        p: [
          'A session is deleted automatically after 90 days in which nothing was typed or changed in it, solved games included. There is no user-initiated deletion. [REVIEW]',
          'To prevent abuse we count how many sessions and changes come from each IP address. Only a scrambled (hashed) form of the address is stored, and it is deleted within two days. [REVIEW]',
          'Account data (account details, liked boards, drafts and clue bank) is kept until you ask us to delete your account. You can remove a like by unliking, and delete a draft under “My boards” (/me/boards). An uploaded picture is kept until the operator removes it; deleting a clue or a board does not delete its picture. [REVIEW]',
        ],
      },
      {
        id: 'storage',
        h: 'Browser storage',
        p: [
          'The site sets no cookies of its own. Our database provider (Supabase) may set a security cookie named `__cf_bm` on its own domain, used to tell people from automated traffic. The keys kept in your browser are listed on the Browser storage page (/storage).',
        ],
      },
      {
        id: 'rights',
        h: 'Your rights',
        p: [
          `You can ask to access, correct or delete data, or object to its processing, and complain to the supervisory authority. Write to ${CONTACT_EMAIL} and we will reply within one month. Because sessions are not linked to a person, please include the link to the session. [REVIEW: rights under the Israeli Protection of Privacy Law, 1981 (Amendment 13) and GDPR; whether a database registration or privacy officer is needed]`,
          `To delete your account, write to ${CONTACT_EMAIL} from the account’s email address. We will delete the account, your likes, your clue bank, your drafts and the pictures you uploaded that no remaining board or other author uses. Published boards stay playable without an owner, or are taken down if you ask; a taken-down board is no longer shown but may remain in our database. [REVIEW]`,
        ],
      },
      {
        id: 'security',
        h: 'Security',
        p: [
          'Data is stored in a database with row-level security, and the site and the services it connects to are reached over encrypted connections (HTTPS). No system is 100% secure. Likes are private to your account: other users cannot see them, and there is no public count. [REVIEW] Anyone who holds a session link can view and edit that session.',
        ],
      },
      {
        id: 'children',
        h: 'Children',
        p: ['The service is not intended for children under 13. [ASSUMPTION: 13+] [REVIEW]'],
      },
      {
        id: 'changes',
        h: 'Changes to this policy',
        p: ['We will update this document and its date when the policy changes.'],
      },
    ],
  },
  terms: {
    title: 'Terms of use',
    intro: `Use of ${GAME_NAME_EN} is subject to these terms.`,
    sections: [
      {
        id: 'accept',
        h: 'Acceptance and who may use it',
        p: [
          'Using the site means you accept the terms. The service is for people aged 13 and over. [ASSUMPTION: 13+] [REVIEW]',
        ],
      },
      {
        id: 'service',
        h: 'The service',
        p: [
          'A browser game, free of charge [ASSUMPTION: free]. It is provided "as is", and features may change or be removed.',
        ],
      },
      {
        id: 'sessions',
        h: 'Shared sessions',
        p: [
          'Anyone with a session link can join it and edit it. Do not share a link with anyone you do not want in. We cannot recover a lost link.',
          'An account is optional, is for people aged 13 and over, and can be deleted on request: your likes, clue bank, drafts and unused pictures are then deleted, and published boards stay playable without an owner, or are taken down if you ask. A newly published board does not appear in the board list until the operator or a moderator lists it, and they may unlist or take down a published board. [REVIEW]',
        ],
      },
      {
        id: 'use',
        h: 'Acceptable use',
        p: [
          'No automated tools that harm the service, no attacks on it, and no attempts to read data that is not yours.',
        ],
      },
      {
        id: 'content',
        h: 'Content',
        p: [
          'Puzzles and clues are the operator’s content or licensed content. Personal, non-commercial use only; no scraping or republishing. [REVIEW]',
          'By uploading a picture you confirm that you have the right to use and publish it, and that it is not unlawful or offensive. The operator may remove any picture. Other authors who copy a published board can use its pictures. [REVIEW]',
        ],
      },
      {
        id: 'ip',
        h: 'Intellectual property',
        p: [
          'The name, logo, design and code belong to the operator. [REVIEW]',
          'ipuz is a trademark of Puzzazz, Inc., used with permission',
        ],
      },
      {
        id: 'liability',
        h: 'Disclaimers and limitation of liability',
        p: [
          'The service is provided without warranties of any kind, and the operator’s liability is limited to the extent Israeli law permits. [REVIEW]',
        ],
      },
      {
        id: 'termination',
        h: 'Termination and suspension',
        p: ['We may suspend or block abusive use of the service. [REVIEW]'],
      },
      {
        id: 'law',
        h: 'Governing law and venue',
        p: [
          `Israeli law applies, with jurisdiction in the courts of Israel. [ASSUMPTION] [REVIEW] For comments and complaints: ${CONTACT_EMAIL}.`,
        ],
      },
      {
        id: 'changes',
        h: 'Changes',
        p: ['We will update the terms and their date when they change.'],
      },
    ],
  },
  storage: {
    title: 'Browser storage',
    intro:
      'The site sets no cookies of its own. Our database provider (Supabase) may set a security cookie named `__cf_bm` on its own domain, used to tell people from automated traffic. The site keeps in your browser only what it needs to work, and you can clear all of it in your browser settings.',
    sections: [
      {
        id: 'keys',
        h: 'What is stored',
        ul: [
          '`player:<session id>`: your name in a session (random, or the one you chose) and a random browser id, so you keep the same name when you return to a game. Needed for the service to work. The entry includes the session id, which is what opens the game. It is removed after 30 days without use, or once the game is solved.',
          '`landing:lang`: the page language you chose (Hebrew or English).',
          '`solver:zoom:v1`: the board zoom level on this device.',
          '`solver:reveals:<session id>`: the squares you revealed in that session, or only the fact that letters were revealed in it, and the time of your last visit. This keeps the marks and the finish message after a reload. The entry is removed when the site loads more than 90 days after your last visit to the session.',
          '`solver:unsaved:<session id>`: letters you typed in that session that are not saved yet: for each, the square, the letter (ink or pencil), what the square held before, and the time the entry was last changed. It lets them be sent after a reload. The entry includes the session id, which is what opens the game. A letter is removed once it is saved, refused by the server, or dropped because the square was changed by someone else or the game was finished. Otherwise (for example when the game was deleted) the entry is removed when the site loads more than 90 days after it was last changed.',
          '`solver:last-game:v1`: the last game you started and have not finished (board id, session id and board title), so the site can offer you a way back to it. The session id opens the game, so anyone using this browser can enter it. The entry is replaced when you start another game, and removed when the game is opened and is solved or no longer exists.',
          'If you sign in: the Supabase sign-in token (`sb-…-auth-token`) and, during sign-in, temporary keys that start the same way and end in `code-verifier`. They may remain in the browser if sign-in is not completed. [REVIEW]',
          'Puzzle authors: draft copies (`author:draft` and `author:draft:<board id>`). They are deleted when you sign out.',
        ],
      },
      {
        id: 'consent',
        h: 'Consent',
        p: [
          'This storage is needed for the site to work, so there is no consent banner. If we ever add analytics, ads or a non-essential third-party script, we will update this page and ask for consent. [REVIEW: whether storing the language choice and zoom level counts as essential]',
        ],
      },
    ],
  },
  accessibility: {
    title: 'Accessibility statement',
    updated: 'DD.MM.YYYY [REVIEW: date of the last accessibility review]',
    intro: `We want ${GAME_NAME_EN} to be usable by as many people as possible, including people with disabilities. This statement says what has been checked and what has not. We do not claim conformance with any WCAG level or with Israeli Standard 5568. [REVIEW: which standard and level the Israeli accessibility regulations require for this service, and the exact legal wording]`,
    sections: [
      {
        id: 'scope',
        h: 'What this statement covers',
        p: [
          'The home page, this page, the contact page, and the privacy, terms and browser-storage pages, in Hebrew and English.',
          'It does not yet cover the board list (/play), the board pages, the puzzle grid itself (the solver), the board editor (under /author) or the personal page (/me, including “My boards” at /me/boards and “My clues” at /me/clues). They have not been through the checks below. [VERIFY]',
        ],
      },
      {
        id: 'checked',
        h: 'What was checked',
        ul: [
          'Automated test: axe-core, run through Playwright with its WCAG 2.0 and 2.1 level A and AA rules plus its best-practice rules, reports no violations on the pages listed above, in both languages, at the time of the last run. Automated tools find only part of the problems. [VERIFY: record the date and axe-core version]',
          'Contrast: the colour-contrast rule of that test reports no failures. The main text and background pairs were also computed by hand and are at or above 4.5:1. [VERIFY: keep the measured pairs and date]',
          'Zoom and reflow: an automated test confirms that these pages do not scroll horizontally at a viewport width of 320 and of 640 CSS pixels (what a 1280 pixel window shows at 400% and 200% zoom).',
          'Keyboard: an automated test confirms that the first Tab stop is the “skip to content” link and that it jumps to the main content. Everything else relies on native links, buttons and expandable `details` elements with a visible focus outline. [VERIFY: a manual keyboard pass over every page]',
          'Language and direction: each page declares its language and direction (Hebrew right-to-left, English left-to-right) and updates them when you switch language.',
          'Motion: the tilt of headings, transitions and smooth scrolling are switched off when your system asks for reduced motion. [VERIFY: test with the system setting turned on]',
        ],
      },
      {
        id: 'not-checked',
        h: 'What has not been checked',
        ul: [
          'No screen-reader testing (NVDA, VoiceOver, TalkBack) has been done. [VERIFY]',
          'No testing with people with disabilities has been done.',
          'Some images on the home page are still placeholders. Their descriptions will be reviewed when the final images are added.',
        ],
      },
      {
        id: 'limits',
        h: 'Known limitations',
        ul: [
          'The puzzle is a visual grid with clues inside cells and arrows. There is no text-only version of a puzzle. [VERIFY]',
          'The solver grid exposes rows and answer cells with their position, letter and clue, but clue buttons are separate Tab stops and the arrow keys skip clue cells, so only answer cells can be explored as a grid. [VERIFY]',
          'When you use Check, wrong letters are marked by a red tint and a striped bar until the letter changes, and right letters briefly by a green tint and a ✓. Screen readers are told how many letters are right and wrong, but not which squares are marked. [VERIFY]',
          'The solver does not announce another player’s changes to a screen reader, except on the square you are on and a note that letters were revealed. [VERIFY]',
          'The site needs JavaScript to run.',
        ],
      },
      {
        id: 'contact',
        h: 'Report a problem or ask for help',
        p: [
          `If something is hard to use, write to ${CONTACT_EMAIL} (see also the Contact page) and say which page and what device or assistive technology you use. We will try to offer another way to get the same thing.`,
          `Accessibility coordinator: ${OPERATOR_NAME}. [REVIEW: Israeli regulations require naming an accessibility coordinator with contact details; add the person's name and phone number]`,
          'Expected reply time: [ASSUMPTION: a few working days] [REVIEW: complaint procedure and legal wording]',
        ],
      },
    ],
  },
  contact: {
    title: 'Contact',
    intro:
      'Write to us about a bug, a mistake in a clue, a privacy request, an accessibility problem or anything else. There is no contact form and this page collects no data.',
    nameLabel: 'Name',
    emailLabel: 'Email',
    responseLabel: 'Expected reply time',
    response: '[ASSUMPTION: a few working days]',
    sections: [
      {
        id: 'about',
        h: 'What to include',
        p: [
          'For a clue mistake, include the puzzle title and the clue. For a privacy request, include the link to the session, because sessions are not tied to a person. To delete an account, write from the account’s email address. See the privacy policy.',
        ],
      },
    ],
  },
}

export default legalEn
