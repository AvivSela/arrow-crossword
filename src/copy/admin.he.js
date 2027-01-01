// @ts-check
// Hebrew copy for the moderation page (/admin). Gender-neutral: nouns and infinitives rather than imperatives.

const he = {
  loading: 'טוען…',
  cancel: 'ביטול',
  retry: 'ניסיון נוסף',
  backToPuzzles: 'חזרה לתשבצים',
  signInPrompt: 'כדי להמשיך צריך להתחבר.',
  notFound: 'הדף לא נמצא.',
  loadError: 'לא הצלחנו לטעון את הלוחות.',
  title: 'ניהול הקטלוג',
  tabs: {
    label: 'רשימות הלוחות',
    queue: /** @param {number} n */ (n) => `ממתינים (${n})`,
    all: 'כל הלוחות',
    pictures: 'תמונות',
  },
  emptyQueue: 'אין לוחות שממתינים לבדיקה.',
  emptyAll: 'עדיין אין לוחות שפורסמו.',
  untitled: '(בלי כותרת)',
  owner: 'מחבר',
  description: 'תיאור:',
  noOwner: 'אין',
  state: { listed: 'בקטלוג', unlisted: 'לא בקטלוג', removed: 'הוסר', waiting: 'ממתין לבדיקה' },
  noClues: 'אין הגדרות בלוח הזה.',
  /** @param {number} n */
  picture: (n) => `תמונה ${n}`,
  pictureProblem: {
    checking: 'בדיקת התמונה…',
    animated: 'אזהרה: התמונה מונפשת, ולכן שחקנים עשויים לראות פריימים שלא נראו בבדיקה.',
    type: 'אזהרה: הקובץ אינו תמונת WebP או JPEG.',
    unchecked: 'לא הצלחנו לבדוק את התמונה.',
  },
  open: 'לדף הלוח',
  list: 'הוספה לקטלוג',
  keepListed: 'להשאיר בקטלוג',
  unlist: 'הוצאה מהקטלוג',
  keepUnlisted: 'להשאיר מחוץ לקטלוג',
  remove: 'הסרת הלוח',
  confirmRemove:
    'להסיר את הלוח? מהטעינה הבאה דף הלוח וקישורי המשחק יציגו "לא נמצא" (לשוניות פתוחות ימשיכו לעבוד עד לרענון), הלייקים יימחקו לצמיתות, ושחזור אפשרי רק במסד הנתונים.',
  stale: 'הלוח השתנה מאז שהרשימה נטענה.',
  reload: 'טעינת הרשימה מחדש',
  reloadError: 'טעינת הרשימה מחדש נכשלה, וייתכן שהיא לא מעודכנת. החלטות שנשמרו לא אבדו.',
  /** @param {number} shown @param {number} total */
  truncated: (shown, total) => `נטענו רק ${shown} מתוך ${total} לוחות. המספרים והרשימות חלקיים.`,
  /** @param {string} owner */
  pictureOf: (owner) => `תמונה של ${owner}`,
  boardStatus: { published: 'פורסם', removed: 'הורד' },
  /** @param {number} n */
  usedByClues: (n) => (n === 1 ? 'רמז אחד במאגר הרמזים נושא אותה' : `${n} רמזים במאגר הרמזים נושאים אותה`),
  unusedPicture: 'אף לוח ואף רמז לא משתמשים בתמונה הזאת.',
  /** @param {number} n */
  heldByDrafts: (n) =>
    n === 1
      ? 'טיוטה אחת מחזיקה בתמונה הזאת. טיוטות פרטיות, ולכן אינן מופיעות ברשימה.'
      : `${n} טיוטות מחזיקות בתמונה הזאת. טיוטות פרטיות, ולכן אינן מופיעות ברשימה.`,
  /** @param {number} n */
  confirmDrafts: (n) =>
    n === 1
      ? 'טיוטה עדיין משתמשת בה, ובטיוטה של היוצר תופיע תמונה חסרה.'
      : `${n} טיוטות עדיין משתמשות בה, ובטיוטות של היוצרים תופיע תמונה חסרה.`,
  /** @param {number} n @param {string} size */
  storageTotal: (n, size) => (n === 1 ? `תמונה אחת, ${size}` : `${n} תמונות, ${size}`),
  unusedOnly: 'תמונות שאין בהן שימוש בלבד (בנות יום לפחות)',
  noPictures: 'אין תמונות.',
  loadMore: 'טעינת עוד',
  picturesLoadError: 'לא הצלחנו לטעון את התמונות.',
  /** @param {string} name */
  removeUnusedOf: (name) => `מחיקת התמונות הלא־בשימוש של ${name}`,
  /** @param {string} name */
  nothingToRemove: (name) => `אין תמונות שאין בהן שימוש אצל ${name}.`,
  /** @param {string} name @param {number} n @param {string} size */
  confirmBatch: (name, n, size) =>
    `למחוק לצמיתות ${n === 1 ? 'תמונה אחת' : `${n} תמונות`} של ${name} שאין בהן שימוש (${size})?`,
  deletePicture: 'מחיקה',
  confirmDelete: 'למחוק את קובץ התמונה לצמיתות?',
  /** @param {number} boards @param {number} clues */
  confirmTakeDown: (boards, clues) =>
    `להוריד את התמונה? ${boards === 1 ? 'לוח מפורסם אחד שמשתמש בה יורד' : `${boards} לוחות מפורסמים שמשתמשים בה יורדים`}, ${clues === 1 ? 'רמז אחד שנושא אותה נמחק' : `${clues} רמזים שנושאים אותה נמחקים`} ממאגר הרמזים, והקובץ נמחק לצמיתות.`,
  pictureActionFailed: 'הפעולה על התמונה לא הושלמה:',
  cacheNote: 'קובץ שנמחק עלול להמשיך להופיע מהמטמון עד שעה (עד שנה בקבצים שהועלו לפני גרסה זו).',
  actionFailed: 'הפעולה לא בוצעה:',
}

export default he
