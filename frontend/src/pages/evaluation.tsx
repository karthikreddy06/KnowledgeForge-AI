import { lazy, Suspense, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Binary, CircuitBoard, Download, FlaskConical, ListChecks, Play, Square, Timer } from 'lucide-react'
import {
  activeStatuses, configurationLabel, configurations, evaluationApi,
  type Configuration, type EvaluationCase, type EvaluationOptions, type EvaluationReport, type EvaluationRun,
} from '../api/evaluation'
import { Empty, ErrorNotice, Metric, PageHeader, PanelHeader, Skeleton, Spinner, StatusBadge } from '../components/ui'
import { dateTimeLabel, formatLatency } from '../utils/format'

const Charts = lazy(() => import('../components/evaluation-charts'))
const historyKey = ['evaluation', 'runs']
const statusKey = (id: string) => ['evaluation', 'status', id]
const score = (value: number | null | undefined) => value == null ? '—' : value.toFixed(3)
const active = (run?: EvaluationRun) => run != null && activeStatuses.includes(run.status)
const category = (value: string) => value.replaceAll('_', ' ')

function Findings({ report }: { report: EvaluationReport }) {
  const [variant, setVariant] = useState<Configuration>(report.options.configurations[0])
  const [focus, setFocus] = useState('all')
  const [page, setPage] = useState(0)
  const rows = report.rows.filter((row) => row.configuration === variant).filter((row) => {
    if (focus === 'unanswerable') return row.expected.length === 0
    if (focus === 'miss') return row.metrics !== null && row.metrics.recall < 1
    if (focus === 'answer') return row.answer !== null && (row.answer.error || (
      row.expected.length ? (row.answer.evidence_coverage ?? 0) < 1 : !row.answer.abstained
    ))
    return true
  })
  return (
    <section className="panel">
      <PanelHeader title="Per-question analysis" description="Compare labeled evidence with the actual ranked passages. Expand a question to inspect its excerpts." />
      <div className="evaluation-filters">
        <label className="field"><span>Configuration</span><select className="control" value={variant} onChange={(event) => { setVariant(event.target.value as Configuration); setPage(0) }}>
          {report.summary.map((item) => <option key={item.configuration} value={item.configuration}>{configurationLabel[item.configuration]}</option>)}
        </select></label>
        <label className="field"><span>Cases</span><select className="control" value={focus} onChange={(event) => { setFocus(event.target.value); setPage(0) }}>
          <option value="all">All questions</option><option value="miss">Missing expected evidence</option><option value="answer">Answer evidence gaps</option><option value="unanswerable">Unanswerable questions</option>
        </select></label>
      </div>
      {rows.length ? <div className="evaluation-cases">{rows.slice(page * 8, (page + 1) * 8).map((row) => <Case key={row.question_id} row={row} />)}</div>
        : <Empty title="No questions match" description="Try another configuration or case filter." />}
      {rows.length > 8 && <div className="preview-pagination">
        <button className="button button-secondary button-small" onClick={() => setPage(page - 1)} disabled={page === 0}>Previous</button>
        <span className="muted">{page * 8 + 1}–{Math.min(rows.length, (page + 1) * 8)} of {rows.length} questions</span>
        <button className="button button-secondary button-small" onClick={() => setPage(page + 1)} disabled={(page + 1) * 8 >= rows.length}>Next</button>
      </div>}
    </section>
  )
}

function Case({ row }: { row: EvaluationCase }) {
  const expectedIds = new Set(row.expected.map((item) => item.passage_id))
  return (
    <details className="evaluation-case">
      <summary><div><small>{row.question_id} · {category(row.category)}</small><strong>{row.question}</strong></div>
        <span className="neutral-tag">{row.metrics ? `${row.retrieved.filter((item) => expectedIds.has(item.passage_id)).length}/${expectedIds.size} evidence` : 'Unanswerable'}</span>
      </summary>
      <div className="evaluation-case-body">
        <p className="field-note">
          {row.metrics && `Precision ${score(row.metrics.precision)} · Recall ${score(row.metrics.recall)} · nDCG ${score(row.metrics.ndcg)} · `}
          Retrieval {formatLatency(row.timings.retrieval_ms)}
        </p>
        <div className="equal-grid">
          <div><h3>Expected evidence</h3>{row.expected.length ? row.expected.map((item) => <article key={item.passage_id}><strong>{item.document} · grade {item.grade}</strong><p>{item.text}</p></article>) : <p className="muted">No corpus passage answers this question.</p>}</div>
          <div><h3>Retrieved evidence</h3>{row.retrieved.length ? row.retrieved.map((item) => <article key={item.passage_id}><strong>{item.rank}. {item.document}</strong>{expectedIds.has(item.passage_id) && <span className="neutral-tag">Relevant</span>}<p>{item.text}</p></article>) : <p className="muted">No passages met the retrieval criteria.</p>}</div>
        </div>
        <div className="evaluation-answer">
          {row.expected_answer && <p><strong>Expected answer</strong> {row.expected_answer}</p>}
          {row.answer && <p><strong>Observed answer</strong> {row.answer.error || row.answer.text}</p>}
          {row.answer?.invalid_reference_details?.length ? <p><strong>Invalid references</strong> {row.answer.invalid_reference_details.join(', ')}</p> : null}
        </div>
      </div>
    </details>
  )
}

