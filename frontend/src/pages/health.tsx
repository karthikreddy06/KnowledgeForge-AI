import { useQuery } from '@tanstack/react-query'
import { Activity, Cpu, RefreshCw, Terminal, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ServiceList } from '../components/service-list'
import { ErrorNotice, PageHeader, PanelHeader, Skeleton, StatusBadge } from '../components/ui'
import { queries } from '../hooks/queries'
import { dateTimeLabel } from '../utils/format'

export default function Health() {
  const health = useQuery(queries.health)
  const settings = useQuery(queries.settings)
  const lastCheck = Math.max(health.dataUpdatedAt, health.errorUpdatedAt)
  const status = health.isError ? 'down' : health.data?.status ?? 'unknown'

  return (
    <div className="page-stack">
      <PageHeader title="System Health" description="Check the API and the local services that support retrieval and generation." actions={
        <button className="button button-secondary" onClick={() => { void health.refetch(); void settings.refetch() }} disabled={health.isFetching}><RefreshCw size={16} />Refresh checks</button>
      } />
      <section className="panel health-summary">
        <span className="metric-icon accent-blue"><Activity size={24} /></span>
        <div><h2>{status === 'healthy' ? 'All reported services operational' : status === 'degraded' ? 'Some services need attention' : status === 'down' ? 'API connection unavailable' : 'Checking service readiness'}</h2>
          <p>{lastCheck ? `Last checked ${dateTimeLabel(lastCheck)}` : 'Waiting for the first health check.'}</p></div>
        <StatusBadge value={status} />
      </section>
      {health.isError && <ErrorNotice error={health.error} retry={() => void health.refetch()} />}
      {health.data?.status === 'degraded' && !health.isError && <div className="info-banner tone-warning" role="status"><TriangleAlert size={18} /> Features that depend on an unavailable service may return errors.</div>}
      <div className="equal-grid">
        <section className="panel">
          <PanelHeader title="Services" description="Status from the latest FastAPI health check." />
          {health.isPending ? <Skeleton lines={4} /> : <ServiceList data={health.data} unreachable={health.isError} expanded />}
        </section>
        <section className="panel">
          <PanelHeader title="Local models" description="Effective generation model and available readiness checks." />
          {settings.isPending ? <Skeleton lines={2} /> : settings.isError ? <ErrorNotice error={settings.error} retry={() => void settings.refetch()} /> : (
            <div className="model-row"><span className="service-icon"><Cpu size={18} /></span><div><strong>{settings.data.ollama_model}</strong><small>Configured Ollama model</small></div>
              <StatusBadge value={health.isError ? 'unknown' : health.data?.services.ollama ?? 'unknown'} />
            </div>
          )}
          <p className="panel-note">Embedding and reranking models load on demand. The API does not report their individual health.</p>
          <Link className="text-link" to="/settings">Open model settings</Link>
        </section>
      </div>
      <section className="panel">
        <PanelHeader title="Troubleshooting" description="Checks for common local connection and model failures." />
        <div className="troubleshooting">
          <details open><summary><Terminal size={16} />API connectivity</summary><p>Confirm the FastAPI process is listening and the frontend proxy points to it. Retry the health check after starting the backend.</p></details>
          <details><summary><Terminal size={16} />PostgreSQL or Qdrant unavailable</summary><p>Check the Compose service state from the repository root with <code>docker compose ps</code>.</p></details>
          <details><summary><Terminal size={16} />Ollama model unavailable</summary><p>Check that Ollama is running and that <code>ollama list</code> includes the model selected in Settings.</p></details>
        </div>
      </section>
    </div>
  )
}
