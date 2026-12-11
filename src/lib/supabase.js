import { createClient } from '@supabase/supabase-js'
import { createFakeSupabase } from './fakeSupabase'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
const demo = import.meta.env.DEV && import.meta.env.VITE_DEMO === '1'

if (!demo && (!url || !key)) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment variables.')
}

// What an emailed link says about itself. Read before Supabase tidies the address.
const landing = new URLSearchParams(typeof location === 'undefined' ? '' : location.hash.slice(1))
export const cameToReset = landing.get('type') === 'recovery' && landing.has('access_token')
export const linkFailed = landing.has('error_code') || landing.has('error_description')

export const supabase = demo ? createFakeSupabase({ storageKey: 'payday-demo' }) : createClient(url, key)

if (demo) window.paydayDemo = supabase.control   // lets us rehearse a lost connection
