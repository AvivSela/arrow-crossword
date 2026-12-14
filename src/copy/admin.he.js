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
  tabs: { label: 'רשימות הלוחות', queue: (n) => `ממתינים (${n})`, all: 'כל הלוחות' },
  emptyQueue: 'אין לוחות שממתינים לבדיקה.',
  emptyAll: 'עדיין אין לוחות שפורסמו.',
  untitled: '(בלי כותרת)',
  owner: 'מחבר',
  description: 'תיאור:',
  noOwner: 'אין',
  state: { listed: 'בקטלוג', unlisted: 'לא בקטלוג', removed: 'הוסר', waiting: 'ממתין לבדיקה' },
  noClues: 'אין הגדרות בלוח הזה.',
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
  truncated: (shown, total) => `נטענו רק ${shown} מתוך ${total} לוחות. המספרים והרשימות חלקיים.`,
  actionFailed: 'הפעולה לא בוצעה:',
}

export default he
