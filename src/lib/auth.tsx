import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, codeToEmail } from './supabase'
import type { Profile, Region } from './types'

interface AuthState {
  session: Session | null
  profile: Profile | null
  region: Region | null
  loading: boolean
  signIn: (codeOrEmail: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  refresh: () => Promise<void>
}

// Pembatas percobaan login di sisi klien (lapisan tambahan; rate limit utama ada di Supabase Auth).
let failCount = 0
let lockUntil = 0

const Ctx = createContext<AuthState>(null as unknown as AuthState)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [region, setRegion] = useState<Region | null>(null)
  const [loading, setLoading] = useState(true)

  async function loadProfile(s: Session | null) {
    if (!s) {
      setProfile(null)
      setRegion(null)
      return
    }
    const { data } = await supabase.from('profiles').select('*').eq('id', s.user.id).single()
    if (data && data.is_active === false) {
      // Akun dinonaktifkan: akhiri sesi di perangkat ini.
      setProfile(null)
      setRegion(null)
      await supabase.auth.signOut()
      return
    }
    setProfile((data as Profile) ?? null)
    if (data?.region_id) {
      const { data: r } = await supabase.from('regions').select('*').eq('id', data.region_id).single()
      setRegion((r as Region) ?? null)
    } else setRegion(null)
  }

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await loadProfile(data.session)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      void loadProfile(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  async function signIn(codeOrEmail: string, password: string) {
    const now = Date.now()
    if (now < lockUntil) return `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((lockUntil - now) / 1000)} detik`
    const { error } = await supabase.auth.signInWithPassword({ email: codeToEmail(codeOrEmail), password })
    if (error) {
      failCount += 1
      if (failCount >= 5) { lockUntil = Date.now() + 60_000; failCount = 0 }
      return 'ID/NIP atau kata sandi salah'
    }
    failCount = 0
    return null
  }

  async function signOut() {
    await supabase.auth.signOut()
  }

  async function refresh() {
    await loadProfile(session)
  }

  return (
    <Ctx.Provider value={{ session, profile, region, loading, signIn, signOut, refresh }}>
      {children}
    </Ctx.Provider>
  )
}
