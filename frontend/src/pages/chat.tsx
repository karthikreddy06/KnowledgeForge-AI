import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight, ArrowUp, BookOpen, Copy, Layers3, MessageSquareText, Plus, RotateCcw, Sparkles, Square, Trash2,
} from 'lucide-react'
import { api } from '../api/client'
import type { Citation, Conversation, Coverage, Message } from '../api/types'
import { AnswerMarkdown, SourcePanel } from '../components/citations'
import { ChatRetrievalControls, defaultOptions, searchBody, validTopK, type RetrievalOptions } from '../components/retrieval-options'
import { Confirm, Empty, ErrorNotice, PageHeader, Skeleton, Spinner, StatusBadge } from '../components/ui'
import { queries, refreshStats } from '../hooks/queries'
import { useChatStream } from '../hooks/use-chat-stream'
import { useToast } from '../state/toasts'
import { dateLabel } from '../utils/format'

interface SourceSelection { citations: Citation[]; selected: number | null; coverage: Coverage | null }

const suggestions = [
  'What is the emergency access code for the Alder Relay?',
  'Who is the Alder Relay maintenance owner?',
  'What is the Tideglass Warehouse inventory reference?',
]

function ChatMessage({ message, openSources }: { message: Message; openSources: (selection: SourceSelection) => void }) {
  const toast = useToast()
  const assistant = message.role === 'assistant'
  const show = (number: number | null) => openSources({ citations: message.citations, selected: number, coverage: message.coverage })

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content)
      toast('Answer copied to clipboard.')
    } catch {
      toast('Clipboard access was unavailable.', 'error')
    }
  }

  return (
    <article className={`chat-message message-${message.role}`} aria-label={assistant ? 'Assistant answer' : 'Your message'}>
      {assistant && <span className="assistant-mark"><Layers3 size={18} /></span>}
      <div className="message-body">
        <div className="message-label">{assistant ? 'KnowledgeForge AI' : 'You'}</div>
        {assistant ? <AnswerMarkdown text={message.content} citations={message.citations} onCitation={(source) => show(source.number)} /> : <p className="user-text">{message.content}</p>}
        {assistant && (
          <div className="answer-tools">
            {message.coverage && <StatusBadge value={message.coverage.status} />}
            {message.citations.length > 0 && <button className="button button-secondary button-small" onClick={() => show(message.citations[0]?.number ?? null)}><BookOpen size={15} />{message.citations.length} {message.citations.length === 1 ? 'source' : 'sources'}</button>}
            <button className="icon-button" title="Copy answer" aria-label="Copy answer" onClick={() => void copy()}><Copy size={16} /></button>
          </div>
        )}
      </div>
    </article>
  )
}

