import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { ThemeProvider } from './context/ThemeContext'
import { ToastProvider } from './context/ToastContext'
import { ApprovalQueuePage } from './pages/ApprovalQueuePage'
import { ContentCalendarPage } from './pages/ContentCalendarPage'
import { ContentLibraryPage } from './pages/ContentLibraryPage'
import { CreateContentPage } from './pages/CreateContentPage'
import { OverviewPage } from './pages/OverviewPage'
import { SettingsPage } from './pages/SettingsPage'

/**
 * Root application component configuring theme, toast notifications, and client-side routes.
 */
export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<OverviewPage />} />
              <Route path="create" element={<CreateContentPage />} />
              <Route path="library" element={<ContentLibraryPage />} />
              <Route path="approvals" element={<ApprovalQueuePage />} />
              <Route path="calendar" element={<ContentCalendarPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </ThemeProvider>
  )
}
