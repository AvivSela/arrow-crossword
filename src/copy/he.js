// @ts-check
import { GAME_NAME } from '../siteConfig'

// Hebrew copy, the source for the other languages.
// Tokens in FAQ answers: {email} and {privacy} are replaced by Faq.jsx with a link.
const he = {
  dir: 'rtl',
  langName: 'עברית',
  switchTo: 'English',
  skip: 'דלגו לתוכן',
  skipToBoard: 'דלגו ללוח',
  nav: { label: 'ניווט ראשי', lastGame: 'המשחק האחרון שלי', cta: 'שחקו עכשיו' },
  logo: { alt: GAME_NAME },
  account: {
    label: 'חשבון',
    signIn: 'התחברות עם Google',
    mine: 'האזור שלי',
    signOut: 'התנתקות',
    draftWarning: 'בחלק מהטיוטות יש שינויים שלא נשמרו בחשבון. ההתנתקות תמחק אותם מהדפדפן הזה.',
    signOutAnyway: 'להתנתק בכל זאת',
    cancel: 'ביטול',
    signOutFailed: 'לא הצלחנו להתנתק. נסו שוב.',
    signInFailed: 'ההתחברות לא הושלמה. נסו שוב.',
  },
  me: {
    title: 'האזור שלי',
    prompt: 'כדי לראות את הלוחות וההגדרות שלכם ואת התשבצים שאהבתם צריך להתחבר.',
    signedInAs: 'מחוברים בחשבון',
    loading: 'טוענים…',
    nav: { label: 'אזורים', liked: 'אהבתי', boards: 'הלוחות שלי', clues: 'ההגדרות שלי' },
    liked: {
      empty: 'עוד לא סימנתם תשבצים. לחצו על הלב ליד תשבץ כדי לשמור אותו כאן.',
      browse: 'לרשימת התשבצים',
    },
  },
  likes: {
    /** @param {string} title */
    label: (title) => `לב לתשבץ: ${title}`,
    prompt: 'כדי לשמור תשבצים שאהבתם צריך להתחבר.',
    close: 'לא עכשיו',
    failed: 'לא הצלחנו לשמור את השינוי. נסו שוב.',
    limit: 'הגעתם למגבלת התשבצים השמורים (500).',
    loadFailed: 'לא הצלחנו לטעון את התשבצים שאהבתם.',
  },
  hero: {
    eyebrow: 'תשבץ חצים בעברית',
    title: 'התשחץ שפותרים ביחד',
    pageTitle: 'התשחץ שפותרים ביחד', // the browser tab
    sub: 'שולחים קישור בוואטסאפ ופותרים יחד, כל אחד מהטלפון שלו.',
    primary: 'פותחים תשחץ ומזמינים',
    secondary: 'מתחילים לבד',
    note: 'חינם, בלי הרשמה ובלי פרסומות', // TODO(owner): confirm free, no ads
    all: 'לכל התשחצים',
    demoName: 'הדגמה',
    demoPause: 'השהיית ההדגמה',
    demoKeys: 'Tab יוצא מהלוח. החצים עוברים בין המשבצות.',
    noBoard: 'אין כרגע תשחץ לפתוח.',
    offline: 'אין חיבור לאינטרנט. התחברו ונסו שוב.',
  },
  together: {
    title: 'פותרים ביחד',
    text: 'לכל שחקן סמן בצבע משלו, ויש עשרה צבעים.',
    boardAlt: 'ארבע משבצות בתשחץ, בכל אחת הסמן של שחקן אחר',
  },
  gift: {
    title: 'תשחץ במתנה',
    text: 'תשחץ אישי ליום הולדת, לחתונה או לפרידה',
    button: 'רוצה כזה',
    message: 'היי, אשמח לתשחץ אישי במתנה',
  },
  picker: {
    title: 'בוחרים תשבץ',
    loading: 'טוענים תשבצים…',
    empty: 'עוד אין תשבצים כאן. אפשר ליצור את הראשון.',
    emptyAction: 'יצירת תשבץ',
    error: 'לא הצלחנו לטעון את התשבצים.',
    retry: 'נסו שוב',
  },
  board: {
    loading: 'טוענים תשבץ…',
    error: 'לא הצלחנו לטעון את התשבץ.',
    retry: 'נסו שוב',
    missing: 'התשבץ הזה לא נמצא.',
    back: 'חזרה לתשבצים',
    size: 'גודל התשבץ:',
    start: 'התחילו משחק חדש',
    resume: 'המשיכו את המשחק',
    starting: 'מתחילים…',
    startFailed: 'לא הצלחנו להתחיל משחק. נסו שוב.',
    startThrottled: 'נפתחו הרבה משחקים בזמן קצר. נסו שוב מאוחר יותר.',
    published: 'התשבץ פורסם ואינו בקטלוג. שתפו את הקישור.',
    copy: 'העתקת קישור',
    copied: 'הועתק ✓',
    copyPrompt: 'העתיקו את הקישור:',
  },
  notFound: 'הדף לא נמצא.',
  pageFailed: 'לא הצלחנו לטעון את הדף.',
  solver: {
    noSession: 'המשחק לא נמצא.',
    newSession: 'התחילו משחק חדש בתשבץ הזה',
    prevClue: 'ההגדרה הקודמת',
    nextClue: 'ההגדרה הבאה',
    clueHint: 'לחצו על משבצת או על הגדרה כדי להתחיל',
    syncError: 'לא הצלחנו לשמור את כל השינויים. ממשיכים לנסות.',
    syncThrottled: 'יש יותר מדי שינויים בבת אחת, ולכן השמירה מתעכבת. ממשיכים לנסות.',
    syncRejected: 'לא הצלחנו לשמור שינוי, והוא בוטל.',
    syncOverwritten: 'שינוי שלא נשמר בוטל, כי המשבצת השתנתה בינתיים.',
    syncOverwrittenMany: 'שינויים שלא נשמרו בוטלו, כי המשבצות השתנו בינתיים.',
    /** @param {string} letter @param {boolean} pencil @param {number} row @param {number} col */
    lostLetter: (letter, pencil, row, col) =>
      `${letter ? `האות ${letter}${pencil ? ' בעיפרון' : ''}` : 'מחיקה'}, שורה ${row}, עמודה ${col}`,
    /** @param {number} n */
    lostMore: (n) => (n === 1 ? 'ועוד משבצת אחת' : `ועוד ${n} משבצות`),
    goToCell: 'מעבר למשבצת',
    syncFinished: 'המשחק כבר הסתיים, ושינוי שלא נשמר בוטל.',
    checkFailed: 'לא הצלחנו לשתף את תוצאת הבדיקה. נסו לבדוק שוב.',
    finishRejected: 'לא הצלחנו לשמור את סיום המשחק.',
    syncSaved: 'כל השינויים נשמרו.',
    cellPending: 'טרם נשמר',
    picture: 'תמונת רמז',
    enlarge: 'הגדלת התמונה',
    close: 'סגירה',
    dismiss: 'סגירה',
    solvedLine: 'פתרתם! ✓',
    completedLine: 'התשבץ הושלם ✓',
    inputLabel: 'הקלידו אות לתשובה',
    keysHint: 'Tab עובר למילה הבאה, Esc יוצא מהרשת, ואז Shift+Tab חוזר לסרגל הכלים.',
    wrongKeyboard: 'המקלדת לא בעברית: עברו למקלדת עברית כדי להקליד.',
    /** @param {number} n @param {number} of @param {string | undefined} letter @param {boolean} pencil */
    square: (n, of, letter, pencil) =>
      `משבצת ${n} מתוך ${of}, ${letter ? `${letter}${pencil ? ' בעיפרון' : ''}` : 'ריקה'}`,
    grid: 'רשת התשבץ',
    /** @param {number[]} lengths */
    wordLengths: (lengths) => `אורכי המילים: ${lengths.join(', ')}`,
    /**
     * @param {number} row
     * @param {number} col
     * @param {string | undefined} letter
     * @param {boolean} pencil
     * @param {string | undefined} pending
     * @param {string[]} clues
     * @param {string[]} [players]
     * @param {boolean} [revealed]
     */
    cellLabel: (row, col, letter, pencil, pending, clues, players = [], revealed = false) =>
      [
        `שורה ${row}, עמודה ${col}`,
        letter ? `${letter}${pencil ? ' בעיפרון' : ''}` : 'ריקה',
        revealed && 'נחשפה',
        pending,
        clues.length > 0 && `הגדרה: ${clues.join('; ')}`,
        players.length > 0 && `גם כאן: ${players.join(', ')}`,
      ]
        .filter(Boolean)
        .join(', '),
    pencil: 'עיפרון',
    pencilTitle: 'מצב עיפרון (Alt+P)',
    zoom: 'זום',
    zoomOut: 'הקטנה',
    zoomIn: 'הגדלה',
    zoomReset: 'איפוס הגודל',
    zoomLevels: { fit: 'מצומצם', comfortable: 'רגיל', large: 'גדול' },
    check: 'בדיקה',
    reveal: 'חשיפה',
    /** @param {{ right: number, wrong: number, skipped: number, penciled: string[] }} result */
    checkResult: ({ right, wrong, skipped, penciled }) =>
      [
        right + wrong > 0 && `נכונות: ${right}, שגויות: ${wrong}`,
        skipped > 0 && `לא נבדקו כי לא נשמרו: ${skipped}`,
        penciled.length > 0 && 'עיפרון לא נבדק',
      ]
        .filter(Boolean)
        .join(', ') || 'אין אותיות לבדיקה',
    cell: 'משבצת',
    word: 'מילה',
    wholeBoard: 'כל התשבץ',
    checkBoard: 'בדיקת כל התשבץ',
    confirmReveal: { cell: 'לחשוף את המשבצת?', word: 'לחשוף את המילה?' },
    confirmRevealAll: {
      cell: 'לחשוף את המשבצת? האות תופיע אצל כל מי שבמשחק.',
      word: 'לחשוף את המילה? האותיות יופיעו אצל כל מי שבמשחק.',
    },
    fullNotSolved: 'התשבץ מלא, אבל יש טעות',
    pencilNotCounted: 'יש אותיות בעיפרון, הן עדיין לא נספרות',
    revealedByOther: 'נחשפו אותיות על ידי שחקן אחר',
    revealedLegend: 'אות שנחשפה',
    revealConfirm: 'לחשוף',
    cancel: 'ביטול',
    menu: 'תפריט',
    newOnBoard: 'משחק חדש בתשבץ הזה',
    leaveWarning: 'הקישור הנוכחי ימשיך לעבוד, אבל חברים שנמצאים בו לא יעברו למשחק החדש.',
    toList: 'חזרה לתשבצים',
    invite: 'הזמינו חברים',
    inviteTitle: 'הזמינו חברים לפתור יחד',
    whatsapp: 'שליחה בוואטסאפ',
    inviteCopied: "הקישור הועתק, הדביקו בצ'אט",
    inviteCopyFailed: 'לא הצלחנו להעתיק. העתיקו את הקישור מכאן:',
    /** @param {string | null} [title] */
    inviteMessage: (title) => ['בואו לפתור איתי תשבץ', title?.trim()].filter(Boolean).join(': '),
    you: 'השם שלי:',
    /** @param {string} name */
    youLabel: (name) => `השם שלי: ${name}, לחיצה לשינוי שם`,
    /** @param {string} name */
    playerLabel: (name) => `שחקן ${name}`,
    nameLabel: 'השם שלך',
    save: 'שמירה',
    nameErrors: {
      empty: 'צריך להקליד שם',
      /** @param {number} max */
      long: (max) => `עד ${max} תווים`,
      invalid: 'אותיות, ספרות ורווחים בלבד',
      taken: 'השם תפוס',
    },
    /** @param {number} max */
    nameHint: (max) => `עד ${max} תווים: אותיות, ספרות ורווחים`,
    /** @param {string} from @param {string} to */
    nameClash: (from, to) => `השם "${from}" נתפס על ידי מישהו אחר, קיבלת את השם ${to}`,
    solved: 'פתרתם!',
    completed: 'התשבץ הושלם!',
    viewGrid: 'הציגו את התשבץ',
    playAgain: 'שחקו שוב',
  },
  faq: {
    title: 'שאלות נפוצות',
    items: [
      {
        q: 'מה זה תשחץ?',
        a: 'בתשחץ אין רשימת הגדרות בצד. ההגדרה כתובה בתוך משבצת, והחץ מצביע על המקום שבו התשובה מתחילה. התשובה יכולה ללכת ישר, ואפילו לפנות באמצע.',
      },
      { q: 'צריך להירשם כדי לשחק?', a: 'לא. נכנסים לתשחץ ומתחילים. בכל משחק מקבלים שם אקראי.' },
      // TODO(owner): confirm "free, no ads" (also in hero.note).
      { q: 'כמה זה עולה?', a: 'שום דבר. אין תשלום ואין פרסומות כרגע.' },
      {
        q: 'איך מזמינים חברים?',
        a: 'כשפותחים תשחץ בכפתור "פותחים תשחץ ומזמינים", נפתח חלון לשליחת הקישור בוואטסאפ או להעתקתו. בכל שלב אפשר גם ללחוץ בתוך התשחץ על "הזמינו חברים". כל מי שפותח את הקישור מצטרף לאותו משחק.',
      },
      // TODO(owner): the app sets no limit per game, but the Supabase plan caps realtime connections for the whole
      // site (200 on the free plan). Confirm the plan before promising more than this.
      {
        q: 'כמה אנשים יכולים לפתור יחד?',
        a: 'לא קבענו מגבלה למשחק. יש עשרה צבעים לשחקנים, ומעבר לזה הצבעים חוזרים.',
      },
      {
        q: 'מה ההבדל מתשבץ רגיל?',
        a: 'אין הגדרות "אופקי" ו"אנכי" ברשימה. ההגדרה בתוך משבצת, והחץ מראה לאן התשובה ממשיכה, ולפעמים היא מתעקלת.',
      },
      { q: 'אפשר לשחק בטלפון?', a: 'כן, זה אתר שעובד בדפדפן, גם בנייד. אין אפליקציה להורדה.' },
      {
        q: 'האם ההתקדמות נשמרת?',
        a: 'כן, התשחץ של המשחק נשמר בשרת. חוזרים לאותו קישור וממשיכים. משחק שלא הוקלד בו דבר 90 יום נמחק.',
      },
      {
        q: 'מה זה מצב עיפרון?',
        a: 'אותיות באפור שאפשר לשנות בקלות. כשבטוחים, כותבים בדיו. תשחץ נחשב פתור רק לפי אותיות הדיו.',
      },
      {
        q: 'מה קורה עם המידע שלי?',
        a: 'כמעט כלום נשמר: שם אקראי בדפדפן ומצב התשחץ. אם בוחרים להתחבר עם Google (לא חובה), נשמרים גם פרטי החשבון והתשחצים שאהבתם. פרטים בעמוד {privacy}.',
        privacyLabel: 'מדיניות הפרטיות',
      },
      { q: 'מצאתי טעות בהגדרה', a: 'נשמח לדעת: {email}.' },
    ],
  },
  footer: {
    tagline: 'תשבצי חצים בעברית, לפתור ביחד.',
    privacy: 'מדיניות פרטיות',
    terms: 'תנאי שימוש',
    storage: 'אחסון בדפדפן',
    navLabel: 'קישורים משפטיים ויצירת קשר',
    accessibility: 'הצהרת נגישות',
    contact: 'יצירת קשר',
    /** @param {number} year */
    copy: (year) => `© ${year} ${GAME_NAME}. כל הזכויות שמורות.`,
  },
}

export default he
