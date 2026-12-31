import { useState } from 'react'
import { CheckCircle2, Loader2, Moon, ShieldCheck, Sparkles, Sun, UserCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'

const INPUT_CLASS =
  'h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700/90 dark:bg-slate-950/75 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-950 dark:focus:ring-indigo-500/25'

/**
 * Sign-in and first-time Approver setup screen shown before accessing the workspace.
 */
export function LoginPage() {
  const { needsSetup, login, bootstrapAdmin } = useAuth()
  const { theme, toggleTheme } = useTheme()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [jobTitle, setJobTitle] = useState('Marketing Lead')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (needsSetup && !name.trim()) {
      setError('Please enter your full name.')
      return
    }
    if (!email.trim() || !password) {
      setError('Please enter both email and password.')
      return
    }
    if (needsSetup && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    setSubmitting(true)
    try {
      if (needsSetup) {
        await bootstrapAdmin({
          name: name.trim(),
          email: email.trim(),
          password,
          jobTitle: jobTitle.trim(),
        })
      } else {
        await login({ email: email.trim(), password })
      }
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please check your credentials.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F8FAFC] px-4 py-12 dark:bg-[#080C16]">
      {/* Subtle ambient glow in dark mode */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[42rem] -translate-x-1/2 rounded-full bg-indigo-500/10 blur-3xl dark:bg-indigo-600/15"
      />

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        className="fixed top-4 right-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/90 bg-white/90 text-slate-600 shadow-xs backdrop-blur transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-white/[0.1] dark:bg-[#0F1625]/90 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="relative w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25 ring-1 ring-white/15">
            <Sparkles className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            ContentHub
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-300/80">
            {needsSetup
              ? 'Create your first workspace Approver account to get started.'
              : 'Sign in with your Creator or Approver account.'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/85 bg-white p-6 shadow-sm dark:border-white/[0.1] dark:bg-[#0F1625]/95 dark:shadow-xl dark:shadow-black/30">
          {needsSetup && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/80 p-3 text-xs text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div>
                <p className="font-semibold">First-time Workspace Setup</p>
                <p className="mt-0.5 opacity-90">
                  This account will have full <strong>Approver</strong> permissions and can add
                  Creators and other Approvers in Settings.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {needsSetup && (
              <>
                <div>
                  <label
                    htmlFor="auth-name"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Maya Lin"
                    required
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-title"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Job Title
                  </label>
                  <input
                    id="auth-title"
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Marketing Lead"
                    className={INPUT_CLASS}
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                required
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsSetup ? 'At least 6 characters' : 'Enter your password'}
                required
                className={INPUT_CLASS}
              />
            </div>

            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all hover:from-indigo-500 hover:to-violet-500 focus:ring-2 focus:ring-indigo-500/40 focus:outline-none disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {needsSetup ? 'Create Approver Account & Enter' : 'Sign In'}
            </button>
          </form>

          {!needsSetup && (
            <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 text-[11px] text-slate-500 dark:border-white/[0.08] dark:text-slate-300/80">
              <div className="rounded-xl border border-transparent bg-slate-50 p-2.5 dark:border-white/[0.06] dark:bg-white/[0.04]">
                <p className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-100">
                  <UserCheck className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
                  Creator
                </p>
                <p className="mt-0.5 leading-relaxed">
                  Briefs, draft generation, edits & approval submission.
                </p>
              </div>
              <div className="rounded-xl border border-transparent bg-slate-50 p-2.5 dark:border-white/[0.06] dark:bg-white/[0.04]">
                <p className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-100">
                  <CheckCircle2 className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                  Approver
                </p>
                <p className="mt-0.5 leading-relaxed">
                  Reviews, approvals, social connections & scheduling.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
