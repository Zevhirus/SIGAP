import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined

/** true bila variabel lingkungan Supabase belum diisi (build tanpa env). */
export const configMissing = !url || !key

export const supabase = createClient(url || 'https://invalid.supabase.co', key || 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
})

/** Ubah input login (NIP/ID tanpa @) menjadi email internal. */
export function codeToEmail(input: string): string {
  const v = input.trim()
  return v.includes('@') ? v : `${v.toLowerCase()}@sihadir.internal`
}

/** Ambil signed URL dari bucket privat. */
export async function signedUrl(bucket: 'selfies' | 'attachments', path: string | null | undefined) {
  if (!path) return null
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600)
  return data?.signedUrl ?? null
}
