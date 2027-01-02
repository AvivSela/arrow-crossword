// @ts-check
// Hebrew copy for the author pages (the editor under /author, and My boards and My clues on /me).
// Gender-neutral: nouns and infinitives rather than imperatives.
import site from './he'
import { MAX_SIZE } from '../boardRender'
import { MAX_ANSWER_LENGTH, MAX_CLUE_LENGTH } from '../clueBankRules'
import { MAX_PLACEMENTS } from '../validateBoard'

/**
 * What a rule's wording may mention, read from the placement it is about.
 * @typedef {{ letters: number, cells: number, noPath: boolean, maxAnswer: number, maxPerCell: number,
 *   kept?: boolean }} RuleDetails
 */

const he = {
  lang: 'he',
  loading: 'טוען…',
  cancel: 'ביטול',
  retry: 'ניסיון נוסף',
  myBoards: 'הלוחות שלי',
  backToBoards: '→ הלוחות שלי',
  backToPuzzles: 'חזרה לתשבצים',
  pageMissing: 'הדף לא נמצא.',
  boardMissing: 'הלוח לא נמצא.',
  boards: {
    loadError: 'לא הצלחנו לטעון את הלוחות.',
    newBoard: 'לוח חדש',
    form: {
      title: 'כותרת',
      rows: 'שורות',
      cols: 'עמודות',
      create: 'יצירה',
      /** @param {number} max */
      sizeHint: (max) => `גודל מ־1 עד ${max}`,
      /** @param {number} max */
      sizeError: (max) => `השורות והעמודות צריכות להיות מספר שלם מ־1 עד ${max}.`,
    },
    import: {
      button: 'ייבוא מקובץ',
      help: `אפשר לייבא תשבצי חצים בפורמט ipuz, עד ${MAX_SIZE}×${MAX_SIZE}, כמו הקבצים שמייצאים מהעורך.`,
      heading: 'ייבוא לוח',
      /** @param {number} n */
      clues: (n) => (n === 1 ? 'הגדרה אחת' : `${n} הגדרות`),
      /** @param {number} n */
      bank: (n) =>
        n === 1
          ? 'הגדרה אחת מהקובץ תהיה ב"ההגדרות שלי". אם היא כבר נמצאת שם היא לא תוכפל, ואם היא בארכיון היא תשוחזר.'
          : `${n} הגדרות מהקובץ יהיו ב"ההגדרות שלי". הגדרות שכבר נמצאות שם לא יוכפלו, והגדרות מהארכיון ישוחזרו.`,
      /** @param {number} n */
      pending: (n) =>
        n === 1
          ? 'הגדרה אחת לא מלאה או לא תקינה. היא תיובא, ואפשר לתקן אותה בעורך.'
          : `${n} הגדרות לא מלאות או לא תקינות. הן ייובאו, ואפשר לתקן אותן בעורך.`,
      /** @param {number[]} numbers */
      pictures: (numbers) =>
        numbers.length === 1
          ? `אי אפשר להשתמש כאן בתמונה של הגדרה ${numbers[0]}, והיא לא תיובא.`
          : `אי אפשר להשתמש כאן בתמונות של הגדרות ${new Intl.ListFormat('he').format(numbers.map(String))}, והן לא ייובאו.`,
      fields: 'החלקים האלה בקובץ לא נתמכים ולא ייובאו:',
      /** @param {number} n */
      more: (n) => `ועוד ${n}`,
      formatting: 'עיצוב הטקסט, כמו הדגשה, לא ייובא.',
      titleCut: 'הכותרת הייתה ארוכה מדי וקוצרה.',
      descriptionCut: 'התיאור היה ארוך מדי וקוצר.',
      confirm: 'ייבוא',
      importing: 'מייבא…',
    },
    empty: 'עדיין אין לוחות. אפשר ליצור את הראשון.',
    filter: {
      label: 'סינון',
      all: 'הכול',
      drafts: 'טיוטות',
      published: 'פורסמו',
      none: { drafts: 'אין טיוטות.', published: 'אין לוחות שפורסמו.' },
    },
    untitled: '(בלי כותרת)',
    status: {
      draft: 'טיוטה',
      publishedListed: 'פורסם, בקטלוג',
      publishedUnlisted: 'פורסם, לא בקטלוג',
      removed: 'הוסר',
    },
    justNow: 'הרגע',
    delete: 'מחיקה',
    confirmDelete: 'למחוק את הטיוטה?',
    view: 'צפייה בעורך',
    /** @param {string} title */
    viewLabel: (title) => `צפייה בעורך: ${title}`,
    fork: 'עריכת עותק',
    localEditor: 'עורך מקומי',
  },
  clues: {
    loadError: 'לא הצלחנו לטעון את ההגדרות.',
    clue: 'הגדרה',
    answer: 'תשובה',
    add: 'הוספה',
    search: 'חיפוש',
    searchHint: 'בהגדרות ובתשובות',
    empty: 'עדיין אין הגדרות. אפשר להוסיף את הראשונה למעלה.',
    exists: 'ההגדרה הזאת כבר ברשימה שלכם, והיא מסומנת למטה. לא נוסף דבר.',
    noMatch: 'אין הגדרות מתאימות.',
    /** @param {number} n */
    letters: (n) => (n === 1 ? 'אות אחת' : `${n} אותיות`),
    edit: 'עריכה',
    editLabel: 'עריכת ההגדרה',
    /** @param {number} n @param {number} max */
    count: (n, max) => `${n} / ${max}`,
    /** @param {number} max */
    tooLong: (max) => `ההגדרה מוגבלת ל-${max} תווים.`,
    save: 'שמירה',
    archive: 'העברה לארכיון',
    confirmArchive: 'להעביר את ההגדרה לארכיון?',
    archived: 'הגדרות בארכיון',
    archivedLoadError: 'לא הצלחנו לטעון את הארכיון.',
    noArchived: 'אין הגדרות בארכיון.',
    restore: 'שחזור',
    restored: 'ההגדרה שוחזרה וחזרה לרשימה.',
  },
  editor: {
    loadError: 'לא הצלחנו לטעון את הלוח.',
    heading: 'עריכת לוח',
    zoomControls: {
      zoom: 'זום',
      zoomOut: 'הקטנה',
      zoomIn: 'הגדלה',
      zoomReset: 'איפוס הגודל',
      zoomLevels: { fit: 'מצומצם', comfortable: 'רגיל', large: 'גדול' },
    },
    modes: 'מצב עריכה',
    cellsMode: 'משבצות (חסומה / פתוחה)',
    cluesMode: 'הגדרות ומסלולים',
    hintCells: 'לחיצה על משבצת, או גרירה בעכבר, מחליפה בין חסומה לפתוחה.',
    hintSelected: 'לחיצה על משבצות לפי הסדר בונה את מסלול התשובה. כשהוא שלם, "הארכת המסלול" ממשיכה אותו.',
    hintIdle: 'לחיצה על משבצת פתוחה וריקה מוסיפה הגדרה, ולחיצה על הגדרה פותחת אותה.',
    howToDraw: 'איך מציירים מסלול',
    howToDrawSteps: [
      'לחיצה על משבצות לפי הסדר בונה את מסלול התשובה: הראשונה צמודה למשבצת ההגדרה, והמסלול ממשיך ישר, או פונה פעם אחת מיד אחריה (המשבצות המסומנות).',
      'לחיצה נוספת על המשבצת האחרונה מסירה אותה.',
      'מסלול באורך התשובה הוא שלם: לחיצה לידו מוסיפה הגדרה חדשה, ו"הארכת המסלול" ממשיכה אותו.',
      'אפשר לגרור הגדרה כדי להזיז אותה.',
      'לחיצה על משבצת הגדרה (או על חצי ממנה) פותחת את ההגדרה לעריכה.',
      'לחיצה על משבצת פתוחה וריקה מוסיפה הגדרה נוספת. להגדרה שנייה באותה משבצת בוחרים ב"הוספת הגדרה שנייה כאן" בטופס ההגדרה. במשבצת עם שתי הגדרות, לחיצה נוספת על ההגדרה שנבחרה עוברת לשנייה.',
    ],
    id: 'מזהה',
    title: 'כותרת',
    description: 'תיאור קצר (לא חובה)',
    saveText: 'שמירת הכותרת והתיאור',
    savingText: 'שומר…',
    textReview: 'שמירה של שינוי מחזירה את הלוח לבדיקה של המנחים. לוח ברשימה יוסר ממנה עד שיאשרו אותו.',
    movePicture: 'הזזת התמונה',
    moveUp: 'למעלה',
    moveDown: 'למטה',
    moveRight: 'ימינה',
    moveLeft: 'שמאלה',
    picture: 'תמונה',
    pictureFile: 'קובץ תמונה',
    uploading: 'התמונה עולה…',
    skipUpload: 'פתיחה בלי לחכות (התמונה לא תתווסף)',
    pictureAlt: 'תיאור התמונה (לא חובה)',
    pictureAltMissing: 'כדאי לתאר את התמונה: בלי תיאור, מי שמשתמש בקורא מסך לא יֵדע מה השאלה.',
    pictureAltHint: 'קוראי מסך מקריאים את התיאור לפותרים, ולכן לא כותבים בו את התשובה.',
    replacePicture: 'החלפת התמונה',
    /** @param {number} n */
    confirmShrink: (n) => `הקטנת הלוח תמחק הגדרות (${n}). להמשיך?`,
    confirmClearPath: 'אי אפשר להזיז את המסלול יחד עם ההגדרה. להזיז את ההגדרה ולנקות את המסלול?',
    rows: 'שורות',
    cols: 'עמודות',
    /** @param {number} n */
    errorCount: (n) => (n === 0 ? 'אין שגיאות' : n === 1 ? 'שגיאה אחת' : `${n} שגיאות`),
    status: { saved: 'נשמר', saving: 'שומר…', retrying: 'עדיין לא נשמר: מנסה שוב…', error: 'השמירה נדחתה' },
    sessionRejected: 'עדיין לא נשמר: צריך להתחבר מחדש כדי לשמור.',
    // the bar at the top of the screen, while the warning itself is scrolled out of view
    problem: {
      conflict: 'לא נשמר: הלוח השתנה ממקום אחר',
      deleted: 'לא נשמר: הלוח נמחק',
      sessionRejected: 'לא נשמר: צריך להתחבר מחדש',
      retrying: 'עדיין לא נשמר',
      error: 'השמירה נדחתה',
    },
    showProblem: 'הצגה',
    restorable: 'נמצאו בדפדפן הזה שינויים שלא נשמרו.',
    restore: 'שחזור',
    discard: 'ויתור עליהם',
    conflict:
      'הלוח השתנה ממקום אחר. השינויים שלך נשמרים כאן, אבל לא בשרת. כדי לשמור עותק של מה שעל המסך, אפשר קודם לבחור ב"ייצוא לקובץ" בהמשך הדף.',
    deleted:
      'הלוח נמחק ממקום אחר. אי אפשר לשמור את השינויים שלך, והם יאבדו ביציאה מהדף. כדי לשמור אותם אפשר לבחור ב"ייצוא לקובץ" בהמשך הדף, ולייבא את הקובץ כלוח חדש.',
    noLocalCopy: 'הדפדפן לא מצליח לשמור עותק גיבוי, ולכן יציאה עכשיו תאבד שינויים שלא נשמרו.',
    reload: 'טעינה מחדש',
    confirmReload: 'טעינה מחדש תמחק את השינויים המקומיים שלך, שלא נשמרו בשרת. להמשיך?',
    overwrite: 'דריסה',
    fileHeading: 'קובץ',
    exportFile: 'ייצוא לקובץ',
    exportHelp:
      'גיבוי של הלוח בקובץ ipuz, שאפשר לייבא לכאן בחזרה. התמונות נשמרות כקישורים בלבד. הקובץ כולל את התשובות. ייתכן שתוכנות תשבצים אחרות לא יפתחו את הקובץ, או לא יציגו את החצים והתמונות.',
    exportBlocked: 'לפני הייצוא צריך לבחור אם לשחזר את השינויים שנמצאו.',
    /** @param {boolean | undefined} listed */
    publishedReadOnly: (listed) => `הלוח פורסם, ${listed ? 'בקטלוג' : 'לא בקטלוג'}: הרשת וההגדרות לקריאה בלבד.`,
    /** @param {string} status */
    otherReadOnly: (status) => `מצב הלוח: ${status}. לקריאה בלבד.`,
    /** @param {number} n */
    staleClue: (n) => `הגדרה ${n}:`,
    staleDiffers: 'שונה מהנוסח במאגר שלך',
    refresh: 'רענון נוסח ההגדרה',
    publishWarning:
      'פרסום נועל את הרשת ואת ההגדרות; כדי לשנות אותן בהמשך עורכים עותק. את הכותרת והתיאור אפשר לערוך גם אחר כך. הלוח לא יהיה בקטלוג: רק מי שיש לו קישור יוכל לשחק.',
    publish: 'פרסום',
    publishing: 'מפרסם…',
    /** @param {number} n */
    fixErrors: (n) =>
      n === 1 ? 'כדי לפרסם צריך לתקן את השגיאה שלמעלה.' : `כדי לפרסם צריך לתקן ${n} שגיאות שמופיעות למעלה.`,
    waitingSave: 'מחכים לשמירת הטיוטה.',
    savedOnLeave: 'ההגדרה תישמר במאגר כשתצאו ממנה ("סיום").',
    undoable: { pick: 'ההגדרה הוחלפה.', add: 'נוספה הגדרה.', delete: 'ההגדרה נמחקה.', move: 'ההגדרה הוזזה.' },
    undo: 'ביטול הפעולה',
    dismiss: 'סגירת ההודעה',
    /** @param {number[]} numbers */
    importedPictures: (numbers) =>
      numbers.length === 1
        ? `לא יובאה התמונה של הגדרה ${numbers[0]}.`
        : `לא יובאו התמונות של הגדרות ${new Intl.ListFormat('he').format(numbers.map(String))}.`,
    importTextLost: 'הדפדפן לא הצליח לשמור את הנוסח של ההגדרות שלא נמצאות ב"ההגדרות שלי". הוא עדיין נמצא בקובץ.',
  },
  grid: {
    label: 'רשת הלוח',
    countLegend: 'מספר במשבצת הגדרה: כמה הגדרות שמורות מתאימות למסלול.',
    note: 'מקלדת: החצים עוברים בין משבצות, ו-Enter או רווח פועלים כמו לחיצה. F2 עובר לשדות ההגדרה, ו-Shift+Enter מוסיף הגדרה שנייה למשבצת.',
    block: 'חסומה',
    empty: 'ריקה',
    picture: 'תמונה',
    pictureMissing: 'הקובץ חסר',
    letter: 'אות בתשובה',
    noLetter: 'משבצת תשובה',
    noText: 'ריקה',
    /** @param {number} n */
    pathStep: (n) => `צעד ${n} במסלול הנבחר`,
    /** @param {number} n @param {number} count */
    clueOf: (n, count) => `הגדרה ${n} מתוך ${count}:`,
    needsPath: '(חסר מסלול)',
    /** @param {number} p @param {number} n @param {number} count */
    selected: (p, n, count) => `נבחרה הגדרה ${p}, ${n} מתוך ${count} במשבצת`,
    cluePlaceholder: 'הגדרה…',
    /** @param {number} n */
    options: (n) => (n === 1 ? 'אפשרות אחת' : `${n} אפשרויות`),
    pathMissing: 'מסלול?',
    badShape: 'לא תואם לכללים',
    /** @param {string} a @param {string} b */
    conflict: (a, b) => `אותיות מתנגשות: ${a} ו־${b}`,
    slot: '+ הגדרה',
    slotLabel: 'הוספת הגדרה שנייה למשבצת',
  },
  form: {
    /** @param {number} n */
    legend: (n) => `הגדרה ${n}`,
    /** @param {string} clue */
    dock: (clue) => `${clue} · עריכה`,
    /** @param {number} n @param {number} count */
    inCell: (n, count) => `${n} מתוך ${count} במשבצת`,
    clue: 'הגדרה',
    answer: 'תשובה',
    /** @param {number} n @param {number} cells */
    letters: (n, cells) => `אותיות: ${n} / משבצות במסלול: ${cells}`,
    saving: 'שומר במאגר…',
    fromBank: 'מהמאגר',
    notSaved: 'לא נשמרה במאגר',
    willSave: 'תישמר במאגר כשתצאו מההגדרה',
    willSaveWhenFits: 'תישמר במאגר כשההגדרה תהיה מלאה והתשובה תתאים לנתיב ולאותיות החוצות',
    pick: 'בחירה מההגדרות שלי',
    closePicker: 'סגירה',
    search: 'חיפוש בהגדרות שלי',
    searchHint: 'חיפוש',
    /** @param {number} n */
    noneOfLength: (n) => `אין הגדרות באורך ${n}.`,
    /** @param {number} shown @param {number} total */
    results: (shown, total) =>
      total === 1 ? 'הגדרה אחת' : shown < total ? `מוצגות ${shown} מתוך ${total} הגדרות` : `${total} הגדרות`,
    bankEmpty: 'המאגר עדיין ריק.',
    noMatch: 'אין הגדרות מתאימות.',
    writeNew: 'כתיבת הגדרה חדשה',
    clearSearch: 'ניקוי החיפוש',
    used: 'כבר בלוח',
    clash: 'לא מתאימה להצלבות',
    /** @param {number} n */
    clashCount: (n) => (n === 1 ? 'הגדרה אחת לא מתאימה להצלבות' : `${n} הגדרות לא מתאימות להצלבות`),
    showClashes: 'הצגת הלא מתאימות',
    noFit: 'אין תוצאה שמתאימה להצלבות.',
    clearPath: 'ניקוי המסלול',
    extendPath: 'הארכת המסלול',
    deleteClue: 'מחיקת ההגדרה',
    definition: 'סוג ההגדרה',
    kindText: 'טקסט',
    kindPicture: 'תמונה',
    pictureOption: 'תמונה',
    addSecond: 'הוספת הגדרה שנייה כאן',
    otherClue: 'ההגדרה השנייה במשבצת',
    done: 'סיום',
    backHint: 'מקש F2 מחזיר לרשת',
    cellFull: 'במשבצת יש שתי הגדרות (המקסימום). לחיצה על חצי מהמשבצת עוברת ביניהן.',
  },
  // The validation rules in plain words (src/validateBoard.js). `x` has what a rule may mention:
  // { letters, cells, noPath, maxAnswer, maxPerCell }; a crossing clash has { at, letter, other, otherLetter } instead. validateBoard.test.js checks that every rule is here.
  issues: {
    /** @param {number} n @param {string | undefined} text */
    clue: (n, text) => (text ? `הגדרה ${n} («${text}»)` : `הגדרה ${n}`),
    board: 'הלוח',
    rules: {
      /** @returns {string} */
      description: () => 'התיאור של הלוח ארוך מדי או מכיל תווים שאסור להשתמש בהם.',
      /** @param {RuleDetails} x @returns {string} */
      structure: (x) =>
        x.noPath
          ? 'לא סומן נתיב לתשובה. לחצו על המשבצות לפי הסדר.'
          : 'מבנה הלוח לא תקין: בדקו את גודל הרשת ואת מספר ההגדרות והתמונות.',
      /** @returns {string} */
      'in-bounds': () => 'חלק מהנתיב או משבצת ההגדרה יוצאים מגבולות הרשת.',
      /** @returns {string} */
      'blocked-cell': () => 'הנתיב או משבצת ההגדרה עוברים דרך משבצת חסומה.',
      /** @param {RuleDetails} x @returns {string} */
      'clue-cell-capacity': (x) => `במשבצת אחת אפשר לשים עד ${x.maxPerCell} הגדרות.`,
      /** @returns {string} */
      adjacency: () => 'הנתיב לא רציף: כל משבצת צריכה להיות צמודה לקודמת, והראשונה צמודה למשבצת ההגדרה.',
      /** @returns {string} */
      'path-shape': () => 'הנתיב יכול לפנות רק אחרי המשבצת הראשונה, ורק פעם אחת.',
      /** @returns {string} */
      snapshot: () => 'חסרה תשובה להגדרה.',
      /** @returns {string} */
      'image-missing': () => 'קובץ התמונה חסר. אפשר להחליף את התמונה או לעבור להגדרה בטקסט.',
      /** @returns {string} */
      'image-src': () => 'קובץ התמונה לא תקין. אפשר להעלות אותה שוב.',
      /** @returns {string} */
      'image-alt': () => 'תיאור התמונה ארוך מדי או מכיל תווים שאסור להשתמש בהם.',
      /** @returns {string} */
      'image-no-description': () => 'לתמונה אין תיאור. בלי תיאור, מי שמשתמש בקורא מסך לא יֵדע מה השאלה.',
      /** @returns {string} */
      'clue-text': () => 'נוסח ההגדרה חסר, ארוך מדי או מכיל תווים שאסור להשתמש בהם.',
      /** @returns {string} */
      'clue-long': () => 'ההגדרה ארוכה ואולי לא תיכנס במשבצת. כדאי לקצר אותה.',
      /** @param {RuleDetails} x @returns {string} */
      'answer-charset': (x) =>
        `התשובה צריכה להיות באותיות עבריות בלבד, עד ${x.maxAnswer} אותיות, עם רווח בודד בין מילים.`,
      /** @param {RuleDetails} x @returns {string} */
      'length-match': (x) => `בתשובה יש ${x.letters} אותיות, אבל הנתיב כולל ${x.cells} משבצות.`,
      /** @param {{ at: number, letter: string, other: string, otherLetter: string }} x @returns {string} */
      'crossing-agreement': (x) =>
        `האות ה־${x.at} בתשובה היא «${x.letter}», אבל ב${x.other} יש באותה משבצת «${x.otherLetter}».`,
      /** @returns {string} */
      'clue-in-path': () => 'משבצת ההגדרה היא גם חלק מנתיב של תשובה.',
      /** @returns {string} */
      'clue-uncommitted': () =>
        'ההגדרה עוד לא נשמרה במאגר ההגדרות שלכם. היא נשמרת רק כשהתשובה מתאימה לנתיב ולאותיות החוצות: פתחו אותה ולחצו על "סיום".',
      /** @param {RuleDetails} x @returns {string} */
      'clue-removed': (x) =>
        x.kept
          ? 'מנחה הסיר את התמונה של ההגדרה. התשובה נשמרה: אפשר להעלות תמונה אחרת או לעבור להגדרה בטקסט.'
          : 'ההגדרה הוסרה ממאגר ההגדרות שלכם, כנראה משום שמנחה הסיר את התמונה שלה. צריך להקליד שוב את התשובה, ואז להעלות תמונה אחרת או לעבור להגדרה בטקסט.',
      'clue-duplicate': () => 'אותה הגדרה משמשת בלוח יותר מפעם אחת.',
      /** @returns {string} */
      'no-clues': () => 'בלוח צריכה להיות לפחות הגדרה אחת.',
      /** @returns {string} */
      'image-bounds': () => 'התמונה לא נכנסת בתוך הרשת.',
      /** @returns {string} */
      'image-block': () => 'התמונה מכסה משבצת חסומה.',
      /** @returns {string} */
      'image-overlap': () => 'התמונה חופפת לתמונה אחרת.',
      /** @returns {string} */
      'image-path': () => 'התמונה מכסה נתיב של תשובה.',
      /** @returns {string} */
      'image-clue-cell': () => 'משבצת ההגדרה של התמונה צריכה להיות מתחתיה.',
      /** @returns {string} */
      'image-clue': () => 'הגדרה אחרת מתחילה מתחת לתמונה.',
    },
  },
  messages: {
    clueEmpty: 'צריך להזין הגדרה.',
    clueTooLong: `ההגדרה מוגבלת ל-${MAX_CLUE_LENGTH} תווים.`,
    clueBadChars: 'ההגדרה מכילה תווי בקרה או תווים שמשנים את כיוון הטקסט.',
    pathTurn: 'אפשר לפנות רק אחרי המשבצת הראשונה, ורק פעם אחת.',
    moveBlocked: 'אי אפשר להזיז לכאן: המשבצת חסומה.',
    moveLetters: 'אי אפשר להזיז לכאן: במשבצת יש אות של תשובה אחרת.',
    moveFull: 'אי אפשר להזיז לכאן: במשבצת כבר יש שתי הגדרות.',
    movePicture: 'אי אפשר להזיז לכאן: במשבצת יש תמונה.',
    moveNoRoom: 'אין כאן מקום לתמונה.',
    answerEmpty: 'צריך להזין תשובה.',
    answerTooLong: `התשובה מוגבלת ל-${MAX_ANSWER_LENGTH} אותיות.`,
    answerNotHebrew: 'התשובה יכולה לכלול רק אותיות בעברית (א-ת) ורווחים.',
    archiveFailed: 'לא הצלחנו להעביר את ההגדרה לארכיון.',
    restoreFailed: 'לא הצלחנו לשחזר את ההגדרה.',
    clueDuplicate: 'ההגדרה הזאת כבר קיימת אצלך עם אותה תשובה.',
    clueArchivedMeanwhile: 'ההגדרה הועברה לארכיון, ולכן השינוי לא נשמר.',
    titleRequired: 'צריך להזין כותרת.',
    deleteFailed: 'לא הצלחנו למחוק את הלוח.',
    clueLimit: 'הגעתם למגבלה של 10,000 הגדרות במאגר. אי אפשר להוסיף הגדרות חדשות.',
    boardLimit: 'הגעתם למגבלה של 50 לוחות. כדי לפנות מקום צריך למחוק טיוטה.',
    rereadFailed: 'לא הצלחנו לקרוא שוב את הלוח. נסו שוב.',
    /** @param {number[]} clues */
    publishInvalid: (clues) =>
      `השרת סירב לפרסם את הלוח כי הרשת שלו לא תקינה. תקנו אותה בעורך ונסו שוב${
        clues.length ? `: ${clues.length > 1 ? 'הגדרות' : 'הגדרה'} ${clues.join(', ')}` : '.'
      }`,
    /** @param {number[]} clues */
    publishPictureGone: (clues) =>
      `הלוח לא פורסם: קובץ תמונה חסר. אפשר להחליף את התמונה או לעבור להגדרה בטקסט${
        clues.length ? `: ${clues.length > 1 ? 'הגדרות' : 'הגדרה'} ${clues.join(', ')}` : '.'
      }`,
    publishClueGone: 'הלוח לא פורסם: אחת ההגדרות כבר לא נמצאת במאגר ההגדרות שלכם. הלוח נטען מחדש, והשגיאות מראות איזו.',
    flushFailed: 'לא הצלחנו לשמור את השינויים האחרונים. צריך לתקן את זה לפני הפרסום.',
    imageType: 'אי אפשר לקרוא את הקובץ כתמונה.',
    imageTooBig: 'התמונה גדולה מדי גם אחרי הקטנה. נסו תמונה אחרת.',
    imageRefused: 'לא הצלחנו להעלות את התמונה. נסו שוב.',
    imageOffline: 'לא הצלחנו להעלות את התמונה כי החיבור נכשל. בדקו את החיבור ונסו שוב.',
    imageSession: 'לא הצלחנו להעלות את התמונה. צריך להתחבר מחדש.',
    imageLimit: 'השרת סירב לקבל את התמונה. ייתכן שהגעתם למגבלה של 200 תמונות.',
    imageDropped: 'ההגדרה השתנתה בזמן ההעלאה, ולכן התמונה לא נוספה.',
    imageSpace: 'אין כאן מקום לתמונה: צריך 2×2 משבצות פנויות, ואפשר עד 6 תמונות בלוח.',
    ipuzTooBig: 'הקובץ גדול מ־1MB, גדול מדי לתשבץ חצים.',
    fileUnreadable: 'לא הצלחנו לקרוא את הקובץ. אפשר לנסות לבחור אותו שוב.',
    ipuzNotJson: 'זה לא קובץ ipuz תקין.',
    ipuzVersion: 'אפשר לייבא רק קובצי ipuz בגרסה 2.',
    ipuzKind: 'בקובץ הזה יש חידה מסוג אחר. אפשר לייבא רק תשבצי חצים.',
    ipuzSize: `גודל הלוח בקובץ חסר, לא תקין או גדול מ־${MAX_SIZE}×${MAX_SIZE}.`,
    ipuzInvalid: 'הקובץ פגום, או לא בנוי לפי כללי ipuz.',
    ipuzTooMany: `יש בקובץ יותר מ־${MAX_PLACEMENTS} הגדרות, המקסימום ללוח.`,
    ipuzNoPositions: 'לא כתוב בקובץ איפה היא נמצאת או מה מסלול התשובה שלה.',
    ipuzTooLong: `מסלול התשובה שלה ארוך מ־${MAX_ANSWER_LENGTH} משבצות.`,
    ipuzOutside: 'ההגדרה, התשובה או התמונה שלה מחוץ ללוח.',
  },
  signIn: { prompt: 'כדי לערוך לוחות צריך להתחבר.', button: site.account.signIn },
}

export default he
