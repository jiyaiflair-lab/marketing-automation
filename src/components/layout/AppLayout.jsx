import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { NAV_ITEMS } from '../../data/navigation'
import { hydrateStoreFromBackend } from '../../services/contentStore'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'

/**
 * Shared dashboard shell containing the collapsible sidebar, top bar, and page outlet.
 */
export function AppLayout() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => {
    hydrateStoreFromBackend()
  }, [])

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
          <Outlet />
        </main>
      </div>
    </div>
  )
}
