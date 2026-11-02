import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import type React from "react"
import { api, handleUnauthorized, setSession, tokenStore } from "./api"
import type { User } from "./types"

interface AuthState {
  status: "loading" | "signedOut" | "signedIn"
  user: User | null
  token: string | null
  signIn: (token: string, user: User) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [status, setStatus] = useState<AuthState["status"]>("loading")
  const [user, setUser] = useState<User | null>(null)
  const [token, setToken] = useState<string | null>(null)

  const signOut = useCallback(async () => {
    setSession(null)
    await tokenStore.clear()
    setToken(null)
    setUser(null)
    setStatus("signedOut")
  }, [])

  const signIn = useCallback(async (nextToken: string, nextUser: User) => {
    setSession(nextToken)
    await tokenStore.set(nextToken)
    setToken(nextToken)
    setUser(nextUser)
    setStatus("signedIn")
  }, [])

  useEffect(() => {
    handleUnauthorized(() => void signOut())
    let alive = true
    ;(async () => {
      const saved = await tokenStore.get()
      if (!saved) {
        if (alive) setStatus("signedOut")
        return
      }
      setSession(saved)
      try {
        const me = await api.me()
        if (!alive) return
        setToken(saved)
        setUser(me)
        setStatus("signedIn")
      } catch {
        if (!alive) return
        setToken(saved)
        setStatus("signedIn")
      }
    })()
    return () => {
      alive = false
    }
  }, [signOut])

  const value = useMemo(() => ({ status, user, token, signIn, signOut }), [status, user, token, signIn, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) throw new Error("useAuth debe usarse dentro de AuthProvider")
  return context
}
