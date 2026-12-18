import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import {
  AUTH_EXPIRED_EVENT,
  bootstrapApproverAccount,
  fetchAuthSetupStatus,
  fetchCurrentUser,
  getAuthToken,
  loginWithPassword,
  setAuthToken,
} from '../services/apiClient'
import { hydrateStoreFromBackend } from '../services/contentStore'

const AuthContext = createContext({
  user: null,
  loading: true,
  needsSetup: false,
  isApprover: false,
  isCreator: false,
  login: async () => {},
  bootstrapAdmin: async () => {},
  logout: () => {},
  refreshSession: async () => {},
})

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [needsSetup, setNeedsSetup] = useState(false)

  const refreshSession = useCallback(async () => {
    setLoading(true)
    try {
      const setup = await fetchAuthSetupStatus()
      setNeedsSetup(Boolean(setup?.needsSetup))

      if (setup?.needsSetup) {
        setAuthToken('')
        setUser(null)
        return
      }

      const token = getAuthToken()
      if (!token) {
        setUser(null)
        return
      }

      const me = await fetchCurrentUser()
      setUser(me)
      await hydrateStoreFromBackend()
    } catch {
      setAuthToken('')
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshSession()
  }, [refreshSession])

  useEffect(() => {
    const handleExpired = () => {
      setAuthToken('')
      setUser(null)
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired)
  }, [])

  const login = useCallback(async ({ email, password }) => {
    const res = await loginWithPassword({ email, password })
    setAuthToken(res.accessToken)
    setUser(res.user)
    setNeedsSetup(false)
    await hydrateStoreFromBackend()
    return res.user
  }, [])

  const bootstrapAdmin = useCallback(async ({ name, email, password, jobTitle }) => {
    const res = await bootstrapApproverAccount({ name, email, password, jobTitle })
    setAuthToken(res.accessToken)
    setUser(res.user)
    setNeedsSetup(false)
    await hydrateStoreFromBackend()
    return res.user
  }, [])

  const logout = useCallback(() => {
    setAuthToken('')
    setUser(null)
  }, [])

  const value = {
    user,
    loading,
    needsSetup,
    isApprover: user?.role === 'approver',
    isCreator: user?.role === 'creator',
    login,
    bootstrapAdmin,
    logout,
    refreshSession,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
