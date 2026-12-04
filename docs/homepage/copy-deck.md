# Copy deck

> **Status:** target. Part of the [homepage kit](README.md). Hebrew is the primary text; English is for `/en` and share previews.

Tone **[ASSUMPTION]**: warm, a little wry, newspaper-supplement voice; second person plural ("שחקו"), gender-neutral where possible. Tokens: `{{GAME_NAME}}`, `{{GAME_NAME_EN}}`, `{{CONTACT_EMAIL}}`. Claims are limited to real features (see README). Copy uses no numbers of boards or players.

## Header

| Key | עברית | English |
| --- | --- | --- |
| nav.how | איך משחקים | How to play |
| nav.faq | שאלות נפוצות | FAQ |
| nav.cta | שחקו עכשיו | Play now |
| logo.alt | {{GAME_NAME}} | {{GAME_NAME_EN}} |

## Hero

| Key | עברית | English |
| --- | --- | --- |
| hero.eyebrow | תשבץ חצים בעברית | Hebrew arrow crosswords |
| hero.title | פותרים תשבץ. ביחד. | Solve a crossword. Together. |
| hero.sub | ההגדרות יושבות בתוך הרשת, חץ מראה לאן התשובה ממשיכה, ושולחים קישור לחברים כדי לפתור יחד בזמן אמת. בלי הרשמה. | The clues sit inside the grid, an arrow shows where the answer runs, and one link lets friends solve with you in real time. No sign-up. |
| hero.cta.primary | שחקו עכשיו | Play now |
| hero.cta.secondary | איך זה עובד? | How does it work? |
| hero.note | חינמי, בדפדפן, גם בנייד **[ASSUMPTION: free]** | Free, in your browser, phone included |
| hero.img.alt | לוח תשבץ חצים עם שני שחקנים שממלאים אותו יחד | An arrow crossword board with two players filling it in together |

## What is an arrow crossword

| Key | עברית | English |
| --- | --- | --- |
| explain.title | מה זה תשבץ חצים? | What is an arrow crossword? |
| explain.body | בתשבץ חצים אין רשימת הגדרות בצד. ההגדרה כתובה בתוך משבצת, והחץ שלה מצביע לאן התשובה מתחילה. התשובה יכולה ללכת ישר, ואפילו לפנות באמצע. | An arrow crossword has no clue list on the side. The clue is written in a cell, and its arrow points to where the answer begins. The answer can run straight, or even bend along the way. |
| explain.step1 | ההגדרה | The clue |
| explain.step2 | החץ | The arrow |
| explain.step3 | התשובה | The answer |
| explain.alt | איור: משבצת הגדרה, חץ, ותשובה שמתפתלת על פני משבצות סמוכות | Diagram: a clue cell, an arrow, and an answer winding through adjacent cells |

## Features (six cards)

| Key | כותרת | תיאור | English title | English text |
| --- | --- | --- | --- | --- |
| f.together | פותרים ביחד, בזמן אמת | כל אות שמישהו כותב מופיעה אצל כולם תוך שניות. רואים מי עוד בפנים. | Solve together, live | Every letter anyone types shows up for everyone within seconds. You can see who else is in. |
| f.link | קישור אחד וזהו | שולחים את הקישור בוואטסאפ או בכל מקום אחר, והחברים נכנסים ישר ללוח. | One link is all it takes | Send the link by chat or anywhere else and friends land right on the board. |
| f.nosignup | בלי הרשמה | לא צריך חשבון או סיסמה. מקבלים שם אקראי לפגישה ומתחילים. | No sign-up | No account, no password. You get a random name for the session and start. |
| f.pencil | מצב עיפרון | לא בטוחים? כותבים באפור, ומחליפים לדיו כשמתברר. | Pencil mode | Not sure? Write in gray, and switch to ink once you are. |
| f.check | בדיקה וחשיפה | בודקים אם האותיות נכונות, או חושפים אות כשממש נתקעים. | Check and reveal | Check whether your letters are right, or reveal one when you are really stuck. |
| f.mobile | נוח גם בטלפון | הלוח והמקלדת מתאימים למגע, אז אפשר לפתור מהספה. | Works on your phone | The board and keyboard are made for touch, so you can solve from the couch. |

## How to play

| Key | עברית | English |
| --- | --- | --- |
| how.title | שלושה צעדים ואתם בפנים | Three steps and you are in |
| how.1.title | בוחרים תשבץ | Pick a puzzle |
| how.1.text | נכנסים לרשימה ובוחרים לוח. | Browse the list and choose a board. |
| how.2.title | מזמינים חברים | Invite friends |
| how.2.text | לוחצים על כפתור ההזמנה ושולחים את הקישור. אפשר גם לפתור לבד. | Tap the invite button and share the link. You can also solve solo. |
| how.3.title | פותרים עד הסוף | Solve it together |
| how.3.text | ממלאים אותיות, בודקים, ומחכים לחגיגה כשהלוח מושלם. | Fill in letters, check, and wait for the celebration when the board is complete. |

## Gameplay captions

