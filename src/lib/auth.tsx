import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type Profile = {
  id: string
  full_name: string
  role: 'admin' | 'editor' | 'user'
}

type AuthState = {
  session: Session | null
  profile: Profile | null
  loading: boolean
  isAdmin: boolean
  /** Cukrár s PIN-om: môže upravovať existujúce objednávky, nie vytvárať ani rušiť. */
  isEditor: boolean
  /** Admin alebo editor – smie otvoriť „Upraviť“. */
  mozeUpravovat: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [sessionReady, setSessionReady] = useState(false)
  const [loaded, setLoaded] = useState<{ forId: string; profile: Profile | null } | null>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id ?? null

  useEffect(() => {
    if (!userId) return
    let active = true
    supabase
      .from('profiles')
      .select('id, full_name, role')
      .eq('id', userId)
      .single()
      .then(({ data }) => {
        if (active) setLoaded({ forId: userId, profile: (data as Profile | null) ?? null })
      })
    return () => {
      active = false
    }
  }, [userId])

  const profile = userId && loaded?.forId === userId ? loaded.profile : null
  const loading = !sessionReady || (userId !== null && loaded?.forId !== userId)

  const value: AuthState = {
    session,
    profile,
    loading,
    isAdmin: profile?.role === 'admin',
    isEditor: profile?.role === 'editor',
    mozeUpravovat: profile?.role === 'admin' || profile?.role === 'editor',
    signOut: async () => {
      await supabase.auth.signOut()
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth musí byť použitý vo vnútri AuthProvider')
  return ctx
}
