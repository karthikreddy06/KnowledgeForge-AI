export const modes = ['semantic', 'keyword', 'hybrid'] as const
export type Mode = (typeof modes)[number]
export type DocumentStatus = 'processing' | 'ready' | 'failed'
export type CoverageStatus = 'verified' | 'partial' | 'insufficient'
export type Service = 'postgres' | 'qdrant' | 'ollama'

export interface DocumentInfo {
  id: string
  filename: string
  file_type: string
  file_hash: string
  size_bytes: number
  status: DocumentStatus
  error: string | null
  page_count: number | null
  character_count: number
  chunk_count: number
  created_at: string
  updated_at: string
}

export interface Chunk {
  id: string
  document_id: string
  position: number
  page: number | null
  start_char: number
  end_char: number
  text: string
}

export interface Preview {
  document: DocumentInfo
  chunks: Chunk[]
  offset: number
  next_offset: number | null
}

export interface UploadResult {
  document: DocumentInfo
  document_id: string
  filename: string
  file_type: string
  character_count: number
  text?: string
  chunk_count: number
  chunks?: string[]
}

export interface Timings {
  semantic_ms: number | null
  keyword_ms: number | null
  fusion_ms: number | null
  rerank_ms: number | null
  retrieval_ms: number | null
  generation_ms: number | null
}

export interface SearchRequest {
  query: string
  top_k?: number
  document_ids?: string[]
  rerank?: boolean
}

export interface SearchHit {
  chunk: Chunk
  filename: string
  semantic_score: number | null
  keyword_score: number | null
  rrf_score: number | null
  rerank_score: number | null
}

export interface SearchResult {
  query_id: string | null
  mode: Mode
  results: SearchHit[]
  timings: Timings
}

export interface ChatRequest extends SearchRequest {
  mode: Mode
  conversation_id?: string
}

export interface Citation {
  number: number
  document_id: string
  filename: string
  page: number | null
  chunk_id: string
  chunk_position: number
  excerpt: string
}

export interface Coverage {
  status: CoverageStatus
  cited_passages: number
  checked_references: number
  invalid_references: string[]
}

export interface ChatResult {
  conversation_id: string
  message_id: string
  query_id: string
  answer: string
  citations: Citation[]
  coverage: Coverage
  timings: Timings
}

export interface Conversation {
  id: string
  title: string
  created_at: string
  updated_at: string
}

export interface Message {
  id: string
  conversation_id: string
  position: number
  role: 'user' | 'assistant'
  content: string
  citations: Citation[]
  coverage: Coverage | null
  created_at: string
}

export interface Statistics {
  documents: Record<DocumentStatus, number>
  chunks: number
  conversations: number
  messages: number
  queries: number
  query_outcomes: Record<string, number>
  average_timings_ms: Timings
}

export interface QueryActivity {
  daily_queries: Array<{ date: string; count: number }>
  retrieval_modes: Record<Mode, number>
  citation_coverage: Record<CoverageStatus, number>
  average_response_ms: number | null
  response_count: number
}

export interface Health {
  status: 'healthy' | 'degraded'
  services: Record<Service, 'up' | 'down'>
}

export interface RuntimeSettings {
  chunk_size: number
  chunk_overlap: number
  top_k: number
  retrieval_candidates: number
  rrf_k: number
  semantic_weight: number
  keyword_weight: number
  semantic_min_score: number
  rerank_enabled: boolean
  rerank_candidates: number
  ollama_model: string
  ollama_timeout: number
  context_window: number
  generation_tokens: number
  history_turns: number
}
