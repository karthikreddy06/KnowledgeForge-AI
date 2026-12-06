import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { BookOpen, ChevronRight, Download, Filter, RefreshCw, Search, Trash2, Upload } from 'lucide-react'
import { api, errorText } from '../api/client'
import type { DocumentInfo } from '../api/types'
import { DocumentDetails } from '../components/document-details'
import { DocumentIcon } from '../components/document-icon'
import { Confirm, Empty, ErrorNotice, PageHeader, PanelHeader, Skeleton, StatusBadge } from '../components/ui'
import { UploadDialog } from '../components/upload-dialog'
import { refreshStats, useDocuments } from '../hooks/queries'
import { useToast } from '../state/toasts'
import { dateLabel, formatBytes, formatCount } from '../utils/format'

const rowsPerPage = 12

export default function Knowledge() {
  const documents = useDocuments()
  const client = useQueryClient()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [filter, setFilter] = useState('')
  const [status, setStatus] = useState('all')
  const [type, setType] = useState('all')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(0)
  const [target, setTarget] = useState<DocumentInfo | null>(null)
  const selectedDocument = params.get('document')
  const showUpload = params.get('upload') === '1'

  const match = useMemo(() => {
    const keyword = filter.trim().toLowerCase()
    return (documents.data ?? []).filter((document) => (
      (status === 'all' || status === document.status) &&
      (type === 'all' || type === document.file_type) &&
      (document.filename.toLowerCase().includes(keyword) || document.id.toLowerCase().includes(keyword))
    )).sort((left, right) => {
      if (sort === 'name') return left.filename.localeCompare(right.filename, undefined, { sensitivity: 'base' })
      if (sort === 'chunks') return right.chunk_count - left.chunk_count
      return sort === 'oldest' ? left.created_at.localeCompare(right.created_at) : right.created_at.localeCompare(left.created_at)
    })
  }, [documents.data, filter, sort, status, type])

  function openDocument(id: string) { setParams({ document: id }) }
  function openUpload() { setParams({ upload: '1' }) }
  function closeDialog() { setParams({}) }

  function invalidateDocuments() {
    void client.invalidateQueries({ queryKey: ['documents'] })
    void refreshStats(client)
  }

  const reindex = useMutation({
    mutationFn: api.reindex,
    onSuccess: (document) => toast(`${document.filename} reindexed.`),
    onError: (error) => toast(errorText(error), 'error'),
    onSettled: invalidateDocuments,
  })
  const remove = useMutation({
    mutationFn: api.deleteDocument,
    onSuccess: (_, id) => {
      if (selectedDocument === id) closeDialog()
      setTarget(null)
      toast('Document deleted.')
    },
    onSettled: invalidateDocuments,
  })
  const visiblePage = Math.min(page, Math.max(0, Math.ceil(match.length / rowsPerPage) - 1))
  const visible = match.slice(visiblePage * rowsPerPage, (visiblePage + 1) * rowsPerPage)

  return (
    <div className="page-stack">
      <PageHeader title="Knowledge Base" description="Upload, organize, and inspect the documents your local engine searches." actions={
        <><button className="button button-secondary" onClick={() => void documents.refetch()} disabled={documents.isFetching}><RefreshCw size={16} />Refresh</button><button className="button button-primary" onClick={openUpload}><Upload size={17} />Upload documents</button></>
      } />
      <section className="panel knowledge-panel">
        <PanelHeader title="Document library" description={documents.data ? `${formatCount(documents.data.length)} managed ${documents.data.length === 1 ? 'document' : 'documents'}` : 'Manage indexed source material.'} />
        <div className="library-toolbar">
          <div className="input-with-icon"><Search size={17} /><input className="control" aria-label="Find documents" placeholder="Find documents…" value={filter} onChange={(event) => { setFilter(event.target.value); setPage(0) }} /></div>
          <div className="library-filters"><Filter size={16} aria-hidden="true" />
            <select className="control" aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(0) }}><option value="all">All statuses</option><option value="ready">Indexed</option><option value="processing">Processing</option><option value="failed">Failed</option></select>
            <select className="control" aria-label="Filter by type" value={type} onChange={(event) => { setType(event.target.value); setPage(0) }}><option value="all">All file types</option><option value=".pdf">PDF</option><option value=".docx">DOCX</option><option value=".txt">TXT</option></select>
            <select className="control" aria-label="Sort documents" value={sort} onChange={(event) => { setSort(event.target.value); setPage(0) }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option><option value="chunks">Most chunks</option></select>
          </div>
        </div>
        {documents.isPending ? <Skeleton lines={5} label="Loading document library" /> : documents.isError ? <ErrorNotice error={documents.error} retry={() => void documents.refetch()} /> : !match.length ? (
          documents.data.length ? <Empty icon={Search} title="No matching documents" description="Change the search text or filters." action={<button className="button button-secondary" onClick={() => { setFilter(''); setType('all'); setStatus('all'); setPage(0) }}>Clear filters</button>} /> :
            <Empty icon={BookOpen} title="Your knowledge base is empty" description="Add PDF, DOCX, or TXT files to make them searchable." action={<button className="button button-primary" onClick={openUpload}><Upload size={17} />Upload documents</button>} />
        ) : (
          <>
            <div className="table-scroll">
              <table className="doc-table">
                <thead><tr><th>Document</th><th>Status</th><th>Chunks</th><th>Added</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{visible.map((document) => (
                  <tr key={document.id}>
                    <td><button className="doc-title-button" onClick={() => openDocument(document.id)}><DocumentIcon type={document.file_type} /><span><strong>{document.filename}</strong><small>{document.file_type.slice(1).toUpperCase()} · {formatBytes(document.size_bytes)}</small></span></button></td>
                    <td><StatusBadge value={document.status} /></td><td>{formatCount(document.chunk_count)}</td><td>{dateLabel(document.created_at)}</td>
                    <td><div className="row-actions"><button className="icon-button" title="Delete document" aria-label={`Delete ${document.filename}`} onClick={() => { remove.reset(); setTarget(document) }}><Trash2 size={16} /></button><button className="icon-button" title="Open details" aria-label={`View details for ${document.filename}`} onClick={() => openDocument(document.id)}><ChevronRight size={18} /></button></div></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {match.length > rowsPerPage && <div className="preview-pagination"><button className="button button-secondary button-small" disabled={visiblePage === 0} onClick={() => setPage(visiblePage - 1)}>Previous</button><span className="muted">{visiblePage * rowsPerPage + 1}–{visiblePage * rowsPerPage + visible.length} of {match.length}</span><button className="button button-secondary button-small" disabled={(visiblePage + 1) * rowsPerPage >= match.length} onClick={() => setPage(visiblePage + 1)}>Next</button></div>}
          </>
        )}
      </section>
      <p className="field-note inline-status"><Download size={15} /> PDF, DOCX, and TXT files up to 10 MB. Scanned PDFs require OCR before upload.</p>
      {showUpload && <UploadDialog onClose={closeDialog} openDocument={openDocument} />}
      {selectedDocument && <DocumentDetails key={selectedDocument} id={selectedDocument} onClose={closeDialog} reindex={reindex.mutate} reindexing={reindex.isPending} remove={(document) => { remove.reset(); setTarget(document) }} />}
      {target && <Confirm title="Delete document?" description={`“${target.filename}” will be removed from the library and future searches. Existing conversation citation snapshots remain available.`} onClose={() => setTarget(null)} confirm={() => remove.mutate(target.id)} busy={remove.isPending} error={remove.error} />}
    </div>
  )
}
