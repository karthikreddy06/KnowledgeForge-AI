import { readEvents } from './sse'
import type {
  ChatRequest, ChatResult, Conversation, DocumentInfo, Health, Message, Mode,
  Preview, QueryActivity, RuntimeSettings, SearchRequest, SearchResult, Statistics, UploadResult,
} from './types'

const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '')
type ErrorBody = { detail?: unknown; code?: string; document_id?: string; errors?: { field: string; message: string }[] }

export class ApiError extends Error {
  status: number
  code?: string
  documentId?: string

  constructor(status: number, body: ErrorBody = {}) {
    const detail = typeof body.detail === 'string' ? body.detail : undefined
    const validation = body.errors?.map((error) => error.message).join(' ')
    super(validation || detail || (status === 0 ? 'Could not reach KnowledgeForge AI.' : `Request failed (HTTP ${status}).`))
    this.name = 'ApiError'
    this.status = status
    this.code = body.code
    this.documentId = body.document_id
  }
}

export function isAbort(error: unknown) {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError'
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong.'
}

export const apiUrl = (path: string) => base + path

async function send(path: string, init: RequestInit = {}) {
  try {
    return await fetch(`${base}${path}`, init)
  } catch (error) {
    if (isAbort(error)) throw error
    throw new ApiError(0)
  }
}

async function failure(response: Response) {
  const body = await response.json().catch(() => ({})) as ErrorBody | null
  return new ApiError(response.status, body || {})
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await send(path, init)
  if (!response.ok) throw await failure(response)
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

function json(method: 'POST' | 'PATCH', body: object, signal?: AbortSignal): RequestInit {
  return { method, signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

async function allPages<T>(path: string, signal?: AbortSignal): Promise<T[]> {
  const items: T[] = []
  const pageSize = 200
  for (let offset = 0; ; offset += pageSize) {
    const batch = await request<T[]>(`${path}?offset=${offset}&limit=${pageSize}`, { signal })
    items.push(...batch)
    if (batch.length < pageSize) return items
  }
}

type StreamStage = 'retrieving' | 'generating'
interface StreamHandlers {
  status?: (stage: StreamStage) => void
  delta?: (text: string) => void
}

export const api = {
  stats: (signal?: AbortSignal) => request<Statistics>('/stats', { signal }),
  activity: (days: number, signal?: AbortSignal) => request<QueryActivity>(`/stats/activity?days=${days}`, { signal }),
  async health(signal?: AbortSignal): Promise<Health> {
    const response = await send('/health', { signal })
    if (!response.ok && response.status !== 503) throw await failure(response)
    const health = await response.json().catch(() => null) as Health | null
    if (!health?.services || !['healthy', 'degraded'].includes(health.status)) {
      throw new ApiError(response.status, { detail: 'The API health response was unavailable.' })
    }
    return health
  },
  settings: (signal?: AbortSignal) => request<RuntimeSettings>('/settings', { signal }),
  saveSettings: (changes: Partial<RuntimeSettings>) => request<RuntimeSettings>('/settings', json('PATCH', changes)),
  documents: (signal?: AbortSignal) => allPages<DocumentInfo>('/documents', signal),
  recentDocuments: (signal?: AbortSignal) => request<DocumentInfo[]>('/documents?limit=5', { signal }),
  document: (id: string, signal?: AbortSignal) => request<DocumentInfo>(`/documents/${encodeURIComponent(id)}`, { signal }),
  preview: (id: string, offset: number, limit: number, signal?: AbortSignal) =>
    request<Preview>(`/documents/${encodeURIComponent(id)}/preview?offset=${offset}&limit=${limit}`, { signal }),
  reindex: (id: string) => request<DocumentInfo>(`/documents/${encodeURIComponent(id)}/reindex`, { method: 'POST' }),
  deleteDocument: (id: string) => request<void>(`/documents/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  conversations: (signal?: AbortSignal) => allPages<Conversation>('/conversations', signal),
  recentConversations: (signal?: AbortSignal) => request<Conversation[]>('/conversations?limit=5', { signal }),
  deleteConversation: (id: string) => request<void>(`/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  messages: (id: string, signal?: AbortSignal) => allPages<Message>(`/conversations/${encodeURIComponent(id)}/messages`, signal),
  search: (mode: Mode, body: SearchRequest, signal?: AbortSignal) =>
    request<SearchResult>(`/search/${mode}`, json('POST', body, signal)),
  async streamChat(body: ChatRequest, handlers: StreamHandlers, signal?: AbortSignal): Promise<ChatResult> {
    const response = await send('/chat/stream', json('POST', body, signal))
    if (!response.ok) throw await failure(response)
    if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
      throw new ApiError(502, { detail: 'The API did not return a chat stream.' })
    }

    for await (const event of readEvents(response.body)) {
      if (!['status', 'delta', 'result', 'error'].includes(event.name)) continue
      let payload
      try {
        payload = JSON.parse(event.data)
      } catch {
        throw new ApiError(502, { detail: 'The chat stream returned an invalid event.' })
      }
      if (event.name === 'status' && ['retrieving', 'generating'].includes(payload?.stage)) handlers.status?.(payload.stage)
      if (event.name === 'delta' && typeof payload?.text === 'string') handlers.delta?.(payload.text)
      if (event.name === 'error') throw new ApiError(payload?.status ?? 500, payload || {})
      if (event.name === 'result' && payload?.conversation_id && payload?.message_id) return payload as ChatResult
    }
    throw new ApiError(502, { detail: 'The chat stream ended before the answer was confirmed.' })
  },
  upload(file: File, onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<UploadResult> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      const abort = () => xhr.abort()
      const removeListener = () => signal?.removeEventListener('abort', abort)
      if (signal?.aborted) {
        reject(new DOMException('Upload canceled.', 'AbortError'))
        return
      }
      signal?.addEventListener('abort', abort, { once: true })
      xhr.open('POST', apiUrl('/documents/upload?include_text=false'))
      xhr.responseType = 'json'
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(event.loaded / event.total)
      }
      xhr.onload = () => {
        removeListener()
        if (xhr.status >= 200 && xhr.status < 300 && xhr.response?.document) resolve(xhr.response as UploadResult)
        else reject(new ApiError(xhr.status, xhr.response || {}))
      }
      xhr.onerror = () => {
        removeListener()
        reject(new ApiError(0))
      }
      xhr.onabort = () => {
        removeListener()
        reject(new DOMException('Upload canceled.', 'AbortError'))
      }
      const data = new FormData()
      data.append('file', file)
      xhr.send(data)
    })
  },
}
