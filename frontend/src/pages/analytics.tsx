import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Activity, Clock3, Database, Layers3, RefreshCw, ShieldCheck, Sparkles, Timer } from 'lucide-react'
import { ActivityChart, ModeDistribution } from '../components/activity-views'
import { Empty, ErrorNotice, Metric, PageHeader, PanelHeader, Skeleton, StatusBadge } from '../components/ui'
import { queries } from '../hooks/queries'
import { formatCount, formatLatency } from '../utils/format'
import type { CoverageStatus } from '../api/types'

const coverageStates: CoverageStatus[] = ['verified', 'partial', 'insufficient']

export default function Analytics() {
  const [days, setDays] = useState(14)
  const stats = useQuery(queries.stats)
  const activity = useQuery(queries.activity(days))
  const timing = stats.data?.average_timings_ms
  const documents = stats.data?.documents
  const coverage = activity.data?.citation_coverage
  const coverageTotal = coverageStates.reduce((sum, state) => sum + (coverage?.[state] ?? 0), 0)

  return (
    <div className="page-stack">
      <PageHeader title="Analytics" description="Inspect recorded activity, ingestion totals, and latency across your workspace." actions={
        <button className="button button-secondary" disabled={stats.isFetching || activity.isFetching} onClick={() => { void stats.refetch(); void activity.refetch() }}><RefreshCw size={16} />Refresh</button>
      } />
      {stats.isError && <ErrorNotice error={stats.error} retry={() => void stats.refetch()} />}
      <section className="metrics-grid" aria-label="Average latencies">
        <Metric icon={Timer} label="Chat response" detail={activity.data?.response_count ? `${activity.data.response_count} measured chat requests · ${days} days` : `Chat retrieval + generation · ${days} days`} value={formatLatency(activity.data?.average_response_ms)} loading={activity.isPending} />
        <Metric icon={Activity} accent="violet" label="Retrieval latency" detail="Recorded retrieval phases · all time" value={formatLatency(timing?.retrieval_ms)} loading={stats.isPending} />
        <Metric icon={Layers3} accent="teal" label="Reranking latency" detail="When reranking ran · all time" value={formatLatency(timing?.rerank_ms)} loading={stats.isPending} />
        <Metric icon={Sparkles} accent="amber" label="Ollama generation" detail="When generation ran · all time" value={formatLatency(timing?.generation_ms)} loading={stats.isPending} />
      </section>
      <div className="dashboard-grid">
        <ActivityChart data={activity.data} pending={activity.isPending} error={activity.error} days={days} onDays={setDays} retry={() => void activity.refetch()} />
        <ModeDistribution data={activity.data} pending={activity.isPending} error={activity.error} days={days} retry={() => void activity.refetch()} />
      </div>
      <div className="equal-grid">
        <section className="panel">
          <PanelHeader title="Document ingestion" description="Current state of the managed knowledge base." />
          {stats.isPending ? <Skeleton /> : !documents ? <p className="muted">Document totals unavailable.</p> : (
            <ul className="measure-list">
              <li><StatusBadge value="ready" /><strong>{formatCount(documents.ready)}</strong></li>
              <li><StatusBadge value="processing" /><strong>{formatCount(documents.processing)}</strong></li>
              <li><StatusBadge value="failed" /><strong>{formatCount(documents.failed)}</strong></li>
              <li><span><Database size={16} /> Indexed chunks</span><strong>{formatCount(stats.data?.chunks)}</strong></li>
            </ul>
          )}
        </section>
        <section className="panel">
          <PanelHeader title="Citation coverage" description={`Validation outcomes for chat responses in the last ${days} days.`} />
          {activity.isPending ? <Skeleton /> : activity.isError ? <ErrorNotice error={activity.error} retry={() => void activity.refetch()} /> : !coverageTotal ? (
            <Empty title="No chat responses yet" description="Citation coverage appears after a chat response is saved." icon={ShieldCheck} />
          ) : (
            <ul className="measure-list">{coverageStates.map((state) => <li key={state}><StatusBadge value={state} /><strong>{formatCount(coverage?.[state])}</strong></li>)}</ul>
          )}
        </section>
      </div>
      <section className="panel">
        <PanelHeader title="Retrieval phase breakdown" description="Average time in each measured phase across recorded queries." />
        {stats.isPending ? <Skeleton /> : (
          <ul className="measure-list">
            <li><span><Clock3 size={16} />Semantic lookup</span><strong>{formatLatency(timing?.semantic_ms)}</strong></li>
            <li><span><Clock3 size={16} />BM25 lookup</span><strong>{formatLatency(timing?.keyword_ms)}</strong></li>
            <li><span><Clock3 size={16} />Reciprocal rank fusion</span><strong>{formatLatency(timing?.fusion_ms)}</strong></li>
          </ul>
        )}
      </section>
    </div>
  )
}
