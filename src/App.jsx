import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AppLayout } from './components/layout/AppLayout'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { ToastProvider } from './context/ToastContext'
import { LoginPage } from './pages/LoginPage'

const OverviewPage = lazy(() =>
  import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage }))
)
const IdeationBotPage = lazy(() =>
  import('./pages/IdeationBotPage').then((m) => ({ default: m.IdeationBotPage }))
)
const CreateContentPage = lazy(() =>
  import('./pages/CreateContentPage').then((m) => ({ default: m.CreateContentPage }))
)
const ContentLibraryPage = lazy(() =>
  import('./pages/ContentLibraryPage').then((m) => ({ default: m.ContentLibraryPage }))
)
const ContactsPage = lazy(() =>
  import('./pages/ContactsPage').then((m) => ({ default: m.ContactsPage }))
)
const ApprovalQueuePage = lazy(() =>
  import('./pages/ApprovalQueuePage').then((m) => ({ default: m.ApprovalQueuePage }))
)
const ContentCalendarPage = lazy(() =>
  import('./pages/ContentCalendarPage').then((m) => ({ default: m.ContentCalendarPage }))
)
const AuditLogPage = lazy(() =>
  import('./pages/AuditLogPage').then((m) => ({ default: m.AuditLogPage }))
)
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
)

function PageFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
        Loading page...
      </div>
    </div>
  )
}

function AppRoutes() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] dark:bg-[#080C16]">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600 dark:text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          Loading workspace...
        </div>
      </div>
    )
  }

  if (!user) {
    return <LoginPage />
  }

  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="ideation" element={<IdeationBotPage />} />
          <Route path="create" element={<CreateContentPage />} />
          <Route path="library" element={<ContentLibraryPage />} />
          <Route path="contacts" element={<ContactsPage />} />
          <Route path="approvals" element={<ApprovalQueuePage />} />
          <Route path="calendar" element={<ContentCalendarPage />} />
          <Route path="audit-log" element={<AuditLogPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}

/**
 * Root application component configuring theme, toast notifications, auth, and client-side routes.
 */
export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  )
}
