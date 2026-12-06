import { apiUrl, request } from './client'

export const configurations = ['semantic', 'keyword', 'hybrid', 'hybrid_reranked'] as const
export type Configuration = typeof configurations[number]
export const configurationLabel: Record<Configuration, string> = {
  semantic: 'Semantic vector', keyword: 'BM25 keyword', hybrid: 'Hybrid RRF', hybrid_reranked: 'Hybrid + reranker',
}
export const activeStatuses = ['queued', 'preparing', 'running', 'cancelling']

export interface EvaluationDataset {
  title: string
  version: string
  digest: string
  documents: number
  passages: number
  questions: number
  answerable: number
  categories: Record<string, number>
}

export interface EvaluationOptions {
  configurations: Configuration[]
  top_k: number
  generation_sample: number
}

export interface EvaluationRun {
  id: string
  dataset: EvaluationDataset
  options: EvaluationOptions
  status: 'queued' | 'preparing' | 'running' | 'cancelling' | 'completed' | 'cancelled' | 'failed'
  created_at: string
  finished_at: string | null
  completed: number
  total: number
  current: { configuration: Configuration; question_id: string } | null
  error: string | null
}

export interface EvaluationSummary {
  configuration: Configuration
  questions: number
  answerable: number
  unanswerable: number
  precision_at_k: number | null
  recall_at_k: number | null
  hit_rate_at_k: number | null
  mrr_at_k: number | null
  ndcg_at_k: number | null
  retrieval_ms: number | null
  rerank_ms: number | null
  response_ms: number | null
  generation_ms: number | null
  evidence_coverage: number | null
  citation_reference_validity: number | null
  valid_references: number
  invalid_references: number
  unanswerable_generation_attempts: number
  unanswerable_abstention: number | null
  unanswerable_empty_retrieval: number | null
  generation_attempts: number
  generation_errors: number
  ollama_calls: number
}

interface Passage {
  passage_id: string
  document: string
  text: string
}

export interface EvaluationCase {
  configuration: Configuration
  question_id: string
  question: string
  category: string
  expected_answer: string | null
  expected: (Passage & { grade: number })[]
  retrieved: (Passage & { rank: number })[]
  metrics: { precision: number; recall: number; hit_rate: number; reciprocal_rank: number; ndcg: number } | null
  timings: { retrieval_ms: number | null; rerank_ms: number | null }
  answer: {
    error?: string
    text?: string
    abstained?: boolean
    response_ms?: number | null
    evidence_coverage?: number | null
    citation_passage_ids?: string[]
    invalid_reference_details?: string[]
  } | null
}

export interface EvaluationReport extends EvaluationRun {
  summary: EvaluationSummary[]
  rows: EvaluationCase[]
  elapsed_ms: number
  setup_ms: number | null
  embedding_model: string
  reranker_model: string
}

export const evaluationApi = {
  dataset: (signal?: AbortSignal) => request<EvaluationDataset>('/evaluation/dataset', { signal }),
  runs: (signal?: AbortSignal) => request<EvaluationRun[]>('/evaluation/runs', { signal }),
  status: (id: string, signal?: AbortSignal) => request<EvaluationRun>(`/evaluation/runs/${id}`, { signal }),
  report: (id: string, signal?: AbortSignal) => request<EvaluationReport>(`/evaluation/runs/${id}/report`, { signal }),
  start: (body: EvaluationOptions) => request<EvaluationRun>('/evaluation/runs', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }),
  cancel: (id: string) => request<EvaluationRun>(`/evaluation/runs/${id}/cancel`, { method: 'POST' }),
  exportUrl: (id: string, format: 'json' | 'csv') => apiUrl(`/evaluation/runs/${id}/export?format=${format}`),
}
