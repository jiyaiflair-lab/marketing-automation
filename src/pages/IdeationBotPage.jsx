import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  ExternalLink,
  FilePlus2,
  Globe,
  Loader2,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { ChatMarkdown } from '../components/ideation/ChatMarkdown'
import { useToast } from '../context/ToastContext'
import { CHANNELS, OBJECTIVES } from '../data/briefOptions'
import {
  convertIdeaToCampaign,
  createBrandDoc,
  createIdeationSession,
  createUserMemory,
  deleteBrandDoc,
  deleteIdeationSession,
  deleteUserMemory,
  fetchBrandDocs,
  fetchIdeationSessionDetail,
  fetchIdeationSessions,
  fetchIdeationSourcesStatus,
  fetchUserMemories,
  reindexBrandRag,
  sendIdeationMessage,
  uploadBrandDocPdf,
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
  const [useBrandRag, setUseBrandRag] = useState(true)

  const [brandDocs, setBrandDocs] = useState([])
  const [syncingRag, setSyncingRag] = useState(false)
  const [docModalOpen, setDocModalOpen] = useState(false)
  const [docForm, setDocForm] = useState({ title: '', filename: '', contentText: '', pdfData: '' })
  const [savingDoc, setSavingDoc] = useState(false)

  const [memories, setMemories] = useState([])
  const [newMemoryFact, setNewMemoryFact] = useState('')
  const [savingMemory, setSavingMemory] = useState(false)

  const [loadingSessions, setLoadingSessions] = useState(true)
  const [sending, setSending] = useState(false)
  const [creatingCampaignId, setCreatingCampaignId] = useState(null)
  const [copiedIdeaId, setCopiedIdeaId] = useState(null)
  const [expandedSourcesIds, setExpandedSourcesIds] = useState({})

  const toggleSources = (messageId) => {
    setExpandedSourcesIds((prev) => ({ ...prev, [messageId]: !prev[messageId] }))
  }

  const messagesContainerRef = useRef(null)

  useEffect(() => {
    const el = messagesContainerRef.current
    if (!el) return
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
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
        const [srcList, sessList, docList, memList] = await Promise.all([
          fetchIdeationSourcesStatus().catch(() => []),
          fetchIdeationSessions().catch(() => []),
          fetchBrandDocs().catch(() => []),
          fetchUserMemories().catch(() => []),
        ])
        if (!active) return
        setSourcesStatus(Array.isArray(srcList) ? srcList : [])
        setBrandDocs(Array.isArray(docList) ? docList : [])
        setMemories(Array.isArray(memList) ? memList : [])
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
      const freshContext = { ...EMPTY_CONTEXT }
      const created = await createIdeationSession(freshContext)
      setSessions((prev) => [created, ...prev])
      setActiveSessionId(created.session_id)
      setContext(freshContext)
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

    const tempUserId = `temp-${Date.now()}`
    const optimisticUserMessage = {
      message_id: tempUserId,
      session_id: activeSessionId || 'pending',
      role: 'user',
      content: text,
      ideas: [],
      sources: [],
    }

    setSending(true)
    if (!textOverride) setInput('')
    setMessages((prev) => [...prev, optimisticUserMessage])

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
        useBrandRag,
      })

      setSessions((prev) => {
        const others = prev.filter((s) => s.session_id !== response.session.session_id)
        return [response.session, ...others]
      })
      setMessages((prev) => [
        ...prev.map((m) => (m.message_id === tempUserId ? response.userMessage : m)),
        response.assistantMessage,
      ])
      if (
        response.assistantMessage?.sources?.some((s) =>
          String(s.url || '').startsWith('brand://')
        )
      ) {
        setExpandedSourcesIds((prev) => ({
          ...prev,
          [response.assistantMessage.message_id]: true,
        }))
      }
    } catch (error) {
      setMessages((prev) => prev.filter((m) => m.message_id !== tempUserId))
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

  const handleReindexRag = async () => {
    setSyncingRag(true)
    try {
      const res = await reindexBrandRag()
      showToast({
        title: 'Synced to Pinecone',
        description: `Indexed ${res.campaigns} campaigns, ${res.posts} posts, and ${res.docs} brand docs (${res.chunks} chunks).`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Pinecone sync failed',
        description: error?.message || 'Check PINECONE_API_KEY in backend/.env.',
        type: 'error',
      })
    } finally {
      setSyncingRag(false)
    }
  }

  const handleDocFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    if (isPdf) {
      if (file.size > 10 * 1024 * 1024) {
        showToast({
          title: 'PDF too large',
          description: 'Please upload a PDF 10 MB or smaller.',
          type: 'error',
        })
        e.target.value = ''
        return
      }
      const reader = new FileReader()
      reader.onload = () => {
        setDocForm((prev) => ({
          ...prev,
          filename: file.name,
          title: prev.title || file.name.replace(/\.[^.]+$/, ''),
          contentText: '',
          pdfData: String(reader.result || ''),
        }))
      }
      reader.readAsDataURL(file)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
      setDocForm((prev) => ({
        ...prev,
        filename: file.name,
        title: prev.title || file.name.replace(/\.[^.]+$/, ''),
        contentText: text,
        pdfData: '',
      }))
    }
    reader.readAsText(file)
  }

  const handleSaveBrandDoc = async (e) => {
    e.preventDefault()
    const hasPdf = Boolean(docForm.pdfData)
    if (!docForm.title.trim() || (!hasPdf && docForm.contentText.trim().length < 10)) return
    setSavingDoc(true)
    try {
      const created = hasPdf
        ? await uploadBrandDocPdf({
            title: docForm.title.trim(),
            filename: docForm.filename,
            pdfData: docForm.pdfData,
          })
        : await createBrandDoc({
            title: docForm.title.trim(),
            filename: docForm.filename,
            contentText: docForm.contentText.trim(),
          })
      setBrandDocs((prev) => [created, ...prev])
      setDocForm({ title: '', filename: '', contentText: '', pdfData: '' })
      setDocModalOpen(false)
      showToast({
        title: 'Brand doc indexed',
        description: `"${created.title}" split into ${created.chunkCount} vector chunks in Pinecone.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Could not index brand doc',
        description: error?.message || 'Unable to upload brand knowledge.',
        type: 'error',
      })
    } finally {
      setSavingDoc(false)
    }
  }

  const handleDeleteBrandDoc = async (docId) => {
    try {
      await deleteBrandDoc(docId)
      setBrandDocs((prev) => prev.filter((d) => d.doc_id !== docId))
      showToast({
        title: 'Brand doc removed',
        description: 'Deleted from PostgreSQL and Pinecone.',
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Delete failed',
        description: error?.message || 'Unable to delete brand document.',
        type: 'error',
      })
    }
  }

  const handleAddMemory = async (e) => {
    e.preventDefault()
    const fact = newMemoryFact.trim()
    if (fact.length < 3 || savingMemory) return
    setSavingMemory(true)
    try {
      const created = await createUserMemory(fact)
      setMemories((prev) => [created, ...prev])
      setNewMemoryFact('')
      showToast({
        title: 'Preference saved',
        description: 'Remembered across all future chats.',
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Could not save preference',
        description: error?.message || 'Unable to save memory note.',
        type: 'error',
      })
    } finally {
      setSavingMemory(false)
    }
  }

  const handleDeleteMemory = async (memoryId) => {
    try {
      await deleteUserMemory(memoryId)
      setMemories((prev) => prev.filter((m) => m.memory_id !== memoryId))
    } catch (error) {
      showToast({
        title: 'Delete failed',
        description: error?.message || 'Unable to remove preference.',
        type: 'error',
      })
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
    <div className="grid grid-cols-1 gap-5 lg:h-[calc(100vh-8rem)] lg:grid-cols-[260px_1fr] lg:overflow-hidden">
      {/* Left Rail: Sessions & Live Sources */}
      <aside className="min-h-0 space-y-4 lg:overflow-y-auto lg:pr-1">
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

        {/* Brand Knowledge (Pinecone RAG) */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              <Database className="h-3 w-3" />
              Brand Memory (RAG)
            </div>
            <span
              className={[
                'rounded-full px-1.5 py-0.5 text-[9px] font-semibold',
                sourcesStatus.find((s) => s.id === 'pinecone_rag')?.configured
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800',
              ].join(' ')}
            >
              {sourcesStatus.find((s) => s.id === 'pinecone_rag')?.configured
                ? 'Active'
                : 'No Key'}
            </span>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={syncingRag}
              onClick={handleReindexRag}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className={`h-3 w-3 ${syncingRag ? 'animate-spin' : ''}`} />
              {syncingRag ? 'Syncing...' : 'Sync DB'}
            </button>
            <button
              type="button"
              onClick={() => setDocModalOpen(true)}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-indigo-50 px-2 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              <FilePlus2 className="h-3 w-3" />
              Add Doc
            </button>
          </div>

          {brandDocs.length > 0 && (
            <div className="mt-2.5 space-y-1 border-t border-slate-100 pt-2 dark:border-slate-800">
              {brandDocs.map((doc) => (
                <div
                  key={doc.doc_id}
                  className="group flex items-center justify-between gap-1.5 text-[11px] text-slate-600 dark:text-slate-300"
                >
                  <span className="truncate" title={`${doc.title} (${doc.chunkCount} chunks)`}>
                    {doc.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteBrandDoc(doc.doc_id)}
                    aria-label={`Delete ${doc.title}`}
                    className="shrink-0 rounded p-0.5 text-slate-400 opacity-0 hover:text-rose-600 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Saved Preferences (cross-chat persistent memory) */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              <Sparkles className="h-3 w-3" />
              Saved Preferences
            </div>
            <span className="text-[10px] font-medium text-slate-400">{memories.length}</span>
          </div>
          <form onSubmit={handleAddMemory} className="flex gap-1.5">
            <input
              type="text"
              value={newMemoryFact}
              onChange={(e) => setNewMemoryFact(e.target.value)}
              placeholder="e.g. No emojis, B2B tone"
              className="h-7 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-900"
            />
            <button
              type="submit"
              disabled={savingMemory || newMemoryFact.trim().length < 3}
              aria-label="Add preference"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 disabled:opacity-40 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>
          {memories.length > 0 && (
            <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto border-t border-slate-100 pt-2 dark:border-slate-800">
              {memories.map((m) => (
                <li
                  key={m.memory_id}
                  className="group flex items-start justify-between gap-1.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300"
                >
                  <span className="min-w-0 flex-1">
                    {m.fact}
                    {m.source === 'auto' && (
                      <span className="ml-1 text-[9px] font-medium text-indigo-500">auto</span>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteMemory(m.memory_id)}
                    aria-label="Remove preference"
                    className="shrink-0 rounded p-0.5 text-slate-400 opacity-0 hover:text-rose-600 group-hover:opacity-100"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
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
      <section className="flex h-[calc(100vh-11rem)] min-h-[520px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs lg:h-full lg:min-h-0 dark:border-slate-800 dark:bg-slate-900">
        {/* Context Bar */}
        <div className="shrink-0 space-y-3 border-b border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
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

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={useBrandRag}
                  onChange={(e) => setUseBrandRag(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Use brand memory
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={fetchTrends}
                  onChange={(e) => setFetchTrends(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Pull live trends
              </label>
              {(context.niche || context.audience) && (
                <button
                  type="button"
                  onClick={() => setContext({ ...EMPTY_CONTEXT })}
                  className="rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Messages — clean ChatGPT / Claude style stream */}
        <div
          ref={messagesContainerRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-8"
        >
          {messages.length === 0 ? (
            <div className="mx-auto flex max-w-lg flex-col items-center justify-center py-16 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <Sparkles className="h-5 w-5" />
              </div>
              <h2 className="mt-4 text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
                What are we creating today?
              </h2>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                Ask naturally — brainstorm topics, refine hooks, or tap into current trends and your
                brand memory.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => handleSend(prompt)}
                    className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50/70 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:border-indigo-500/40"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-[740px] space-y-6">
              {messages.map((msg) =>
                msg.role === 'user' ? (
                  <div key={msg.message_id} className="flex justify-end">
                    <div className="max-w-[80%] rounded-3xl rounded-br-md bg-indigo-600 px-4 py-2.5 text-[14px] leading-relaxed text-white">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  <div key={msg.message_id} className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
                      <Sparkles className="h-3.5 w-3.5" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-3 text-[14px] leading-7 text-slate-800 dark:text-slate-200">
                      <ChatMarkdown text={msg.content} />

                      {msg.ideas?.length > 0 && (
                        <ol className="space-y-4 pt-1">
                          {msg.ideas.map((idea, idx) => (
                            <li
                              key={idea.id || `${idea.title}-${idx}`}
                              className="space-y-1 text-[14px] leading-relaxed"
                            >
                              <p className="text-slate-900 dark:text-white">
                                <span className="font-semibold">
                                  {idx + 1}. {idea.title}
                                </span>
                                <span className="ml-2 text-xs font-medium text-slate-400 dark:text-slate-500">
                                  {idea.channel}
                                  {idea.format ? ` · ${idea.format}` : ''}
                                </span>
                              </p>
                              {idea.hook && (
                                <p className="text-slate-700 dark:text-slate-200">
                                  “{idea.hook}”
                                </p>
                              )}
                              {idea.angle && (
                                <p className="text-[13px] text-slate-600 dark:text-slate-300">
                                  {idea.angle}
                                </p>
                              )}
                              {idea.whyTrending && (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {idea.whyTrending}
                                </p>
                              )}
                              {idea.similarPost && (
                                <div className="mt-1 inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-200/90 bg-amber-50/80 px-2.5 py-1 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                                  <AlertTriangle className="h-3 w-3 shrink-0" />
                                  <span>
                                    Similar to existing post:{' '}
                                    {idea.similarPost.contentId ? (
                                      <Link
                                        to={`/library?contentId=${encodeURIComponent(idea.similarPost.contentId)}`}
                                        className="font-semibold underline decoration-amber-400 underline-offset-2 hover:text-amber-900 dark:hover:text-amber-200"
                                      >
                                        {idea.similarPost.title}
                                      </Link>
                                    ) : (
                                      <span className="font-semibold">{idea.similarPost.title}</span>
                                    )}
                                    {idea.similarPost.platform ? ` · ${idea.similarPost.platform}` : ''}
                                    {idea.similarPost.status ? ` (${idea.similarPost.status})` : ''}
                                    {idea.similarPost.score
                                      ? ` · ${Math.round(idea.similarPost.score * 100)}% match`
                                      : ''}
                                  </span>
                                </div>
                              )}
                              <div className="flex items-center gap-3 pt-0.5 text-[11px] text-slate-400">
                                <button
                                  type="button"
                                  onClick={() => handleCopyIdea(idea)}
                                  className="inline-flex items-center gap-1 transition-colors hover:text-slate-700 dark:hover:text-slate-200"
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
                                  className="inline-flex items-center gap-1 font-medium text-indigo-600 transition-colors hover:text-indigo-500 disabled:opacity-60 dark:text-indigo-400"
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

                      {(msg.sources?.length > 0 || msg.provider) && (
                        <div className="pt-1">
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                            {msg.sources?.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleSources(msg.message_id)}
                                className="inline-flex items-center gap-1 font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                              >
                                <Globe className="h-3 w-3" />
                                Sources ({msg.sources.length})
                                {expandedSourcesIds[msg.message_id] ? (
                                  <ChevronUp className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </button>
                            )}
                            {msg.provider && <span>{msg.provider}</span>}
                          </div>

                          {msg.sources?.length > 0 && expandedSourcesIds[msg.message_id] && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {msg.sources.map((src) =>
                                String(src.url || '').startsWith('brand://') ? (
                                  <span
                                    key={src.url}
                                    title={src.snippet || src.title}
                                    className="inline-flex max-w-[240px] items-center gap-1 truncate rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
                                  >
                                    <Database className="h-2.5 w-2.5 shrink-0" />
                                    <span className="truncate">{src.title}</span>
                                  </span>
                                ) : (
                                  <a
                                    key={src.url}
                                    href={src.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex max-w-[240px] items-center gap-1 truncate rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                                    title={`${src.source} — ${src.title}`}
                                  >
                                    <span className="truncate">{src.title}</span>
                                    <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                                  </a>
                                )
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              )}

              {sending && (
                <div className="flex items-center gap-3">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                    Thinking...
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-slate-100 bg-white px-4 py-3.5 sm:px-8 dark:border-slate-800 dark:bg-slate-900">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleSend()
            }}
            className="mx-auto flex max-w-[740px] items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-2 transition-colors focus-within:border-indigo-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-500/15 dark:border-slate-700 dark:bg-slate-950/60"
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
              placeholder="Message ContentHub..."
              className="max-h-36 min-h-[38px] flex-1 resize-none bg-transparent px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition-colors hover:bg-indigo-500 disabled:bg-slate-300 dark:disabled:bg-slate-700"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </form>
        </div>
      </section>

      {docModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveBrandDoc}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Add Brand Knowledge Document
              </h3>
              <button
                type="button"
                onClick={() => setDocModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Upload a <code className="font-mono">.pdf</code>, <code className="font-mono">.txt</code>,{' '}
              <code className="font-mono">.md</code>, or <code className="font-mono">.csv</code> file
              (PDF max 10 MB) — or paste brand guidelines, product details, tone rules, or FAQs.
              Saved in PostgreSQL and indexed in Pinecone.
            </p>
            <input
              type="file"
              accept=".pdf,.txt,.md,.csv,application/pdf,text/plain,text/markdown"
              onChange={handleDocFileChange}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100 dark:text-slate-300"
            />
            {docForm.pdfData && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
                <span className="truncate font-medium">
                  PDF selected: {docForm.filename} (text extracted on upload)
                </span>
                <button
                  type="button"
                  onClick={() => setDocForm((p) => ({ ...p, pdfData: '', filename: '' }))}
                  className="shrink-0 text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                >
                  Clear
                </button>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Title *
              </label>
              <input
                type="text"
                required
                value={docForm.title}
                onChange={(e) => setDocForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Brand Voice Guide 2026"
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            {!docForm.pdfData && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Content *
                </label>
                <textarea
                  rows={7}
                  required
                  minLength={10}
                  value={docForm.contentText}
                  onChange={(e) => setDocForm((p) => ({ ...p, contentText: e.target.value }))}
                  placeholder="Paste your brand overview, target personas, product differentiators, prohibited claims, tone examples..."
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDocModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  savingDoc ||
                  !docForm.title.trim() ||
                  (!docForm.pdfData && docForm.contentText.trim().length < 10)
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {savingDoc && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save &amp; Index
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