| Key | עברית | English |
| --- | --- | --- |
| shot.solve | הגדרה בתוך המשבצת, חץ לכיוון התשובה | The clue in the cell, an arrow toward the answer |
| shot.together | שחקנים נוספים, כל אחד בצבע שלו **[ASSUMPTION: confirm chip colors in UI]** | More players, each with their own chip |
| shot.pencil | עיפרון לספקות, בדיקה לוודאות | Pencil for doubts, check for certainty |
| shot.solved | הלוח הושלם! | Board complete! |

## Board picker

| Key | עברית | English |
| --- | --- | --- |
| picker.title | בוחרים לוח | Choose a board |
| picker.loading | טוענים תשבצים… | Loading puzzles… |
| picker.empty | עוד אין תשבצים כאן. חזרו בקרוב. | No puzzles here yet. Come back soon. |
| picker.error | לא הצלחנו לטעון את התשבצים. | We couldn't load the puzzles. |
| picker.retry | נסו שוב | Try again |
| picker.size | {rows}×{cols} | {rows}×{cols} |

(The empty/error strings above already exist in `HomePage.jsx` in English; reuse the Hebrew when the page is localized.)

## FAQ

| Q (עברית) | A (עברית) |
| --- | --- |
| צריך להירשם כדי לשחק? | לא. נכנסים ללוח ומתחילים. כל פגישה מקבלת שם אקראי. |
| כמה זה עולה? | **[ASSUMPTION]** שום דבר. אין תשלום ואין פרסומות כרגע. |
| איך מזמינים חברים? | בתוך הלוח לוחצים על ההזמנה ומשתפים את הקישור. כל מי שפותח אותו מצטרף לאותה פגישה. |
| כמה אנשים יכולים לפתור יחד? | **[ASSUMPTION: no hard limit in code; confirm]** אין מגבלה קבועה שהוגדרה. נעדכן אם תהיה. |
| מה ההבדל מתשבץ רגיל? | אין הגדרות "אופקי" ו"אנכי" ברשימה. ההגדרה בתוך משבצת, והחץ מראה לאן התשובה ממשיכה, ולפעמים היא מתעקלת. |
| אפשר לשחק בטלפון? | כן, זה אתר שעובד בדפדפן, גם בנייד. אין אפליקציה להורדה. |
| האם ההתקדמות נשמרת? | כן, הלוח של הפגישה נשמר בשרת. חוזרים לאותו קישור וממשיכים. **[ASSUMPTION: no expiry in code; confirm]** |
| מה זה מצב עיפרון? | אותיות באפור שאפשר לשנות בקלות. כשבטוחים, כותבים בדיו. לוח נחשב פתור רק לפי אותיות הדיו. |
| מה קורה עם המידע שלי? | כמעט כלום נשמר: שם אקראי בדפדפן ומצב הלוח. אם בוחרים להתחבר עם Google (לא חובה), נשמרים גם פרטי החשבון והלוחות שאהבתם. פרטים בעמוד [מדיניות הפרטיות](/privacy). |
| מצאתי טעות בהגדרה | נשמח לדעת: {{CONTACT_EMAIL}}. |

English FAQ: provide the same ten questions translated one-to-one (Do I need to sign up? / How much does it cost? / How do I invite friends? / How many people can solve together? / How is it different from a regular crossword? / Can I play on my phone? / Is my progress saved? / What is pencil mode? / What happens to my data? / I found a mistake in a clue). The answer text follows the Hebrew row by row.

## Final CTA band

| Key | עברית | English |
| --- | --- | --- |
| cta.title | יש תשבץ שמחכה לכם | A crossword is waiting |
| cta.sub | קישור אחד, כמה חברים, ועוד שעה נעימה. | One link, a few friends, and a pleasant hour. |
| cta.button | שחקו עכשיו | Play now |

## Footer

| Key | עברית | English |
| --- | --- | --- |
| footer.tagline | תשבצי חצים בעברית, לפתור ביחד. | Hebrew arrow crosswords, solved together. |
| footer.privacy | מדיניות פרטיות | Privacy policy |
| footer.terms | תנאי שימוש | Terms of use |
| footer.contact | יצירת קשר | Contact |
| footer.storage | אחסון בדפדפן | Browser storage |
| footer.copy | © {year} {{GAME_NAME}}. כל הזכויות שמורות. | © {year} {{GAME_NAME_EN}}. All rights reserved. |

## Error and empty states (site-wide)

| Key | עברית | English |
| --- | --- | --- |
| err.404.title | הלוח הזה לא נמצא | We can't find this page |
| err.404.text | ייתכן שהקישור שגוי או שהתשבץ הוסר. | The link may be wrong, or the puzzle was removed. |
| err.404.cta | חזרה לרשימת התשבצים | Back to the puzzle list |
| err.offline | נראה שאין חיבור לאינטרנט. נחזור לעבוד כשיחזור. | You seem to be offline. We'll continue when you're back. |
| err.generic | משהו השתבש. נסו לרענן את הדף. | Something went wrong. Try reloading. |
| err.js | האתר דורש JavaScript כדי להציג את התשבץ. | This site needs JavaScript to show the puzzle. |
| contact.sent | תודה! נחזור אליכם בהקדם. | Thanks! We'll get back to you soon. |
| contact.invalid | כתובת המייל נראית לא תקינה. | That email address doesn't look right. |

The `err.js` string belongs in a `<noscript>` block in `index.html`.
