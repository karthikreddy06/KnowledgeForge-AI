import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { AlertCircle, CircleHelp, FileText, LoaderCircle, X, type LucideIcon } from 'lucide-react'
import { errorText } from '../api/client'

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <header className="page-heading">
      <div><h1>{title}</h1><p>{description}</p></div>
      {actions && <div className="heading-actions">{actions}</div>}
    </header>
  )
}

export function PanelHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <header className="panel-header">
      <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
      {action}
    </header>
  )
}

export function Metric({ icon: Icon, accent = 'blue', label, value, detail, loading }: {
  icon: LucideIcon; accent?: string; label: string; value: string; detail?: string; loading?: boolean
}) {
  return (
    <div className="metric panel">
      <div className={`metric-icon accent-${accent}`}><Icon size={19} strokeWidth={1.9} aria-hidden="true" /></div>
      <div className="metric-label">{label}</div>
      {loading ? <div className="skeleton metric-skeleton" aria-label="Loading metric" /> : <div className="metric-value">{value}</div>}
      {detail && <div className="metric-detail">{detail}</div>}
    </div>
  )
}

export function Empty({ title, description, icon: Icon = FileText, action }: {
  title: string; description?: string; icon?: LucideIcon; action?: ReactNode
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon size={23} aria-hidden="true" /></div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  )
}

export function ErrorNotice({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="error-notice" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div><strong>Request unsuccessful</strong><p>{errorText(error)}</p></div>
      {retry && <button className="button button-secondary button-small" onClick={retry}>Retry</button>}
    </div>
  )
}

export function Skeleton({ lines = 3, label = 'Loading' }: { lines?: number; label?: string }) {
  return (
    <div className="skeleton-stack" role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, index) => <div className="skeleton" key={index} />)}
    </div>
  )
}

const statusLabels: Record<string, string> = {
  ready: 'Indexed', processing: 'Processing', failed: 'Failed', up: 'Operational', down: 'Unavailable',
  healthy: 'Operational', degraded: 'Degraded', unknown: 'Unconfirmed',
  verified: 'Verified', partial: 'Partial', insufficient: 'Insufficient evidence',
  completed: 'Completed', queued: 'Queued', preparing: 'Preparing', running: 'Running',
  cancelling: 'Cancelling', cancelled: 'Cancelled',
}

export function StatusBadge({ value, label }: { value: string; label?: string }) {
  const tone = ['ready', 'up', 'healthy', 'verified', 'completed'].includes(value) ? 'success'
    : ['processing', 'partial', 'degraded', 'preparing', 'running', 'cancelling'].includes(value) ? 'warning'
    : ['failed', 'down'].includes(value) ? 'error' : 'neutral'
  return <span className={`status-badge tone-${tone}`}><span className="status-dot" />{label || statusLabels[value] || value}</span>
}

export function Spinner({ size = 17 }: { size?: number }) {
  return <LoaderCircle className="spinner" size={size} aria-hidden="true" />
}

export function HelpTip({ text, label }: { text: string; label: string }) {
  const id = useId()
  return (
    <span className="help-tip">
      <button type="button" className="help-trigger" aria-label={label} aria-describedby={id}><CircleHelp size={15} /></button>
      <span role="tooltip" id={id}>{text}</span>
    </span>
  )
}

export function Modal({ title, children, onClose, className = '', busy = false, initialFocus }: {
  title: string; children: ReactNode; onClose: () => void; className?: string; busy?: boolean
  initialFocus?: RefObject<HTMLElement | null>
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    initialFocus?.current?.focus()
    return () => dialog?.close()
  }, [initialFocus])

  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-labelledby={id}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}
      onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}
    >
      <div className="modal-inner">
        <header><h2 id={id}>{title}</h2><button className="icon-button" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={20} /></button></header>
        {children}
      </div>
    </dialog>
  )
}

export function Confirm({ title, description, onClose, confirm, busy, error }: {
  title: string; description: string; onClose: () => void; confirm: () => void; busy: boolean; error?: unknown
}) {
  const cancelButton = useRef<HTMLButtonElement>(null)
  return (
    <Modal title={title} onClose={onClose} busy={busy} initialFocus={cancelButton}>
      <p className="modal-copy">{description}</p>
      {error != null && <ErrorNotice error={error} />}
      <div className="modal-actions">
        <button ref={cancelButton} className="button button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button button-danger" disabled={busy} onClick={confirm}>{busy && <Spinner />}Delete</button>
      </div>
    </Modal>
  )
}
