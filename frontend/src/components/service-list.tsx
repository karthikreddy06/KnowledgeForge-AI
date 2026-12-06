import { Box, Cpu, Database, Server } from 'lucide-react'
import type { Health, Service } from '../api/types'
import { StatusBadge } from './ui'

export const serviceInfo = {
  fastapi: { label: 'FastAPI', description: 'Application API', icon: Server },
  postgres: { label: 'PostgreSQL', description: 'Documents and conversation storage', icon: Database },
  qdrant: { label: 'Qdrant', description: 'Vector storage and semantic retrieval', icon: Box },
  ollama: { label: 'Ollama', description: 'Local model endpoint', icon: Cpu },
}
const serviceKeys = ['fastapi', 'postgres', 'qdrant', 'ollama'] as const

export function ServiceList({ data, unreachable = false, expanded = false }: {
  data?: Health; unreachable?: boolean; expanded?: boolean
}) {
  return (
    <ul className={`service-list ${expanded ? 'service-expanded' : ''}`}>
      {serviceKeys.map((key) => {
        const { icon: Icon, label, description } = serviceInfo[key]
        const status = key === 'fastapi' ? unreachable ? 'down' : data ? 'up' : 'unknown' : !unreachable ? data?.services[key as Service] ?? 'unknown' : 'unknown'
        return (
          <li key={key}><span className="service-icon"><Icon size={18} aria-hidden="true" /></span>
            <div><strong>{label}</strong>{expanded && <small>{description}</small>}</div><StatusBadge value={status} />
          </li>
        )
      })}
    </ul>
  )
}