export default function Chat() {
  const [params, setParams] = useSearchParams()
  const id = params.get('conversation')
  const [prompt, setPrompt] = useState('')
  const [options, setOptions] = useState<RetrievalOptions>(defaultOptions)
  const [selection, setSelection] = useState<SourceSelection | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null)
  const client = useQueryClient()
  const toast = useToast()
  const transcript = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLTextAreaElement>(null)
  const keepBottom = useRef(true)
  const conversations = useQuery(queries.conversations)
  const messages = useQuery({ ...queries.messages(id ?? ''), enabled: !!id })
  const { pending, send, cancel, clear } = useChatStream((result) => {
    if (id !== result.conversation_id) setParams({ conversation: result.conversation_id }, { replace: true })
  })
  const activeConversation = conversations.data?.find((item) => item.id === id)
  const working = pending?.state === 'running'
  const renderedPending = pending && (pending.request.conversation_id ?? null) === id ? pending : null

  const remove = useMutation({
    mutationFn: api.deleteConversation,
    onSuccess: (_, removedId) => {
      if (id === removedId) chooseConversation()
      client.removeQueries({ queryKey: queries.messages(removedId).queryKey })
      void client.invalidateQueries({ queryKey: ['conversations'] })
      void refreshStats(client)
      setDeleteTarget(null)
      toast('Conversation deleted.')
    },
  })

  useEffect(() => {
    keepBottom.current = true
  }, [id])

  useEffect(() => {
    if (keepBottom.current && transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight
  }, [messages.data, renderedPending])

  function chooseConversation(conversationId?: string) {
    if (working) return
    setParams(conversationId ? { conversation: conversationId } : {})
    clear()
    setPrompt('')
    setSelection(null)
    keepBottom.current = true
    composer.current?.focus()
  }

  function submit(question = prompt) {
    if (!question.trim() || !validTopK(options.topK) || working) return
    keepBottom.current = true
    setPrompt('')
    void send({ ...searchBody(question, options), mode: options.mode, conversation_id: id ?? undefined })
  }

  function retry() {
    if (!renderedPending || working) return
    keepBottom.current = true
    void send(renderedPending.request)
  }

  function recordScroll() {
    const view = transcript.current
    if (view) keepBottom.current = view.scrollHeight - view.scrollTop - view.clientHeight < 105
  }

  const hasMessages = (messages.data?.length ?? 0) > 0 || Boolean(renderedPending)
  const stage = renderedPending?.stage === 'retrieving' ? 'Retrieving passages…'
    : renderedPending?.stage === 'generating' ? 'Generating with Ollama…' : 'Connecting to the local engine…'

  return (
    <div className="page-stack chat-page">
      <PageHeader title="AI Chat" description="Ask a question and inspect the document excerpts behind each answer." />
      <div className={`chat-layout ${selection ? 'with-evidence' : ''}`}>
        <aside className="panel conversation-panel" aria-label="Conversation history">
          <header><h2>Conversations</h2></header>
          <button className="button button-secondary new-chat" disabled={working} onClick={() => chooseConversation()}><Plus size={17} />New chat</button>
          {conversations.isPending ? <Skeleton lines={3} /> : conversations.isError ? <ErrorNotice error={conversations.error} retry={() => void conversations.refetch()} /> : conversations.data.length ? (
            <ul className="conversation-list">{conversations.data.map((item) => (
              <li className={item.id === id ? 'selected' : ''} key={item.id}>
                <button className="conversation-link" disabled={working} onClick={() => chooseConversation(item.id)} aria-current={item.id === id ? 'true' : undefined}><MessageSquareText size={17} /><span><strong>{item.title}</strong><small>{dateLabel(item.updated_at)}</small></span></button>
                <button className="icon-button conversation-delete" aria-label={`Delete conversation ${item.title}`} title="Delete conversation" disabled={working} onClick={() => { remove.reset(); setDeleteTarget(item) }}><Trash2 size={15} /></button>
              </li>
            ))}</ul>
          ) : <p className="conversation-empty">Your saved conversations will appear here.</p>}
        </aside>
        <section className="panel chat-thread" aria-label="Chat conversation">
          <header className="thread-header"><div><span className="assistant-mark"><Layers3 size={19} /></span><div><h2>{activeConversation?.title ?? 'New conversation'}</h2><p>Grounded in your knowledge base</p></div></div>
            {selection && <button className="icon-button" title="Hide sources" aria-label="Hide sources" onClick={() => setSelection(null)}><BookOpen size={18} /></button>}
          </header>
          <div className="chat-transcript" ref={transcript} onScroll={recordScroll}>
            {id && messages.isPending && !hasMessages ? <Skeleton lines={5} label="Loading conversation" /> : messages.isError ? <ErrorNotice error={messages.error} retry={() => void messages.refetch()} /> : !hasMessages ? (
              <div className="chat-welcome"><Empty icon={Sparkles} title="What would you like to know?" description="Ask about your indexed documents or start with a question from the Alderspan sample collection." />
                <div className="suggestions">{suggestions.map((question) => <button key={question} onClick={() => { setPrompt(question); composer.current?.focus() }}>{question}<ArrowRight size={16} /></button>)}</div>
                <Link className="text-link" to="/knowledge">Open the knowledge base <ArrowRight size={15} /></Link>
              </div>
            ) : (
              <>
                {messages.data?.map((message) => <ChatMessage key={message.id} message={message} openSources={setSelection} />)}
                {renderedPending && (
                  <>
                    <article className="chat-message message-user" aria-label="Your message"><div className="message-body"><div className="message-label">You</div><p className="user-text">{renderedPending.request.query}</p></div></article>
                    {renderedPending.state === 'running' ? (
                      <div className="pending-answer" role="status"><Spinner />{renderedPending.text ? <AnswerMarkdown text={renderedPending.text} /> : stage}</div>
                    ) : renderedPending.state === 'failed' ? (
                      <div className="chat-retry"><ErrorNotice error={renderedPending.error} /><button className="button button-secondary button-small" onClick={retry}><RotateCcw size={15} />Retry question</button></div>
                    ) : <div className="chat-retry"><p className="muted" role="status">Request canceled.</p><button className="button button-secondary button-small" onClick={retry}><RotateCcw size={15} />Retry question</button></div>}
                  </>
                )}
              </>
            )}
          </div>
          <form className="chat-form" onSubmit={(event: FormEvent) => { event.preventDefault(); submit() }}>
            <ChatRetrievalControls options={options} onChange={setOptions} />
            <div className="composer">
              <textarea ref={composer} value={prompt} onChange={(event) => setPrompt(event.target.value)} aria-label="Ask a question" placeholder="Ask a question about your documents…" rows={2} maxLength={1000}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit() }
                }} />
              {working ? <button className="button button-secondary composer-send" type="button" aria-label="Stop response" title="Stop response" onClick={cancel}><Square size={17} /></button> : (
                <button className="button button-primary composer-send" type="submit" title="Send message" aria-label="Send message" disabled={!prompt.trim() || !validTopK(options.topK) || Boolean(id && messages.isPending)}><ArrowUp size={20} /></button>
              )}
            </div>
            {!validTopK(options.topK) ? <p className="field-error">Enter a whole number from 1 to 30 for Top-K.</p> : <p className="field-note">Enter to send · Shift+Enter for a new line</p>}
          </form>
        </section>
        {selection && <SourcePanel key={selection.citations.map((source) => source.chunk_id).join(',')} citations={selection.citations} selected={selection.selected} coverage={selection.coverage} onClose={() => setSelection(null)} onSelect={(selected) => setSelection({ ...selection, selected })} />}
      </div>
      {deleteTarget && <Confirm title="Delete conversation?" description={`“${deleteTarget.title}” and its message history will be removed.`} onClose={() => setDeleteTarget(null)} confirm={() => remove.mutate(deleteTarget.id)} busy={remove.isPending} error={remove.error} />}
    </div>
  )
}
