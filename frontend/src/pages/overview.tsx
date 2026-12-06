import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  Activity, ArrowRight, ChevronRight, Database, FileStack, Files, Layers3,
  MessageSquareText, ScanSearch, ShieldCheck, Timer, Upload,
} from 'lucide-react'
import { ActivityChart, ModeDistribution } from '../components/activity-views'
import { DocumentIcon } from '../components/document-icon'
import { ServiceList } from '../components/service-list'
import { Empty, ErrorNotice, Metric, PageHeader, PanelHeader, Skeleton, StatusBadge } from '../components/ui'
import { queries } from '../hooks/queries'
import { dateLabel, formatCount, formatLatency } from '../utils/format'

const period = 14

export default function Overview() {
  const stats = useQuery(queries.stats)
  const activity = useQuery(queries.activity(period))
  const documents = useQuery(queries.recentDocuments)
  const conversations = useQuery(queries.recentConversations)
  const health = useQuery(queries.health)
  const counts = stats.data?.documents
  const totalDocuments = counts ? counts.ready + counts.processing + counts.failed : undefined

  return (
    <div className="page-stack">
      <PageHeader title="Overview" description="Monitor your knowledge base, query activity, and local services." />
      <section className="overview-hero" aria-labelledby="overview-hero-title">
        <div className="hero-copy">
          <h2 id="overview-hero-title">Ask your knowledge base</h2>
          <p>Search your document collection and trace answers back to verified evidence.</p>
          <div className="hero-actions">
            <Link className="button hero-primary" to="/chat"><MessageSquareText size={17} />Start a conversation<ArrowRight size={16} /></Link>
            <Link className="button hero-secondary" to="/knowledge?upload=1"><Upload size={17} />Upload documents</Link>
            <Link className="button hero-tertiary" to="/search"><ScanSearch size={17} />Open Search Playground</Link>
          </div>
        </div>
        <div className="hero-flow" aria-label="Document to evidence workflow">
          <div className="flow-item"><span><FileStack size={25} strokeWidth={1.65} /></span><small>Documents</small></div>
          <i aria-hidden="true" />
          <div className="flow-item flow-center"><span><ScanSearch size={27} strokeWidth={1.65} /></span><small>Retrieval</small></div>
          <i aria-hidden="true" />
          <div className="flow-item"><span><ShieldCheck size={25} strokeWidth={1.65} /></span><small>Evidence</small></div>
        </div>
      </section>

      {stats.isError && <ErrorNotice error={stats.error} retry={() => void stats.refetch()} />}
      <section className="metrics-grid" aria-label="Workspace totals">
        <Metric icon={Files} label="Total documents" value={formatCount(totalDocuments)} loading={stats.isPending} detail={counts ? `${formatCount(counts.ready)} indexed` : undefined} />
        <Metric icon={Layers3} accent="violet" label="Indexed chunks" value={formatCount(stats.data?.chunks)} loading={stats.isPending} detail="Searchable source passages" />
        <Metric icon={Activity} accent="teal" label="Total queries" value={formatCount(stats.data?.queries)} loading={stats.isPending} detail="Recorded search and chat requests" />
        <Metric icon={Timer} accent="amber" label="Average response latency" value={formatLatency(activity.data?.average_response_ms)} loading={activity.isPending} detail="Chat retrieval + generation · 14 days" />
      </section>

      <div className="dashboard-grid">
        <ActivityChart data={activity.data} pending={activity.isPending} error={activity.error} days={period} retry={() => void activity.refetch()} />
        <section className="panel">
          <PanelHeader title="System status" description="Local services supporting this workspace." action={<Link className="text-link" to="/health">Details <ChevronRight size={15} /></Link>} />
          {health.isPending ? <Skeleton lines={4} label="Checking services" /> : <ServiceList data={health.data} unreachable={health.isError} />}
        </section>
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <PanelHeader title="Recent documents" description="Latest items added to the knowledge base." action={<Link className="text-link" to="/knowledge">Open library <ChevronRight size={15} /></Link>} />
          {counts && <div className="status-summary"><StatusBadge value="ready" label={`${counts.ready} indexed`} /><StatusBadge value="processing" label={`${counts.processing} processing`} /><StatusBadge value="failed" label={`${counts.failed} failed`} /></div>}
          {documents.isPending ? <Skeleton label="Loading documents" /> : documents.isError ? <ErrorNotice error={documents.error} retry={() => void documents.refetch()} /> : documents.data.length ? (
            <ul className="activity-list">{documents.data.map((doc) => (
              <li key={doc.id}><Link to={`/knowledge?document=${doc.id}`}><DocumentIcon type={doc.file_type} /><div><strong>{doc.filename}</strong><small>{dateLabel(doc.created_at)} · {formatCount(doc.chunk_count)} chunks</small></div><StatusBadge value={doc.status} /></Link></li>
            ))}</ul>
          ) : <Empty title="No documents yet" description="Upload a PDF, DOCX, or TXT file to get started." icon={Database} />}
        </section>
        <ModeDistribution data={activity.data} pending={activity.isPending} error={activity.error} days={period} retry={() => void activity.refetch()} />
      </div>
      <section className="panel">
        <PanelHeader title="Recent conversations" description="Pick up a previous question or open the search workspace." action={<Link to="/search" className="text-link">Search Playground <ChevronRight size={15} /></Link>} />
        {conversations.isPending ? <Skeleton label="Loading conversations" /> : conversations.isError ? <ErrorNotice error={conversations.error} retry={() => void conversations.refetch()} /> : conversations.data.length ? (
          <ul className="activity-list">{conversations.data.map((item) => (
            <li key={item.id}><Link to={`/chat?conversation=${item.id}`}><span className="service-icon"><MessageSquareText size={17} /></span><div><strong>{item.title}</strong><small>{dateLabel(item.updated_at)}</small></div><ChevronRight size={17} /></Link></li>
          ))}</ul>
        ) : <Empty title="No conversations yet" description="Start a conversation to build a history of cited answers." icon={MessageSquareText} />}
      </section>
    </div>
  )
}
