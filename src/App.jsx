import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AppLayout } from './components/layout/AppLayout'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { ToastProvider } from './context/ToastContext'
import { ApprovalQueuePage } from './pages/ApprovalQueuePage'
import { AuditLogPage } from './pages/AuditLogPage'
import { ContentCalendarPage } from './pages/ContentCalendarPage'
import { ContentLibraryPage } from './pages/ContentLibraryPage'
import { ContactsPage } from './pages/ContactsPage'
import { CreateContentPage } from './pages/CreateContentPage'
import { IdeationBotPage } from './pages/IdeationBotPage'
import { LoginPage } from './pages/LoginPage'
import { OverviewPage } from './pages/OverviewPage'
import { SettingsPage } from './pages/SettingsPage'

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
