import { createClient } from '@supabase/supabase-js'
import { createFakeSupabase } from './fakeSupabase'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
const demo = import.meta.env.DEV && import.meta.env.VITE_DEMO === '1'

if (!demo && (!url || !key)) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment variables.')
}

export const supabase = demo ? createFakeSupabase({ storageKey: 'payday-demo' }) : createClient(url, key)

if (demo) window.paydayDemo = supabase.control   // lets us rehearse a lost connection
