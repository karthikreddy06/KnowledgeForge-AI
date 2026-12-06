import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, FileText, ShieldCheck, X } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import type { Citation, Coverage } from '../api/types'
import { queries } from '../hooks/queries'
import { ErrorNotice, Skeleton, StatusBadge } from './ui'

export function AnswerMarkdown({ text, citations = [], onCitation }: {
  text: string; citations?: Citation[]; onCitation?: (citation: Citation) => void
}) {
  const byNumber = new Map(citations.map((citation) => [citation.number, citation]))
  const content = text.replace(/\[(\d+)\]/g, (match, number: string) =>
    byNumber.has(Number(number)) ? `[${number}](#source-${number})` : match,
  )
  return (
    <div className="markdown">
      <ReactMarkdown components={{
        a: ({ href, children }) => {
          const match = /^#source-(\d+)$/.exec(href ?? '')
          const citation = match ? byNumber.get(Number(match[1])) : undefined
          if (!citation || !onCitation) return <span>{children}</span>
          return (
            <button className="inline-citation" aria-label={`Open citation ${citation.number}: ${citation.filename}`} onClick={() => onCitation(citation)}>
              {citation.number}
            </button>
          )
        },
        img: ({ alt }) => alt ? <span>{alt}</span> : null,
      }}>{content}</ReactMarkdown>
    </div>
  )
}

function Highlight({ text, excerpt }: { text: string; excerpt: string }) {
  const offset = text.indexOf(excerpt)
  if (offset < 0) return <>{text}</>
  return <>{text.slice(0, offset)}<mark>{excerpt}</mark>{text.slice(offset + excerpt.length)}</>
}

function SourceCard({ source, expanded, select }: { source: Citation; expanded: boolean; select: () => void }) {
  const [context, setContext] = useState(false)
  const preview = useQuery({
    ...queries.preview(source.document_id, source.chunk_position, 1), enabled: context && expanded, retry: false,
  })
  const matchingChunk = preview.data?.chunks.find((chunk) => chunk.id === source.chunk_id)

  return (
    <li className={`source-card ${expanded ? 'source-active' : ''}`}>
      <button className="source-title" aria-expanded={expanded} onClick={select}>
        <span className="inline-citation">{source.number}</span>
        <span><strong>{source.filename}</strong><small>{source.page === null ? `Chunk ${source.chunk_position + 1}` : `Page ${source.page} · Chunk ${source.chunk_position + 1}`}</small></span>
        <ChevronDown size={16} />
      </button>
      {expanded && (
        <div className="source-content">
          <div className="source-verified"><ShieldCheck size={15} />Verified excerpt</div>
          <blockquote><mark>{source.excerpt}</mark></blockquote>
          <dl><dt>Chunk ID</dt><dd><code>{source.chunk_id}</code></dd></dl>
          <button className="text-link" onClick={() => setContext(!context)}><FileText size={15} />{context ? 'Hide source context' : 'Show source context'}</button>
          {context && (
            <div className="source-context">
              {preview.isPending ? <Skeleton lines={2} label="Loading source context" /> : matchingChunk ? (
                <p><Highlight text={matchingChunk.text} excerpt={source.excerpt} /></p>
              ) : preview.isError && !('status' in preview.error && preview.error.status === 404) ? (
                <ErrorNotice error={preview.error} retry={() => void preview.refetch()} />
              ) : <p className="muted">The current index no longer contains this chunk. The verified excerpt remains available above.</p>}
            </div>
          )}
        </div>
      )}
    </li>
  )
}

export function SourcePanel({ citations, selected, onSelect, coverage, onClose }: {
  citations: Citation[]; selected: number | null; onSelect: (number: number | null) => void; coverage: Coverage | null; onClose: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const previous = document.activeElement
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView?.({ block: 'nearest' })
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <aside className="panel source-panel" aria-labelledby="sources-heading">
      <header className="panel-header"><div><h2 id="sources-heading" tabIndex={-1} ref={heading}>Source evidence</h2><p>{citations.length} supporting {citations.length === 1 ? 'excerpt' : 'excerpts'}</p></div>
        <button className="icon-button" aria-label="Close source evidence" onClick={onClose}><X size={19} /></button></header>
      {coverage && <div className="source-coverage"><StatusBadge value={coverage.status} />{coverage.invalid_references.length > 0 && <small>{coverage.invalid_references.length} invalid references excluded</small>}</div>}
      <ol className="source-list">{citations.map((source) => <SourceCard key={source.number} source={source} expanded={selected === source.number} select={() => onSelect(selected === source.number ? null : source.number)} />)}</ol>
    </aside>
  )
}
