import { Activity, ChartNoAxesCombined } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { modes } from '../api/types'
import type { QueryActivity } from '../api/types'
import { formatCount, modeLabel, utcDateLabel } from '../utils/format'
import { Empty, ErrorNotice, PanelHeader, Skeleton } from './ui'

const QueryChart = lazy(() => import('./query-chart'))

export function ActivityChart({ data, pending, error, days, onDays, retry }: {
  data?: QueryActivity; pending: boolean; error: unknown; days: number; onDays?: (days: number) => void; retry: () => void
}) {
  const activity = data?.daily_queries ?? []
  const total = activity.reduce((sum, row) => sum + row.count, 0)
  return (
    <section className="panel chart-panel">
      <PanelHeader title="Query activity" description="Recorded searches and chat requests by day (UTC)." action={
        onDays ? (
          <select className="control control-small" aria-label="Activity period" value={days} onChange={(event) => onDays(Number(event.target.value))}>
            <option value={7}>Last 7 days</option><option value={14}>Last 14 days</option><option value={30}>Last 30 days</option>
          </select>
        ) : <span className="period-label">Last {days} days</span>
      } />
      {pending ? <Skeleton lines={5} label="Loading query activity" /> : error ? <ErrorNotice error={error} retry={retry} /> : !total ? (
        <Empty title="No queries in this period" description="Run a search or ask a question to see activity here." icon={Activity} />
      ) : (
        <>
          <div className="chart-summary"><strong>{formatCount(total)}</strong><span>queries in the last {days} days</span></div>
          <div className="activity-chart" role="img" aria-label={`Daily query activity, ${total} queries in the last ${days} days`}>
            <Suspense fallback={<Skeleton label="Loading activity chart" />}><QueryChart activity={activity} /></Suspense>
          </div>
          <details className="chart-data"><summary>View daily counts</summary>
            <table><thead><tr><th>Date (UTC)</th><th>Queries</th></tr></thead><tbody>{activity.map((row) => <tr key={row.date}><td>{utcDateLabel(row.date)}</td><td>{row.count}</td></tr>)}</tbody></table>
          </details>
        </>
      )}
    </section>
  )
}

export function ModeDistribution({ data, pending, error, retry, days }: {
  data?: QueryActivity; pending: boolean; error: unknown; retry: () => void; days: number
}) {
  const values = data?.retrieval_modes
  const total = modes.reduce((sum, mode) => sum + (values?.[mode] ?? 0), 0)
  return (
    <section className="panel modes-panel">
      <PanelHeader title="Retrieval modes" description={`Recorded queries in the last ${days} days.`} />
      {pending ? <Skeleton label="Loading retrieval modes" /> : error ? <ErrorNotice error={error} retry={retry} /> : !total ? (
        <Empty title="No retrieval activity" description="Mode usage appears after your first query." icon={ChartNoAxesCombined} />
      ) : (
        <>
          <div className="distribution-track" aria-hidden="true">
            {modes.map((mode) => <span className={`distribution-${mode}`} style={{ flexGrow: values?.[mode] ?? 0 }} key={mode} />)}
          </div>
          <ul className="distribution-list">
            {modes.map((mode) => (
              <li key={mode}><span className={`distribution-dot distribution-${mode}`} /><span>{modeLabel[mode]}</span><strong>{formatCount(values?.[mode])}</strong><small>{Math.round((values?.[mode] ?? 0) / total * 100)}%</small></li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
