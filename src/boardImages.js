// @ts-check
// The only caller of Supabase Storage: the files of picture clues.

import { supabase } from './supabaseClient'

const BUCKET = 'board-images'

/** @param {string} src an object name, as stored in `boards.images` */
export function imageUrl(src) {
  return supabase.storage.from(BUCKET).getPublicUrl(src).data.publicUrl
}
