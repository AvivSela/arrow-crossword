# Personal area: text to review

> **Status:** current (for H1). Lists the legal text and the Hebrew interface text changed against `main`. The files in `src/copy/` win if they differ.

`[REVIEW]` and `[VERIFY]` markers were already there and are left as they were. In the Hebrew legal text, addresses are now set in code style so their slashes stay on the correct side.

## Legal: privacy policy (`/privacy`)

**What data is collected, authors**

| | Before | After |
| --- | --- | --- |
| He | מחברי תשבצים (אזור `/author`), בנוסף: … | מחברי תשבצים (רשימת הלוחות ב-`/me/boards`, מאגר ההגדרות ב-`/me/clues` ועורך הלוחות תחת `/author`), בנוסף: … |
| En | Puzzle authors (the `/author` area), in addition: … | Puzzle authors (the board list at `/me/boards`, the clue bank at `/me/clues` and the board editor under `/author`), in addition: … |

**How long data is kept**

| | Before | After |
| --- | --- | --- |
| He | … ולמחוק טיוטה באזור המחברים. | … ולמחוק טיוטה ברשימת "הלוחות שלי" (`/me/boards`). |
| En | … and delete a draft in the author area. | … and delete a draft under “My boards” (/me/boards). |

## Legal: accessibility statement (`/accessibility`), what it does not cover

| | Before | After |
| --- | --- | --- |
| He | ההצהרה עדיין אינה מכסה את רשימת הלוחות (/play), את דפי הלוחות, את רשת התשבץ עצמה (הפותר), את אזור המחברים (/author) ואת האזור האישי (/me). | ההצהרה עדיין אינה מכסה את רשימת הלוחות (`/play`), את דפי הלוחות, את רשת התשבץ עצמה (הפותר), את עורך הלוחות (תחת `/author`) ואת האזור האישי (`/me`, כולל "הלוחות שלי" ב-`/me/boards` ו"ההגדרות שלי" ב-`/me/clues`). |
| En | It does not yet cover the board list (/play), the board pages, the puzzle grid itself (the solver), the author area (/author) or the personal page (/me). | It does not yet cover the board list (/play), the board pages, the puzzle grid itself (the solver), the board editor (under /author) or the personal page (/me, including “My boards” at /me/boards and “My clues” at /me/clues). |

## Hebrew interface: changed

| Where | Before | After | English now |
| --- | --- | --- | --- |
| Sign-in prompt of the personal area | כדי לראות את האזור האישי צריך להתחבר. | כדי לראות לוחות, הגדרות ולוחות שאהבתם צריך להתחבר. | Sign in to see your boards, clues and likes. |
| Second section | לוחות שפרסמתי | הלוחות שלי | My boards |
| Copy a published board (list and editor) | שכפול לטיוטה | עריכת עותק | Edit a copy |
| Publish warning | …כדי לשנות אותו בהמשך משכפלים אותו לטיוטה. | …כדי לשנות אותו בהמשך עורכים עותק. | …to change it later you edit a copy. |
| Open a published board read-only | פתיחה בעורך | צפייה בעורך | View in editor |

## Hebrew interface: new

| Where | Text | English |
| --- | --- | --- |
| Third section link | ההגדרות שלי | My clues |
| Filter on "My boards": group name | סינון | Show |
| Filter buttons | הכול, טיוטות, פורסמו | All, Drafts, Published |
| Empty filter results | אין טיוטות. / אין לוחות שפורסמו. | No drafts. / No published boards. |
| Screen-reader name of "View in editor" | צפייה בעורך: (שם הלוח) | View in editor: (board title) |
| A page or section that could not be loaded | לא הצלחנו לטעון את הדף. | We couldn't load this page. |

## Hebrew interface: removed

| Text | What the user sees instead |
| --- | --- |
| עוד לא פרסמתם לוחות. אפשר לבנות תשבץ באזור המחברים ולפרסם אותו, וכל מי שיקבל את הקישור יוכל לפתור. | עדיין אין לוחות. אפשר ליצור את הראשון. |
| לאזור המחברים | Nothing: the list is the section itself, with לוח חדש |
| לא הצלחנו לטעון את הלוחות שלכם. | לא הצלחנו לטעון את הלוחות. (with the server's message) |
| בקטלוג / לא בקטלוג / הוסר (marks on published boards) | פורסם, בקטלוג / פורסם, לא בקטלוג / הוסר |
| התנתקות (button at the foot of the board list) | The header's התנתקות |
