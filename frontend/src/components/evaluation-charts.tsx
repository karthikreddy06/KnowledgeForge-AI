import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { configurationLabel, type EvaluationSummary } from '../api/evaluation'
import { PanelHeader } from './ui'

const axisLabels: Record<string, string> = {
  [configurationLabel.semantic]: 'Semantic',
  [configurationLabel.keyword]: 'BM25',
  [configurationLabel.hybrid]: 'Hybrid',
  [configurationLabel.hybrid_reranked]: 'Reranked',
}

function axisLabel(name: string) {
  return axisLabels[name] ?? name
}

export default function EvaluationCharts({ summary }: { summary: EvaluationSummary[] }) {
  const rows = summary.map((item) => ({ ...item, name: configurationLabel[item.configuration] }))
  const tick = { fill: 'var(--muted)', fontSize: 10 }
  const tooltip = { color: 'var(--text)', background: 'var(--surface)', border: '1px solid var(--line)' }
  return (
    <div className="equal-grid">
      <section className="panel">
        <PanelHeader title="Retrieval quality" description="Macro-averaged on answerable questions." />
        <div className="evaluation-chart" role="img" aria-label="Recall and nDCG comparison">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={rows}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="name" tick={tick} tickFormatter={axisLabel} interval={0} />
              <YAxis domain={[0, 1]} width={33} tick={tick} />
              <Tooltip contentStyle={tooltip} />
              <Legend />
              <Bar dataKey="recall_at_k" name="Recall" fill="var(--chart-blue)" isAnimationActive={false} />
              <Bar dataKey="ndcg_at_k" name="nDCG" fill="#8a70e7" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      <section className="panel">
        <PanelHeader title="Retrieval latency" description="Mean milliseconds. Total retrieval includes any reranking." />
        <div className="evaluation-chart" role="img" aria-label="Retrieval and reranking latency comparison">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={rows}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="name" tick={tick} tickFormatter={axisLabel} interval={0} />
              <YAxis width={37} tick={tick} />
              <Tooltip contentStyle={tooltip} />
              <Legend />
              <Bar dataKey="retrieval_ms" name="Retrieval" fill="var(--chart-blue)" isAnimationActive={false} />
              <Bar dataKey="rerank_ms" name="Reranking" fill="#27a48d" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  )
}
