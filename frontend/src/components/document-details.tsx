import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, FileText, RefreshCw, Trash2 } from 'lucide-react'
import type { Chunk, DocumentInfo } from '../api/types'
import { queries } from '../hooks/queries'
import { dateTimeLabel, formatBytes, formatCount } from '../utils/format'
import { DocumentIcon } from './document-icon'
import { Empty, ErrorNotice, Modal, Skeleton, Spinner, StatusBadge } from './ui'

const limit = 20

function PageText({ chunks }: { chunks: Chunk[] }) {
  const pages = new Map<number | null, string>()
  let previous: Chunk | undefined
  for (const chunk of chunks) {
    const overlap = previous?.page === chunk.page ? Math.max(0, previous.end_char - chunk.start_char) : 0
    pages.set(chunk.page, (pages.get(chunk.page) ?? '') + chunk.text.slice(overlap))
    previous = chunk
  }
  return <div className="preview-text">{Array.from(pages, ([page, text]) => (
    <section key={page ?? 'doc'}>{page !== null && <h4>Page {page}</h4>}<p>{text}</p></section>
  ))}</div>
}

export function DocumentDetails({ id, onClose, reindex, reindexing, remove }: {
  id: string; onClose: () => void; reindex: (id: string) => void; reindexing: boolean; remove: (document: DocumentInfo) => void
}) {
  const [offset, setOffset] = useState(0)
  const [mode, setMode] = useState<'text' | 'chunks'>('text')
  const information = useQuery(queries.document(id))
  const preview = useQuery({ ...queries.preview(id, offset, limit), enabled: Boolean(information.data?.chunk_count) })
  const document = information.data

  return (
    <Modal title="Document details" onClose={onClose} className="details-modal">
      {information.isPending ? <Skeleton label="Loading document" /> : information.isError ? <ErrorNotice error={information.error} retry={() => void information.refetch()} /> : (
        <>
          {document && (
            <>
              <div className="document-detail-heading"><DocumentIcon type={document.file_type} /><h3>{document.filename}</h3><StatusBadge value={document.status} /></div>
              <dl className="metadata-grid">
                <div><dt>File type</dt><dd>{document.file_type.slice(1).toUpperCase()}</dd></div>
                <div><dt>File size</dt><dd>{formatBytes(document.size_bytes)}</dd></div>
                <div><dt>Characters</dt><dd>{formatCount(document.character_count)}</dd></div>
                <div><dt>Chunks</dt><dd>{formatCount(document.chunk_count)}</dd></div>
                <div><dt>Added</dt><dd>{dateTimeLabel(document.created_at)}</dd></div>
                <div><dt>Last updated</dt><dd>{dateTimeLabel(document.updated_at)}</dd></div>
                {document.page_count !== null && <div><dt>Pages</dt><dd>{document.page_count}</dd></div>}
                <div className="metadata-hash"><dt>SHA-256</dt><dd><code>{document.file_hash}</code></dd></div>
              </dl>
              {document.error && <ErrorNotice error={new Error(document.error)} />}
              <div className="preview-header">
                <h3>Indexed preview</h3>
                <div className="segmented" role="group" aria-label="Preview format">
                  <button aria-pressed={mode === 'text'} onClick={() => setMode('text')}>Text preview</button>
                  <button aria-pressed={mode === 'chunks'} onClick={() => setMode('chunks')}>Chunks</button>
                </div>
              </div>
              {!document.chunk_count ? <Empty icon={FileText} title="No indexed text" description="The preview is available after indexing completes." /> : preview.isPending ? <Skeleton label="Loading indexed text" /> : preview.isError ? <ErrorNotice error={preview.error} retry={() => void preview.refetch()} /> : (
                <>
                  {mode === 'text' ? <PageText chunks={preview.data?.chunks ?? []} /> : (
                    <ol className="preview-chunks">{preview.data?.chunks.map((chunk) => (
                      <li key={chunk.id}><div><strong>Chunk {chunk.position + 1}</strong>{chunk.page !== null && <span>Page {chunk.page}</span>}<code>{chunk.id}</code></div><p>{chunk.text}</p></li>
                    ))}</ol>
                  )}
                  {(offset > 0 || preview.data?.next_offset != null) && (
                    <div className="preview-pagination">
                      <button className="button button-secondary button-small" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - limit))}><ArrowLeft size={15} />Previous</button>
                      <span className="muted">Chunks {offset + 1}–{offset + (preview.data?.chunks.length ?? 0)}</span>
                      <button className="button button-secondary button-small" disabled={preview.data?.next_offset == null} onClick={() => setOffset(preview.data?.next_offset ?? offset)}>Next<ArrowRight size={15} /></button>
                    </div>
                  )}
                </>
              )}
              <div className="modal-actions spread">
                <button className="button button-secondary text-danger" disabled={reindexing} onClick={() => remove(document)}><Trash2 size={16} />Delete document</button>
                <button className="button button-primary" disabled={reindexing || document.status === 'processing'} onClick={() => { setOffset(0); reindex(id) }}>{reindexing ? <Spinner /> : <RefreshCw size={16} />}Reindex document</button>
              </div>
            </>
          )}
        </>
      )}
    </Modal>
  )
}
