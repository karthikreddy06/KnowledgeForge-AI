import { FileText } from 'lucide-react'

export function DocumentIcon({ type }: { type: string }) {
  const extension = type.replace('.', '').toLowerCase()
  return <span className={`document-icon file-${extension}`}><FileText size={18} strokeWidth={1.8} aria-hidden="true" /></span>
}
