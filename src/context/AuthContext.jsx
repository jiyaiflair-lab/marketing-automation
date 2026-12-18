import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import {
  AUTH_EXPIRED_EVENT,
  bootstrapApproverAccount,
  fetchAuthSetupStatus,
  fetchCurrentUser,
  getAuthToken,
  loginWithPassword,
  setAuthToken,
  updateCurrentUserProfile,
} from '../services/apiClient'
import { hydrateStoreFromBackend } from '../services/contentStore'
import { getSettings, saveSettings } from '../services/settingsStore'

function syncSettingsProfileWithUser(user) {
  if (!user) return
  const current = getSettings()
  const isDifferentUser =
    (current.profile?.email || '').toLowerCase() !== (user.email || '').toLowerCase()
  saveSettings({
    ...current,
    profile: {
      ...current.profile,
      avatar: isDifferentUser ? '' : current.profile?.avatar || '',
      name: user.name || current.profile?.name || '',
      email: user.email || current.profile?.email || '',
      jobTitle: user.jobTitle || '',
    },
  })
}

const AuthContext = createContext({
  user: null,
  loading: true,
  needsSetup: false,
  isApprover: false,
  isCreator: false,
  login: async () => {},
  bootstrapAdmin: async () => {},
  updateProfile: async () => {},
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
      syncSettingsProfileWithUser(me)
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
    syncSettingsProfileWithUser(res.user)
    await hydrateStoreFromBackend()
    return res.user
  }, [])

  const bootstrapAdmin = useCallback(async ({ name, email, password, jobTitle }) => {
    const res = await bootstrapApproverAccount({ name, email, password, jobTitle })
    setAuthToken(res.accessToken)
    setUser(res.user)
    setNeedsSetup(false)
    syncSettingsProfileWithUser(res.user)
    await hydrateStoreFromBackend()
    return res.user
  }, [])

  const updateProfile = useCallback(async ({ name, jobTitle }) => {
    const updated = await updateCurrentUserProfile({ name, jobTitle })
    setUser(updated)
    syncSettingsProfileWithUser(updated)
    return updated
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
    updateProfile,
    logout,
    refreshSession,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
