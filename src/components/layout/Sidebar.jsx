import { NavLink } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Layers, Sparkles, X } from 'lucide-react'
import { NAV_ITEMS } from '../../data/navigation'
import { useContentStore } from '../../hooks/useContentStore'
import { useSettingsStore } from '../../hooks/useSettingsStore'

const GROUP_BREAKS = new Set(['/approvals', '/settings'])

/**
 * Collapsible application sidebar with live workflow counts and responsive mobile drawer support.
 */
export function Sidebar({ collapsed, onToggleCollapse, mobileOpen, onCloseMobile }) {
  const { contents } = useContentStore()
  const { settings } = useSettingsStore()

  const pendingCount = contents.filter((item) => item.status === 'Pending Approval').length
  const scheduledCount = contents.filter((item) => item.status === 'Scheduled').length

  const badgeByPath = {
    '/approvals': pendingCount,
    '/calendar': scheduledCount,
  }

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Primary navigation"
        className={[
          'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-slate-200/85 bg-white/95 backdrop-blur-md transition-all duration-200 ease-in-out dark:border-white/[0.07] dark:bg-[#0D1322]/95',
          'lg:static lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          collapsed ? 'w-64 lg:w-[76px]' : 'w-64',
        ].join(' ')}
      >
        {/* Brand header */}
        <div
          className={[
            'flex h-16 shrink-0 items-center border-b border-slate-200/80 px-4 dark:border-white/[0.07]',
            collapsed ? 'justify-between lg:justify-center' : 'justify-between',
          ].join(' ')}
        >
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/30 ring-1 ring-white/20">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div className={collapsed ? 'lg:hidden' : 'block'}>
              <span className="block truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
                MarketFlow{' '}
                <span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent dark:from-indigo-400 dark:to-violet-400">
                  AI
                </span>
              </span>
              <span className="block text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Marketing OS
              </span>
            </div>
          </div>

          {/* Mobile close button */}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>

          {/* Desktop collapse button */}
          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="hidden rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 lg:inline-flex dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {!collapsed && (
            <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              Studio
            </p>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const badgeCount = badgeByPath[item.path] || 0

            return (
              <div key={item.path}>
                {GROUP_BREAKS.has(item.path) && (
                  <div className="my-3 border-t border-slate-100 dark:border-white/[0.06]">
                    {!collapsed && item.path === '/approvals' && (
                      <p className="px-3 pt-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                        Workflow
                      </p>
                    )}
                    {!collapsed && item.path === '/settings' && (
                      <p className="px-3 pt-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                        System
                      </p>
                    )}
                  </div>
                )}

                <NavLink
                  to={item.path}
                  end={item.path === '/'}
                  onClick={onCloseMobile}
                  title={collapsed ? item.label : undefined}
                  aria-label={item.label}
                  className={({ isActive }) =>
                    [
                      'group relative flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-all duration-150',
                      collapsed ? 'lg:justify-center lg:px-0' : '',
                      isActive
                        ? 'bg-gradient-to-r from-indigo-50/90 to-violet-50/70 text-indigo-700 shadow-[inset_0_0_0_1px_rgba(99,102,241,0.22)] dark:from-indigo-500/15 dark:to-violet-500/10 dark:text-indigo-300 dark:shadow-[inset_0_0_0_1px_rgba(129,140,248,0.28)]'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-100',
                    ].join(' ')
                  }
                >
                  {({ isActive }) => (
                    <>
                      <div className="flex min-w-0 items-center gap-3">
                        <Icon
                          className={[
                            'h-4 w-4 shrink-0 transition-colors',
                            isActive
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300',
                          ].join(' ')}
                        />
                        <span className={collapsed ? 'truncate lg:hidden' : 'truncate'}>
                          {item.label}
                        </span>
                      </div>

                      {badgeCount > 0 && (
                        <span
                          className={[
                            'tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                            collapsed ? 'lg:hidden' : '',
                            isActive
                              ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                          ].join(' ')}
                        >
                          {badgeCount}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              </div>
            )
          })}
        </nav>

        {/* Workspace Footer & Expand Control */}
        <div className="border-t border-slate-200/80 p-3 dark:border-white/[0.07]">
          {collapsed ? (
            <div className="hidden lg:flex lg:justify-center">
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/80 px-3 py-2.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <Layers className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {settings.workspace.name}
                </p>
                <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                  {settings.workspace.timeZone}
                </p>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  )
}
