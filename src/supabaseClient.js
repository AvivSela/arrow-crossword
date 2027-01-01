// @ts-check
// Delete this reference once jsconfig.json lists "vite/client" in `types`.
/// <reference types="vite/client" />
import { createClient } from '@supabase/supabase-js'

/** @import { SupabaseClient } from '@supabase/supabase-js' */
/** @import { Database } from './dbTypes.js' */

/** @type {SupabaseClient<Database>} */
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, {
  auth: { flowType: 'pkce' },
})
