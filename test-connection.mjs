import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.VITE_SUPABASE_ANON_KEY
)

const { data, error } = await supabase.from('boards').select('*').eq('id', 'board-1').single()

if (error) {
  console.error('Connection/query failed:', error)
  process.exit(1)
}

console.log('Success! Got board:', data)

const { data: clueBankData, error: clueBankError } = await supabase.from('clue_bank').select('*').limit(1)

if (clueBankError) {
  console.error('clue_bank query failed:', clueBankError)
  process.exit(1)
}

console.log('Success! clue_bank reachable, sample row(s):', clueBankData)