function EvaluationResults({ report }: { report: EvaluationReport }) {
  const k = report.options.top_k
  return (
    <>
      <section className="metrics-grid" aria-label="Run summary">
        <Metric icon={ListChecks} label="Evaluated cases" value={`${report.completed}/${report.total}`} detail={`${report.dataset.questions} labeled questions`} />
        <Metric icon={Binary} accent="violet" label="Generation cases" value={String(report.summary.reduce((sum, row) => sum + row.generation_attempts, 0))} detail="Selected by category before execution" />
        <Metric icon={Timer} accent="teal" label="Run duration" value={formatLatency(report.elapsed_ms)} detail={`Preparation and warm-up: ${formatLatency(report.setup_ms)}`} />
        <Metric icon={CircuitBoard} accent="amber" label="Top-K" value={String(k)} detail={`Dataset v${report.dataset.version}`} />
      </section>
      <Suspense fallback={<Skeleton lines={3} label="Loading benchmark charts" />}><Charts summary={report.summary} /></Suspense>
      <section className="panel">
        <PanelHeader title="Configuration comparison" description="Citation validity measures checked references. Evidence coverage measures independently labeled passages cited on answerable cases." action={
          <div className="heading-actions">
            <a className="button button-secondary button-small" href={evaluationApi.exportUrl(report.id, 'json')} download><Download size={14} />JSON</a>
            <a className="button button-secondary button-small" href={evaluationApi.exportUrl(report.id, 'csv')} download><Download size={14} />CSV</a>
          </div>
        } />
        <div className="table-scroll"><table className="evaluation-table">
          <thead><tr><th>Configuration</th><th>P@{k}</th><th>R@{k}</th><th>Hit@{k}</th><th>MRR@{k}</th><th>nDCG@{k}</th><th>Response</th><th>Citation validity</th><th>Evidence coverage</th><th>Unknown abstention</th></tr></thead>
          <tbody>{report.summary.map((row) => <tr key={row.configuration}>
            <th scope="row">{configurationLabel[row.configuration]}</th><td>{score(row.precision_at_k)}</td><td>{score(row.recall_at_k)}</td><td>{score(row.hit_rate_at_k)}</td><td>{score(row.mrr_at_k)}</td><td>{score(row.ndcg_at_k)}</td><td>{formatLatency(row.response_ms)}</td><td>{score(row.citation_reference_validity)}</td><td>{score(row.evidence_coverage)}</td><td>{score(row.unanswerable_abstention)}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="field-note">Response latency covers retrieval, generation, and validation for sampled questions. A dash indicates no eligible observations.</p>
      </section>
      <Findings key={report.id} report={report} />
    </>
  )
}

export default function Evaluation() {
  const client = useQueryClient()
  const [selection, setSelection] = useState('')
  const [topK, setTopK] = useState('5')
  const [sample, setSample] = useState('8')
  const [chosen, setChosen] = useState<Configuration[]>([...configurations])
  const dataset = useQuery({ queryKey: ['evaluation', 'dataset'], queryFn: ({ signal }) => evaluationApi.dataset(signal) })
  const history = useQuery({
    queryKey: historyKey, queryFn: ({ signal }) => evaluationApi.runs(signal),
    refetchInterval: (query) => query.state.data?.some(active) ? 4000 : false,
  })
  const listedRun = history.data?.find((run) => active(run))
  const latest = selection || listedRun?.id || history.data?.[0]?.id || ''
  const status = useQuery({
    queryKey: statusKey(latest), queryFn: ({ signal }) => evaluationApi.status(latest, signal), enabled: Boolean(latest),
    staleTime: 0, refetchInterval: (query) => active(query.state.data) ? 1500 : false,
  })
  const current = status.data
  const busy = active(current) || active(listedRun) && listedRun?.id !== current?.id
  const report = useQuery({
    queryKey: ['evaluation', 'report', latest], queryFn: ({ signal }) => evaluationApi.report(latest, signal),
    enabled: Boolean(current && !active(current) && current.completed > 0),
  })
  const launch = useMutation({
    mutationFn: (options: EvaluationOptions) => evaluationApi.start(options),
    onSuccess: (job) => {
      client.setQueryData(statusKey(job.id), job)
      setSelection(job.id)
      void client.invalidateQueries({ queryKey: historyKey })
    },
  })
  const cancel = useMutation({ mutationFn: evaluationApi.cancel, onSuccess: (job) => client.setQueryData(statusKey(job.id), job) })

  return (
    <div className="page-stack">
      <PageHeader title="Evaluation Lab" description="Measure retrieval quality and evidence coverage against an independently labeled fictional corpus." />
      <div className="dashboard-grid">
        <section className="panel">
          <PanelHeader title="Benchmark configuration" description="Run selected methods over the same frozen questions and evidence labels." />
          <form className="evaluation-form" onSubmit={(event) => {
            event.preventDefault()
            launch.mutate({ configurations: chosen, top_k: Number(topK), generation_sample: Number(sample) })
          }}>
            <fieldset><legend>Retrieval configurations</legend>
              <div className="evaluation-modes">{configurations.map((mode) => <label key={mode}><input type="checkbox" checked={chosen.includes(mode)} onChange={(event) => setChosen((options) => event.target.checked ? [...options, mode] : options.filter((value) => value !== mode))} />{configurationLabel[mode]}</label>)}</div>
            </fieldset>
            <div className="evaluation-filters">
              <label className="field"><span>Top-K</span><input className="control" type="number" min={1} max={30} required value={topK} onChange={(event) => setTopK(event.target.value)} /></label>
              <label className="field"><span>Generation questions per method</span><input className="control" type="number" min={0} max={dataset.data?.questions ?? 48} required value={sample} onChange={(event) => setSample(event.target.value)} /></label>
            </div>
            <p className="field-note">Use zero for retrieval-only runs. The same deterministic sample is used for each method.</p>
            <button className="button button-primary" disabled={Boolean(busy) || launch.isPending || !chosen.length || !dataset.data}><Play size={16} />Run benchmark</button>
            {launch.isError && <ErrorNotice error={launch.error} />}
          </form>
        </section>
        <section className="panel">
          <PanelHeader title="Evaluation dataset" description="Benchmark data is isolated from workspace documents and user analytics." />
          {dataset.isPending ? <Skeleton label="Loading benchmark dataset" /> : dataset.isError ? <ErrorNotice error={dataset.error} retry={() => void dataset.refetch()} /> : (
            <>
              <div className="evaluation-dataset"><span className="metric-icon accent-blue"><FlaskConical size={20} /></span><div><h3>{dataset.data.title}</h3><p className="muted">Version {dataset.data.version} · {dataset.data.digest.slice(0, 12)}</p></div></div>
              <ul className="measure-list">
                <li><span>Fictional source documents</span><strong>{dataset.data.documents}</strong></li>
                <li><span>Labeled questions</span><strong>{dataset.data.questions}</strong></li>
                <li><span>Unanswerable questions</span><strong>{dataset.data.questions - dataset.data.answerable}</strong></li>
                <li><span>Evidence passages</span><strong>{dataset.data.passages}</strong></li>
              </ul>
            </>
          )}
        </section>
      </div>
      <section className="panel">
        <PanelHeader title="Evaluation history" action={<button className="button button-secondary button-small" onClick={() => { void history.refetch(); if (latest) void status.refetch() }}>Refresh</button>} />
        {history.isPending ? <Skeleton lines={2} /> : history.isError ? <ErrorNotice error={history.error} retry={() => void history.refetch()} /> : history.data.length ? (
          <label className="field evaluation-history"><span>Saved run</span><select className="control" value={latest} onChange={(event) => setSelection(event.target.value)}>
            {history.data.map((item) => <option key={item.id} value={item.id}>{dateTimeLabel(item.created_at)} · K={item.options.top_k} · {item.options.configurations.length} methods</option>)}
          </select></label>
        ) : <Empty icon={FlaskConical} title="No saved benchmark runs" description="Run the benchmark to populate this history with measured results." />}
        {status.isError && <ErrorNotice error={status.error} retry={() => void status.refetch()} />}
        {current && <div className="evaluation-progress">
          <StatusBadge value={current.status} />
          <span>{current.completed} of {current.total} cases{current.current && ` · ${configurationLabel[current.current.configuration]} · ${current.current.question_id}`}</span>
          <progress max={current.total} value={current.completed} aria-label="Benchmark completion" />
          {active(current) && <button className="button button-secondary button-small" disabled={cancel.isPending || current.status === 'cancelling' || cancel.data?.id === current.id} onClick={() => cancel.mutate(current.id)}><Square size={14} />Cancel run</button>}
          {active(current) && <Spinner size={15} />}
          {current.error && <ErrorNotice error={new Error(current.error)} />}
          {cancel.isError && <ErrorNotice error={cancel.error} />}
        </div>}
      </section>
      {report.isFetching && !report.data && current?.completed !== 0 && <Skeleton label="Loading benchmark report" />}
      {report.isError && <ErrorNotice error={report.error} retry={() => void report.refetch()} />}
      {report.data && <EvaluationResults report={report.data} />}
    </div>
  )
}
