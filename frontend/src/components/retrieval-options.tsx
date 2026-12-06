import { useId, useState } from 'react'
import { BookOpen, ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { modes, type Mode, type SearchRequest } from '../api/types'
import { queries, useDocuments } from '../hooks/queries'
import { modeDescription, modeLabel } from '../utils/format'
import { ErrorNotice, HelpTip, Skeleton } from './ui'

export interface RetrievalOptions {
  mode: Mode
  topK?: string
  rerank?: boolean
  documentIds: string[]
}

export const defaultOptions: RetrievalOptions = { mode: 'hybrid', documentIds: [] }

export function searchBody(query: string, options: RetrievalOptions): SearchRequest {
  return {
    query: query.trim(),
    top_k: options.topK ? Number(options.topK) : undefined,
    rerank: options.rerank,
    document_ids: options.documentIds.length ? options.documentIds : undefined,
  }
}

export const validTopK = (value?: string) => value === undefined || (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 30)

export function RetrievalControls({ options, onChange, showMode = true, inline = false }: {
  options: RetrievalOptions; onChange: (options: RetrievalOptions) => void; showMode?: boolean; inline?: boolean
}) {
  const settings = useQuery(queries.settings)
  const modeId = useId()
  const topKId = useId()
  const [pickerOpen, setPickerOpen] = useState(false)
  const documents = useDocuments(pickerOpen)
  const candidates = documents.data?.filter((document) => document.status === 'ready' || document.chunk_count > 0) ?? []

  function toggleDocument(id: string, checked: boolean) {
    const documentIds = checked ? [...options.documentIds, id] : options.documentIds.filter((item) => item !== id)
    onChange({ ...options, documentIds })
  }

  return (
    <div className={`retrieval-controls ${inline ? 'retrieval-inline' : ''}`}>
      {showMode && (
        <div className="field"><span><label htmlFor={modeId}>Retrieval mode</label> <HelpTip label="About retrieval methods" text={modeDescription[options.mode]} /></span>
          <select id={modeId} className="control" value={options.mode} onChange={(event) => onChange({ ...options, mode: event.target.value as Mode })}>
            {modes.map((mode) => <option key={mode} value={mode}>{modeLabel[mode]}</option>)}
          </select>
        </div>
      )}
      <div className="field"><span><label htmlFor={topKId}>Top-K</label> <HelpTip label="About Top-K" text="Maximum source chunks returned per retrieval request." /></span>
        <input id={topKId} className="control" type="number" min={1} max={30} step={1} value={options.topK ?? settings.data?.top_k ?? ''} placeholder="API default"
          onChange={(event) => onChange({ ...options, topK: event.target.value })} />
      </div>
      <label className="toggle-label">
        <input type="checkbox" className="switch" checked={options.rerank ?? settings.data?.rerank_enabled ?? true} onChange={(event) => onChange({ ...options, rerank: event.target.checked })} />
        <span>Rerank results<small>Cross-encoder</small></span>
      </label>
      <details className="document-picker" onToggle={(event) => setPickerOpen(event.currentTarget.open)}>
        <summary className="button button-secondary"><BookOpen size={16} /><span>{options.documentIds.length ? `Documents (${options.documentIds.length})` : 'All documents'}</span><ChevronDown size={15} /></summary>
        <div className="picker-popover">
          <div className="picker-title"><strong>Filter documents</strong>{options.documentIds.length > 0 && <button type="button" className="text-link" onClick={() => onChange({ ...options, documentIds: [] })}>Clear</button>}</div>
          {documents.isPending ? <Skeleton lines={2} /> : documents.isError ? <ErrorNotice error={documents.error} retry={() => void documents.refetch()} /> : !candidates.length ? <p className="muted">No indexed documents available.</p> : (
            <ul>{candidates.map((document) => (
              <li key={document.id}><label><input type="checkbox" checked={options.documentIds.includes(document.id)} onChange={(event) => toggleDocument(document.id, event.target.checked)} disabled={options.documentIds.length >= 100 && !options.documentIds.includes(document.id)} /><span>{document.filename}</span></label></li>
            ))}</ul>
          )}
          <p className="field-note">An empty selection searches the entire knowledge base.</p>
        </div>
      </details>
    </div>
  )
}

export function ChatRetrievalControls(props: Omit<Parameters<typeof RetrievalControls>[0], 'inline'>) {
  const [open, setOpen] = useState(false)
  return (
    <details className="chat-controls" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="text-link"><SlidersHorizontal size={16} />Retrieval settings <ChevronDown size={15} /></summary>
      {open && <RetrievalControls {...props} inline />}
    </details>
  )
}
