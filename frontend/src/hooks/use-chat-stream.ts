import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, isAbort } from '../api/client'
import type { ChatRequest, ChatResult, Message } from '../api/types'
import { queries, refreshStats } from './queries'

interface PendingChat {
  request: ChatRequest
  stage?: 'retrieving' | 'generating'
  text: string
  state: 'running' | 'failed' | 'canceled'
  error?: unknown
}

export function useChatStream(onResult: (result: ChatResult) => void) {
  const client = useQueryClient()
  const controller = useRef<AbortController | null>(null)
  const [pending, setPending] = useState<PendingChat | null>(null)

  useEffect(() => () => controller.current?.abort(), [])

  async function send(request: ChatRequest) {
    if (controller.current) return
    const active = new AbortController()
    controller.current = active
    setPending({ request, text: '', state: 'running' })
    try {
      const result = await api.streamChat(request, {
        status: (stage) => setPending((current) => current ? { ...current, stage } : current),
        delta: (text) => setPending((current) => current ? { ...current, text: current.text + text } : current),
      }, active.signal)
      if (active.signal.aborted) return
      const key = queries.messages(result.conversation_id).queryKey
      client.setQueryData<Message[]>(key, (previous) => {
        if (!previous && request.conversation_id) return previous
        const messages = previous ?? []
        const position = messages.at(-1)?.position ?? 0
        const created_at = new Date().toISOString()
        const common = { conversation_id: result.conversation_id, created_at }
        return [
          ...messages,
          { ...common, id: `user-${result.message_id}`, position: position + 1, role: 'user', content: request.query, citations: [], coverage: null },
          { ...common, id: result.message_id, position: position + 2, role: 'assistant', content: result.answer, citations: result.citations, coverage: result.coverage },
        ]
      })
      onResult(result)
      setPending(null)
      void client.invalidateQueries({ queryKey: key })
      void client.invalidateQueries({ queryKey: ['conversations'] })
    } catch (error) {
      const canceled = active.signal.aborted || isAbort(error)
      setPending((current) => current ? {
        ...current, text: '', state: canceled ? 'canceled' : 'failed', error,
      } : current)
    } finally {
      controller.current = null
      void refreshStats(client)
    }
  }

  return {
    pending, send,
    cancel: () => controller.current?.abort(),
    clear: () => setPending(null),
  }
}
