import { useCallback, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { AlertTriangle, X } from 'lucide-react'
import { NAV_ITEMS } from '../../data/navigation'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { fetchLinkedInStatus, getLinkedInAuthUrl } from '../../services/apiClient'
import { hydrateStoreFromBackend } from '../../services/contentStore'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

/**
 * Shared dashboard shell containing the collapsible sidebar, top bar, and page outlet.
 */
export function AppLayout() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [linkedinStatus, setLinkedinStatus] = useState(null)
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const { pathname } = useLocation()
  const { isApprover } = useAuth()
  const { showToast } = useToast()

  const loadLinkedInStatus = useCallback(() => {
    fetchLinkedInStatus()
      .then((data) => {
        setLinkedinStatus(data)
        if (data?.connected && !data?.expiringSoon && !data?.needsReconnect) {
          setBannerDismissed(false)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    hydrateStoreFromBackend()
    loadLinkedInStatus()
    window.addEventListener('marketflow:linkedin-updated', loadLinkedInStatus)
    return () => {
      window.removeEventListener('marketflow:linkedin-updated', loadLinkedInStatus)
    }
  }, [loadLinkedInStatus])

  const handleReconnectFromBanner = async () => {
    try {
      const redirectUrl = `${window.location.origin}${pathname || '/settings'}`
      const { authUrl } = await getLinkedInAuthUrl(redirectUrl)
      if (!authUrl) {
        throw new Error('Backend did not return a LinkedIn authorization URL.')
      }
      window.location.assign(authUrl)
    } catch (error) {
      showToast({
        title: 'Cannot start LinkedIn sign-in',
        description: error?.message || 'Check your LinkedIn settings in backend/.env.',
        type: 'error',
      })
    }
  }

  const showLinkedInExpiryBanner =
    !bannerDismissed && Boolean(linkedinStatus?.needsReconnect || linkedinStatus?.expiringSoon)

  const activeNav = NAV_ITEMS.find((item) => item.path === pathname)
  const pageTitle = activeNav ? activeNav.label : 'Overview'

  return (
    <div className="relative flex min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#080C16] dark:text-slate-100">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Subtle ambient SaaS top highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.06),transparent_70%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.12),transparent_70%)]"
        />

        <TopBar
          pageTitle={pageTitle}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="relative mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          {showLinkedInExpiryBanner && (
            <div
              role="alert"
              className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-300/90 bg-amber-50/95 px-4 py-3 text-xs text-amber-900 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/35 dark:bg-amber-500/12 dark:text-amber-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold">
                    {linkedinStatus?.needsReconnect
                      ? 'LinkedIn connection expired'
                      : `LinkedIn connection expires in ${linkedinStatus?.daysUntilExpiry ?? 1} day${
                          linkedinStatus?.daysUntilExpiry === 1 ? '' : 's'
                        }`}
                  </p>
                  <p className="mt-0.5 opacity-90">
                    {linkedinStatus?.needsReconnect
                      ? isApprover
                        ? 'Scheduled LinkedIn posts cannot auto-publish until you reconnect your profile.'
                        : 'Ask a workspace Approver to reconnect LinkedIn so scheduled posts can publish.'
                      : isApprover
                        ? 'Reconnect your LinkedIn account now so upcoming scheduled posts publish without interruption.'
                        : 'Notify a workspace Approver to reconnect LinkedIn soon to avoid missed posts.'}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {isApprover && (
                  <button
                    type="button"
                    onClick={handleReconnectFromBanner}
                    className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-amber-500"
                  >
                    Reconnect LinkedIn
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setBannerDismissed(true)}
                  aria-label="Dismiss LinkedIn expiry warning"
                  className="rounded-lg p-1 text-amber-700/70 hover:bg-amber-200/50 hover:text-amber-900 dark:text-amber-300/70 dark:hover:bg-amber-500/20 dark:hover:text-amber-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
