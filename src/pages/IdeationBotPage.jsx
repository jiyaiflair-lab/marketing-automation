import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useToast } from '../context/ToastContext'
import { CHANNELS, OBJECTIVES } from '../data/briefOptions'
import {
  convertIdeaToCampaign,
  createIdeationSession,
  deleteIdeationSession,
  fetchIdeationSessionDetail,
  fetchIdeationSessions,
  fetchIdeationSourcesStatus,
  sendIdeationMessage,
} from '../services/apiClient'
import { saveCampaign, setActiveCampaignId } from '../services/contentStore'

const STARTER_PROMPTS = [
  'Give me 4 trending LinkedIn & Instagram ideas for this week',
  'What angles are getting attention right now for our audience?',
  'Suggest 3 cold email hooks + subject lines around current trends',
]

const EMPTY_CONTEXT = {
  niche: '',
  audience: '',
  objective: 'Brand Awareness',
  channels: ['LinkedIn', 'Instagram'],
  region: 'US',
}

/**
 * Conversational Content Ideation Bot backed by live web/trend signals and AI synthesis.
 */
export function IdeationBotPage() {
  const navigate = useNavigate()
  const { showToast } = useToast()

  const [sourcesStatus, setSourcesStatus] = useState([])
  const [sessions, setSessions] = useState([])
  const [activeSessionId, setActiveSessionId] = useState(null)
  const [messages, setMessages] = useState([])
  const [context, setContext] = useState(EMPTY_CONTEXT)
  const [input, setInput] = useState('')
  const [fetchTrends, setFetchTrends] = useState(true)

  const [loadingSessions, setLoadingSessions] = useState(true)
  const [sending, setSending] = useState(false)
  const [creatingCampaignId, setCreatingCampaignId] = useState(null)
  const [copiedIdeaId, setCopiedIdeaId] = useState(null)

  const scrollEndRef = useRef(null)

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  const loadSessionDetail = useCallback(async (sessionId) => {
    try {
      const detail = await fetchIdeationSessionDetail(sessionId)
      setActiveSessionId(detail.session.session_id)
      setMessages(detail.messages || [])
      setContext({
        ...EMPTY_CONTEXT,
        ...(detail.session.context || {}),
        channels:
          detail.session.context?.channels?.length > 0
            ? detail.session.context.channels
            : EMPTY_CONTEXT.channels,
      })
    } catch (error) {
      showToast({
        title: 'Could not load chat',
        description: error?.message || 'Unable to load ideation session.',
        type: 'error',
      })
    }
  }, [showToast])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const [srcList, sessList] = await Promise.all([
          fetchIdeationSourcesStatus().catch(() => []),
          fetchIdeationSessions().catch(() => []),
        ])
        if (!active) return
        setSourcesStatus(Array.isArray(srcList) ? srcList : [])
        const safeSessions = Array.isArray(sessList) ? sessList : []
        setSessions(safeSessions)
        if (safeSessions.length > 0) {
          await loadSessionDetail(safeSessions[0].session_id)
        }
      } finally {
        if (active) setLoadingSessions(false)
      }
    })()
    return () => {
      active = false
    }
  }, [loadSessionDetail])

  const handleNewChat = async () => {
    try {
      const created = await createIdeationSession(context)
      setSessions((prev) => [created, ...prev])
      setActiveSessionId(created.session_id)
      setMessages([])
    } catch (error) {
      showToast({
        title: 'Could not start chat',
        description: error?.message || 'Unable to create ideation session.',
        type: 'error',
      })
    }
  }

  const handleDeleteSession = async (sessionId, e) => {
    e.stopPropagation()
    try {
      await deleteIdeationSession(sessionId)
      const next = sessions.filter((s) => s.session_id !== sessionId)
      setSessions(next)
      if (activeSessionId === sessionId) {
        if (next.length > 0) {
          await loadSessionDetail(next[0].session_id)
        } else {
          setActiveSessionId(null)
          setMessages([])
        }
      }
    } catch (error) {
      showToast({
        title: 'Delete failed',
        description: error?.message || 'Unable to delete chat session.',
        type: 'error',
      })
    }
  }

  const handleToggleChannel = (channel) => {
    setContext((prev) => {
      const exists = prev.channels.includes(channel)
      const next = exists
        ? prev.channels.filter((c) => c !== channel)
        : [...prev.channels, channel]
      return { ...prev, channels: next.length > 0 ? next : [channel] }
    })
  }

  const handleSend = async (textOverride) => {
    const text = (textOverride ?? input).trim()
    if (!text || sending) return

    setSending(true)
    if (!textOverride) setInput('')
    try {
      let targetSessionId = activeSessionId
      if (!targetSessionId) {
        const created = await createIdeationSession(context)
        targetSessionId = created.session_id
        setActiveSessionId(targetSessionId)
        setSessions((prev) => [created, ...prev])
      }

      const response = await sendIdeationMessage(targetSessionId, {
        message: text,
        context,
        fetchTrends,
      })

      setSessions((prev) => {
        const others = prev.filter((s) => s.session_id !== response.session.session_id)
        return [response.session, ...others]
      })
      setMessages((prev) => [...prev, response.userMessage, response.assistantMessage])
    } catch (error) {
      if (!textOverride) setInput(text)
      showToast({
        title: 'Ideation request failed',
        description: error?.message || 'Unable to generate trend-backed ideas.',
        type: 'error',
      })
    } finally {
      setSending(false)
    }
  }

  const handleCopyIdea = async (idea) => {
    const body = [
      `${idea.title} (${idea.channel})`,
      idea.hook ? `Hook: ${idea.hook}` : '',
      idea.angle ? `Angle: ${idea.angle}` : '',
      idea.cta ? `CTA: ${idea.cta}` : '',
    ]
      .filter(Boolean)
      .join('\n')
    try {
      await navigator.clipboard.writeText(body)
      setCopiedIdeaId(idea.id)
      window.setTimeout(() => setCopiedIdeaId(null), 1600)
    } catch {
      // Clipboard unavailable
    }
  }

  const handleUseInCampaign = async (idea) => {
    setCreatingCampaignId(idea.id)
    try {
      const campaign = await convertIdeaToCampaign({ idea, context })
      saveCampaign(campaign)
      setActiveCampaignId(campaign.campaign_id)
      showToast({
        title: 'Campaign brief created',
        description: `Pre-filled "${campaign.campaignName}" — ready to generate drafts.`,
        type: 'success',
      })
      navigate(`/create?campaignId=${encodeURIComponent(campaign.campaign_id)}`)
    } catch (error) {
      showToast({
        title: 'Could not create campaign',
        description: error?.message || 'Unable to convert idea into a campaign brief.',
        type: 'error',
      })
    } finally {
      setCreatingCampaignId(null)
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]">
      {/* Left Rail: Sessions & Live Sources */}
      <aside className="space-y-4">
        <button
          type="button"
          onClick={handleNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500"
        >
          <MessageSquarePlus className="h-4 w-4" />
          New Ideation Chat
        </button>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="px-2 pb-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
            Recent Chats
          </p>
          {loadingSessions ? (
            <div className="flex items-center justify-center py-6 text-xs text-slate-400">
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              Loading...
            </div>
          ) : sessions.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-slate-400">
              No chats yet. Start brainstorming →
            </p>
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {sessions.map((sess) => {
                const active = sess.session_id === activeSessionId
                return (
                  <div
                    key={sess.session_id}
                    onClick={() => loadSessionDetail(sess.session_id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && loadSessionDetail(sess.session_id)}
                    className={[
                      'group flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition-colors',
                      active
                        ? 'bg-indigo-50 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800/60',
                    ].join(' ')}
                  >
                    <span className="truncate">{sess.title}</span>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSession(sess.session_id, e)}
                      aria-label="Delete chat"
                      className="shrink-0 rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 dark:hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Live Trend Sources */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
            <Globe className="h-3 w-3" />
            Live Trend Sources
          </div>
          <div className="space-y-1.5">
            {sourcesStatus.map((src) => (
              <div
                key={src.id}
                className="flex items-center justify-between gap-2 text-[11px]"
                title={src.envKey ? `Env key: ${src.envKey}` : 'Built-in (no key required)'}
              >
                <span className={src.configured ? 'font-medium text-slate-700 dark:text-slate-200' : 'text-slate-400 dark:text-slate-500'}>
                  {src.label}
                </span>
                <span
                  className={[
                    'rounded-full px-1.5 py-0.5 text-[9px] font-semibold',
                    src.configured
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                      : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-500',
                  ].join(' ')}
                >
                  {src.configured ? 'Active' : 'Optional'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Chat Column */}
      <section className="flex min-h-[70vh] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        {/* Context Bar */}
        <div className="space-y-3 border-b border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            <input
              type="text"
              value={context.niche}
              onChange={(e) => setContext((p) => ({ ...p, niche: e.target.value }))}
              placeholder="Product / Niche (e.g. AI CRM for SaaS)"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={context.audience}
              onChange={(e) => setContext((p) => ({ ...p, audience: e.target.value }))}
              placeholder="Target audience (e.g. B2B founders)"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <select
              value={context.objective}
              onChange={(e) => setContext((p) => ({ ...p, objective: e.target.value }))}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {OBJECTIVES.map((obj) => (
                <option key={obj} value={obj}>
                  {obj}
                </option>
              ))}
            </select>
            <select
              value={context.region}
              onChange={(e) => setContext((p) => ({ ...p, region: e.target.value }))}
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="US">Trends Region: US</option>
              <option value="IN">Trends Region: India (IN)</option>
              <option value="GB">Trends Region: UK (GB)</option>
              <option value="CA">Trends Region: Canada (CA)</option>
              <option value="AU">Trends Region: Australia (AU)</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {CHANNELS.map((ch) => {
                const selected = context.channels.includes(ch)
                return (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => handleToggleChannel(ch)}
                    className={[
                      'rounded-lg px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset transition-colors',
                      selected
                        ? 'bg-indigo-50 text-indigo-700 ring-indigo-300 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/40'
                        : 'bg-white text-slate-500 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700',
                    ].join(' ')}
                  >
                    {ch}
                  </button>
                )
              })}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={fetchTrends}
                onChange={(e) => setFetchTrends(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Pull live trends
            </label>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <Lightbulb className="h-6 w-6" />
              </div>
              <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
                Trend-Backed Content Ideation
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Fill in your niche and audience above, then ask for fresh campaign ideas across
                LinkedIn, Instagram, Email, or Internal Announcements.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSend(prompt)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500/40"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.message_id}
                className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}
              >
                {msg.role === 'user' ? (
                  <div className="max-w-2xl rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-2.5 text-sm text-white shadow-xs">
                    {msg.content}
                  </div>
                ) : (
                  <div className="w-full max-w-3xl space-y-2">
                    <div className="rounded-2xl rounded-bl-sm border border-slate-200/80 bg-slate-50/80 px-4 py-3.5 text-sm leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
                      <p className="whitespace-pre-wrap">{msg.content}</p>

                      {msg.ideas?.length > 0 && (
                        <ol className="mt-3.5 space-y-3 border-t border-slate-200/70 pt-3.5 dark:border-slate-800">
                          {msg.ideas.map((idea, idx) => (
                            <li key={idea.id || `${idea.title}-${idx}`} className="text-[13px]">
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {idx + 1}. {idea.title}
                                </span>
                                <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                                  {idea.channel}
                                  {idea.format ? ` · ${idea.format}` : ''}
                                </span>
                              </div>
                              {idea.hook && (
                                <p className="mt-0.5 text-slate-700 dark:text-slate-200">
                                  <span className="font-medium text-slate-500 dark:text-slate-400">
                                    Hook:{' '}
                                  </span>
                                  “{idea.hook}”
                                </p>
                              )}
                              {idea.angle && (
                                <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                                  {idea.angle}
                                </p>
                              )}
                              {idea.whyTrending && (
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  <span className="font-medium">Why now:</span> {idea.whyTrending}
                                </p>
                              )}
                              {idea.cta && (
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                                  <span className="font-medium">CTA:</span> {idea.cta}
                                </p>
                              )}
                              <div className="mt-1.5 flex items-center gap-3 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => handleCopyIdea(idea)}
                                  className="inline-flex items-center gap-1 font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                                >
                                  {copiedIdeaId === idea.id ? (
                                    <>
                                      <Check className="h-3 w-3 text-emerald-600" />
                                      Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      Copy
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={creatingCampaignId === idea.id}
                                  onClick={() => handleUseInCampaign(idea)}
                                  className="inline-flex items-center gap-1 font-semibold text-indigo-600 transition-colors hover:text-indigo-500 disabled:opacity-60 dark:text-indigo-400"
                                >
                                  {creatingCampaignId === idea.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <ArrowRight className="h-3 w-3" />
                                  )}
                                  Use in Campaign
                                </button>
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}

                      {msg.provider && (
                        <p className="mt-3 inline-flex items-center gap-1 text-[10px] font-medium text-slate-400">
                          <Sparkles className="h-3 w-3" />
                          {msg.provider}
                        </p>
                      )}
                    </div>

                    {msg.sources?.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 px-1">
                        <span className="text-[10px] font-semibold text-slate-400 uppercase">
                          Sources:
                        </span>
                        {msg.sources.map((src) => (
                          <a
                            key={src.url}
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex max-w-[220px] items-center gap-1 truncate rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                            title={`${src.source} — ${src.title}`}
                          >
                            <span className="truncate">{src.title}</span>
                            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              {fetchTrends ? 'Scanning live trends and generating ideas...' : 'Thinking...'}
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleSend()
          }}
          className="flex items-end gap-2 border-t border-slate-100 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
        >
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            placeholder="Ask for trending topics, hooks, angles, or refine an earlier idea..."
            className="max-h-32 min-h-[42px] flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-xs font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Send
          </button>
        </form>
      </section>
    </div>
  )
}
