import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  Check,
  ChevronDown,
  FileText,
  FolderKanban,
  LogOut,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { useContentStore } from '../../hooks/useContentStore'
import { useSettingsStore } from '../../hooks/useSettingsStore'
import {
  fetchInAppNotifications,
  markAllInAppNotificationsRead,
  markInAppNotificationRead,
} from '../../services/apiClient'
import { setActiveCampaignId } from '../../services/contentStore'
import { getInitials } from '../../services/settingsStore'
import { PlatformBadge } from '../ui/PlatformBadge'
import { StatusBadge } from '../ui/StatusBadge'

function formatRelativeTime(iso) {
  if (!iso) return ''
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return ''
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000)
  if (diffSec < 60) return 'Just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/**
 * Top application bar with live Cmd/Ctrl+K global search, notifications, theme toggle, and user profile.
 */
export function TopBar({ pageTitle, onOpenMobileMenu }) {
  const navigate = useNavigate()
  const { theme, toggleTheme } = useTheme()
  const { user, isApprover, logout } = useAuth()
  const { settings } = useSettingsStore()
  const { contents, campaigns } = useContentStore()
  const profile = settings.profile
  const displayName = user?.name || profile.name
  const displayEmail = user?.email || profile.email
  const displayTitle = user?.jobTitle || (isApprover ? 'Approver' : 'Creator')
  const initials = getInitials(displayName)

  const [searchValue, setSearchValue] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const notificationsRef = useRef(null)
  const profileRef = useRef(null)
  const searchContainerRef = useRef(null)
  const searchInputRef = useRef(null)

  const loadNotifications = useCallback(async () => {
    try {
      const data = await fetchInAppNotifications(25)
      if (Array.isArray(data?.items)) {
        setNotifications(data.items)
        setUnreadCount(Number(data.unreadCount || 0))
      }
    } catch {
      // Keep existing list if backend is temporarily unreachable
    }
  }, [])

  useEffect(() => {
    loadNotifications()
    const timer = window.setInterval(loadNotifications, 30000)
    return () => window.clearInterval(timer)
  }, [loadNotifications])

  const searchResults = useMemo(() => {
    const q = searchValue.trim().toLowerCase()
    if (!q) return { campaigns: [], contents: [] }

    const matchedCampaigns = (campaigns || [])
      .filter((camp) =>
        `${camp.campaignName || ''} ${camp.productName || ''} ${camp.objective || ''} ${camp.targetAudience || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 4)

    const matchedContents = (contents || [])
      .filter((item) =>
        `${item.title || ''} ${item.campaignName || ''} ${item.platform || ''} ${item.status || ''} ${item.text || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 6)

    return { campaigns: matchedCampaigns, contents: matchedContents }
  }, [searchValue, campaigns, contents])

  const hasSearchQuery = searchValue.trim().length > 0
  const totalSearchMatches = searchResults.campaigns.length + searchResults.contents.length

  useEffect(() => {
    function handleOutsideClick(event) {
      if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
        setNotificationsOpen(false)
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false)
      }
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target)) {
        setSearchOpen(false)
      }
    }

    function handleShortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
        setSearchOpen(true)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleShortcut)

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleShortcut)
    }
  }, [])

  const handleSelectCampaign = (camp) => {
    setSearchOpen(false)
    setSearchValue('')
    setActiveCampaignId(camp.campaign_id)
    navigate(`/create?campaignId=${encodeURIComponent(camp.campaign_id)}`)
  }

  const handleSelectContent = (item) => {
    setSearchOpen(false)
    setSearchValue('')
    setActiveCampaignId(item.campaign_id)
    navigate(
      `/create?campaignId=${encodeURIComponent(item.campaign_id)}&contentId=${encodeURIComponent(item.content_id)}`
    )
  }

  const handleSearchKeyDown = (event) => {
    if (event.key === 'Escape') {
      setSearchOpen(false)
      searchInputRef.current?.blur()
      return
    }
    if (event.key === 'Enter' && hasSearchQuery) {
      event.preventDefault()
      const q = searchValue.trim()
      setSearchOpen(false)
      navigate(`/library?search=${encodeURIComponent(q)}`)
    }
  }

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, unread: false })))
    setUnreadCount(0)
    try {
      await markAllInAppNotificationsRead()
    } catch {
      loadNotifications()
    }
  }

  const handleClickNotification = async (item) => {
    setNotificationsOpen(false)
    if (item.unread) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, unread: false } : n))
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))
      markInAppNotificationRead(item.id).catch(() => {})
    }
    if (item.actionUrl) {
      navigate(item.actionUrl)
    }
  }

  const showAvatar =
    profile.avatar &&
    (!user || (profile.email || '').toLowerCase() === (user.email || '').toLowerCase())

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/80 px-4 backdrop-blur-xl sm:px-6 dark:border-white/[0.07] dark:bg-[#0B101D]/80">
      {/* Left: mobile menu toggle + workspace breadcrumb + page title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 lg:hidden dark:border-white/[0.08] dark:text-slate-300 dark:hover:bg-white/[0.06]"
        >
          <Menu className="h-4.5 w-4.5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="hidden text-xs font-medium text-slate-400 sm:inline dark:text-slate-500">
              {settings.workspace.name}
            </span>
            <span className="hidden text-xs text-slate-300 sm:inline dark:text-slate-700">/</span>
            <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg dark:text-white">
              {pageTitle}
            </h1>
          </div>
        </div>
      </div>

      {/* Right: global search, notifications, theme toggle, user profile */}
      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Global search input */}
        <div className="relative hidden sm:block" ref={searchContainerRef}>
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            ref={searchInputRef}
            type="search"
            value={searchValue}
            onFocus={() => setSearchOpen(true)}
            onKeyDown={handleSearchKeyDown}
            onChange={(e) => {
              setSearchValue(e.target.value)
              setSearchOpen(true)
            }}
            placeholder="Search content, campaigns..."
            aria-label="Search"
            aria-expanded={searchOpen && hasSearchQuery}
            className="h-9 w-52 rounded-xl border border-slate-200/90 bg-slate-50/90 pr-12 pl-8.5 text-xs font-medium text-slate-800 placeholder:text-slate-400 transition-all focus:w-64 focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none md:w-60 lg:w-72 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-500 dark:focus:bg-[#111827]"
          />
          <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 lg:inline-block dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-slate-500">
            ⌘K
          </kbd>

          {searchOpen && hasSearchQuery && (
            <div className="absolute right-0 mt-2 w-96 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xl shadow-slate-900/10 dark:border-white/[0.08] dark:bg-[#111827] dark:shadow-black/50">
              {totalSearchMatches === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No campaigns or posts matching{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    “{searchValue.trim()}”
                  </span>
                </div>
              ) : (
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {searchResults.campaigns.length > 0 && (
                    <div className="p-2">
                      <p className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                        Campaigns
                      </p>
                      {searchResults.campaigns.map((camp) => (
                        <button
                          key={camp.campaign_id}
                          type="button"
                          onClick={() => handleSelectCampaign(camp)}
                          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                        >
                          <FolderKanban className="h-4 w-4 shrink-0 text-indigo-500 dark:text-indigo-400" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {camp.campaignName}
                            </p>
                            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                              {camp.productName}
                              {camp.objective ? ` · ${camp.objective}` : ''}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.contents.length > 0 && (
                    <div className="p-2">
                      <p className="px-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
                        Content
                      </p>
                      {searchResults.contents.map((item) => (
                        <button
                          key={item.content_id}
                          type="button"
                          onClick={() => handleSelectContent(item)}
                          className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.05]"
                        >
                          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <PlatformBadge platform={item.platform} />
                              <StatusBadge status={item.status} />
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500 dark:border-white/[0.07] dark:bg-white/[0.02] dark:text-slate-400">
                Press <kbd className="rounded border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-white/[0.1] dark:bg-white/[0.05]">Enter</kbd> to filter in Content Library
              </div>
            </div>
          )}
        </div>

        {/* Notifications */}
        <div className="relative" ref={notificationsRef}>
          <button
            type="button"
            onClick={() => {
              const nextOpen = !notificationsOpen
              setNotificationsOpen(nextOpen)
              setProfileOpen(false)
              if (nextOpen) loadNotifications()
            }}
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
            className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-indigo-600 ring-2 ring-white dark:bg-violet-400 dark:ring-[#0B101D]" />
            )}
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xl shadow-slate-900/10 dark:border-white/[0.08] dark:bg-[#111827] dark:shadow-black/50">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-white/[0.07]">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    Notifications
                  </span>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                    {unreadCount} new
                  </span>
                </div>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                  >
                    <Check className="h-3 w-3" />
                    Mark read
                  </button>
                )}
              </div>
              <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto dark:divide-white/[0.06]">
                {notifications.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    You&apos;re all caught up — no notifications yet.
                  </div>
                ) : (
                  notifications.map((item) => {
                    const dotColor = !item.unread
                      ? 'bg-slate-300 dark:bg-slate-700'
                      : item.severity === 'error'
                        ? 'bg-rose-500 dark:bg-rose-400'
                        : item.severity === 'warning'
                          ? 'bg-amber-500 dark:bg-amber-400'
                          : item.severity === 'success'
                            ? 'bg-emerald-500 dark:bg-emerald-400'
                            : 'bg-indigo-600 dark:bg-violet-400'
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleClickNotification(item)}
                        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                      >
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </p>
                            <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">
                              {formatRelativeTime(item.createdAt)}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            {item.description}
                          </p>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Theme toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08] dark:hover:text-white"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>

        {/* User profile */}
        <div className="relative" ref={profileRef}>
          <button
            type="button"
            onClick={() => {
              setProfileOpen((prev) => !prev)
              setNotificationsOpen(false)
            }}
            aria-label="User profile"
            aria-expanded={profileOpen}
            className="flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-white py-1 pr-2.5 pl-1.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:bg-slate-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
          >
            {showAvatar ? (
              <img
                src={profile.avatar}
                alt={`${displayName} avatar`}
                className="h-7 w-7 rounded-lg object-cover"
              />
            ) : (
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-xs font-semibold text-white">
                {initials}
              </span>
            )}
            <div className="hidden text-left md:block">
              <p className="text-xs font-semibold leading-tight text-slate-800 dark:text-slate-100">
                {displayName}
              </p>
              <p className="text-[11px] leading-tight text-slate-400 dark:text-slate-400">
                {isApprover ? 'Approver' : 'Creator'}
                {displayTitle && displayTitle !== (isApprover ? 'Approver' : 'Creator')
                  ? ` · ${displayTitle}`
                  : ''}
              </p>
            </div>
            <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 md:block" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xl shadow-slate-900/10 dark:border-white/[0.08] dark:bg-[#111827] dark:shadow-black/50">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-xs font-semibold text-white">
                  {initials}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {displayName}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {displayEmail}
                  </p>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-white/[0.07]">
                <span
                  className={[
                    'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold',
                    isApprover
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                      : 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
                  ].join(' ')}
                >
                  {isApprover ? (
                    <ShieldCheck className="h-3 w-3" />
                  ) : (
                    <UserCheck className="h-3 w-3" />
                  )}
                  {isApprover ? 'Approver' : 'Creator'}
                </span>
                {displayTitle && (
                  <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {displayTitle}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false)
                  logout()
                }}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-rose-500/30 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
