import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query'
import { api } from '../api/client'

export const queries = {
  documents: queryOptions({ queryKey: ['documents', 'all'], queryFn: ({ signal }) => api.documents(signal) }),
  recentDocuments: queryOptions({ queryKey: ['documents', 'recent'], queryFn: ({ signal }) => api.recentDocuments(signal) }),
  document: (id: string) => queryOptions({ queryKey: ['documents', 'details', id], queryFn: ({ signal }) => api.document(id, signal) }),
  preview: (id: string, offset: number, limit: number) => queryOptions({
    queryKey: ['documents', 'preview', id, offset, limit], queryFn: ({ signal }) => api.preview(id, offset, limit, signal),
  }),
  health: queryOptions({ queryKey: ['health'], queryFn: ({ signal }) => api.health(signal), staleTime: 30_000 }),
  stats: queryOptions({ queryKey: ['stats'], queryFn: ({ signal }) => api.stats(signal) }),
  activity: (days: number) => queryOptions({ queryKey: ['activity', days], queryFn: ({ signal }) => api.activity(days, signal) }),
  settings: queryOptions({ queryKey: ['settings'], queryFn: ({ signal }) => api.settings(signal) }),
  conversations: queryOptions({ queryKey: ['conversations', 'all'], queryFn: ({ signal }) => api.conversations(signal) }),
  recentConversations: queryOptions({
    queryKey: ['conversations', 'recent'], queryFn: ({ signal }) => api.recentConversations(signal),
  }),
  messages: (id: string) => queryOptions({ queryKey: ['messages', id], queryFn: ({ signal }) => api.messages(id, signal) }),
}

export function useDocuments(enabled = true) {
  return useQuery({
    ...queries.documents,
    enabled,
    refetchInterval: (query) => query.state.data?.some((document) => document.status === 'processing') ? 5_000 : false,
  })
}

export function refreshStats(client: QueryClient) {
  return Promise.all([
    client.invalidateQueries({ queryKey: ['stats'] }),
    client.invalidateQueries({ queryKey: ['activity'] }),
  ])
}
