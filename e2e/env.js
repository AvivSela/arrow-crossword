// Dummy project: every Supabase request is stubbed, so nothing real is reachable.
export const SUPABASE_URL = 'https://testproj.supabase.co'
export const SUPABASE_ANON_KEY = 'test-anon-key'
// Set E2E_PORT to run the suite in two folders at once.
export const PORT = Number(process.env.E2E_PORT) || 5199
export const ORIGIN = `http://localhost:${PORT}`
