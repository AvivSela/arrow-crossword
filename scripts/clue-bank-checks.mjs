// Asserts the pure clue bank rules (input checks, search filter). No test framework:
// prints one line per case and exits 1 on the first failure.
//
//   node scripts/clue-bank-checks.mjs

import { checkClueInput, filterClues } from '../src/clueBankRules.js'

let failed = false
function check(name, ok) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`)
  if (!ok) failed = true
}

const bad = (input) => Boolean(checkClueInput(input).error)
const letters = (n) => 'א'.repeat(n)

check(
  'valid pair is accepted and trimmed',
  JSON.stringify(checkClueInput({ clue: '  פרי אדום ', answer: ' תפוח ' })) ===
    JSON.stringify({ clue: 'פרי אדום', answer: 'תפוח' })
)
check('empty clue rejected', bad({ clue: '', answer: 'תפוח' }))
check('whitespace-only clue rejected', bad({ clue: '   ', answer: 'תפוח' }))
check('200-character clue accepted', !bad({ clue: 'x'.repeat(200), answer: 'תפוח' }))
check('201-character clue rejected', bad({ clue: 'x'.repeat(201), answer: 'תפוח' }))
check('control character in clue rejected', bad({ clue: 'a\u0007b', answer: 'תפוח' }))
check('bidi override in clue rejected', bad({ clue: 'a‮b', answer: 'תפוח' }))
check('empty answer rejected', bad({ clue: 'רמז', answer: '' }))
check('1-letter answer accepted', !bad({ clue: 'רמז', answer: 'א' }))
check('30-letter answer accepted', !bad({ clue: 'רמז', answer: letters(30) }))
check('31-letter answer rejected', bad({ clue: 'רמז', answer: letters(31) }))
check('Latin answer rejected', bad({ clue: 'רמז', answer: 'apple' }))
check('answer with a hyphen rejected', bad({ clue: 'רמז', answer: 'תפוח-עץ' }))
check('missing fields rejected', bad({}))

const rows = [
  { clue: 'פרי אדום', answer: 'תפוח' },
  { clue: 'Red fruit', answer: 'עגבניה' },
  { clue: 'עיר בירה', answer: 'ירושלים' },
]
check('empty query returns every row', filterClues(rows, '').length === 3 && filterClues(rows, '  ').length === 3)
check('matches inside the clue', filterClues(rows, 'אדום').length === 1)
check('matches inside the answer', filterClues(rows, 'ירושל')[0]?.answer === 'ירושלים')
check('matching ignores case', filterClues(rows, 'RED FRUIT').length === 1)
check('no match returns nothing', filterClues(rows, 'zzz').length === 0)

process.exit(failed ? 1 : 0)
