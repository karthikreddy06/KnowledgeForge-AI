import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpToLine, CircleAlert, FilePlus2, Square, X } from 'lucide-react'
import { api, ApiError, errorText, isAbort } from '../api/client'
import { refreshStats } from '../hooks/queries'
import { useToast } from '../state/toasts'
import { formatBytes } from '../utils/format'
import { UPLOAD_ACCEPT, validateUpload } from '../utils/upload'
import { DocumentIcon } from './document-icon'
import { Modal, Spinner, StatusBadge } from './ui'

type UploadEntry = {
  id: number; file: File; state: 'queued' | 'uploading' | 'ready' | 'failed' | 'duplicate' | 'canceled';
  progress?: number; issue?: string; documentId?: string
}

export function UploadDialog({ onClose, openDocument }: { onClose: () => void; openDocument: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const counter = useRef(0)
  const request = useRef<AbortController | null>(null)
  const client = useQueryClient()
  const toast = useToast()
  const [entries, setEntries] = useState<UploadEntry[]>([])
  const [dragging, setDragging] = useState(false)
  const [running, setRunning] = useState(false)
  const queued = entries.filter((entry) => entry.state === 'queued').length

  useEffect(() => () => request.current?.abort(), [])

  function addFiles(files: File[]) {
    if (running) return
    const added = files.map((file): UploadEntry => {
      const problem = validateUpload(file)
      return { id: ++counter.current, file, state: problem ? 'failed' : 'queued', issue: problem || undefined }
    })
    setEntries((previous) => [...previous, ...added])
  }

  function update(id: number, changes: Partial<UploadEntry>) {
    setEntries((previous) => previous.map((entry) => entry.id === id ? { ...entry, ...changes } : entry))
  }

  async function uploadFiles() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setRunning(true)
    let succeeded = 0
    try {
      for (const entry of entries.filter((item) => item.state === 'queued')) {
        if (controller.signal.aborted) break
        update(entry.id, { state: 'uploading', progress: undefined })
        try {
          const result = await api.upload(entry.file, (progress) => update(entry.id, { progress }), controller.signal)
          update(entry.id, { state: 'ready', documentId: result.document_id })
          succeeded += 1
        } catch (error) {
          if (isAbort(error)) update(entry.id, { state: 'canceled', issue: 'Transfer canceled. Refresh the library to check for any completed indexing.' })
          else update(entry.id, {
            state: error instanceof ApiError && error.status === 409 ? 'duplicate' : 'failed',
            documentId: error instanceof ApiError ? error.documentId : undefined,
            issue: errorText(error),
          })
        }
        void client.invalidateQueries({ queryKey: ['documents'] })
      }
    } finally {
      request.current = null
      setRunning(false)
      void refreshStats(client)
      if (succeeded) toast(`${succeeded} ${succeeded === 1 ? 'document' : 'documents'} indexed.`)
    }
  }

  return (
    <Modal title="Upload documents" onClose={onClose} className="upload-modal" busy={running}>
      <div className={`drop-zone ${dragging ? 'dragging' : ''}`}
        onDragOver={(event) => { event.preventDefault(); if (!running) setDragging(true) }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
        onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(Array.from(event.dataTransfer.files)) }}>
        <span className="empty-icon"><ArrowUpToLine size={23} /></span>
        <strong>Drop files here</strong>
        <p>PDF, DOCX, or TXT · 10 MB maximum per file</p>
        <button disabled={running} className="button button-secondary" onClick={() => input.current?.click()}><FilePlus2 size={16} />Browse files</button>
        <input ref={input} type="file" aria-label="Choose documents" multiple accept={UPLOAD_ACCEPT} className="sr-only" tabIndex={-1}
          onChange={(event) => { addFiles(Array.from(event.target.files ?? [])); event.target.value = '' }} />
      </div>
      <div className="upload-note"><CircleAlert size={16} />Scanned PDFs require OCR before upload.</div>
      {entries.length > 0 && <ul className="upload-list" aria-label="Upload queue">
        {entries.map((entry) => (
          <li key={entry.id}>
            <DocumentIcon type={entry.file.name.split('.').at(-1) ?? ''} />
            <div className="upload-entry">
              <strong>{entry.file.name}</strong>
              <small>{formatBytes(entry.file.size)}{entry.issue ? ` · ${entry.issue}` : ''}</small>
              {entry.state === 'uploading' && entry.progress !== undefined && entry.progress < 1 && <progress aria-label={`Transfer progress for ${entry.file.name}`} max={1} value={entry.progress} />}
            </div>
            <div className="upload-entry-status">
              {entry.state === 'queued' && <button className="icon-button" disabled={running} aria-label={`Remove ${entry.file.name} from queue`} onClick={() => setEntries((values) => values.filter((item) => item.id !== entry.id))}><X size={16} /></button>}
              {entry.state === 'uploading' && <span className="inline-status" role="status"><Spinner size={15} />{entry.progress === 1 ? 'Waiting for index' : 'Sending file'}</span>}
              {entry.state === 'ready' && <StatusBadge value="ready" />}
              {entry.state === 'failed' && <StatusBadge value="failed" />}
              {entry.state === 'duplicate' && <StatusBadge value="neutral" label="Duplicate" />}
              {entry.state === 'canceled' && <StatusBadge value="neutral" label="Canceled" />}
              {entry.documentId && !running && <button className="text-link" onClick={() => openDocument(entry.documentId!)}>Open document</button>}
            </div>
          </li>
        ))}
      </ul>}
      <div className="modal-actions">
        {running ? <button className="button button-secondary" onClick={() => request.current?.abort()}><Square size={15} />Cancel transfer</button> : <button className="button button-secondary" onClick={onClose}>Done</button>}
        <button className="button button-primary" disabled={running || queued === 0} onClick={() => void uploadFiles()}>
          {running ? <Spinner /> : <ArrowUpToLine size={17} />}{queued ? `Upload ${queued} ${queued === 1 ? 'file' : 'files'}` : 'Upload files'}
        </button>
      </div>
    </Modal>
  )
}
