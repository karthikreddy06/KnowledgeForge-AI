import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Columns3, FileText, ScanSearch, Search as SearchIcon, Square } from 'lucide-react'
import { isAbort } from '../api/client'
import { api } from '../api/client'
import { modes, type Mode, type SearchHit, type SearchResult } from '../api/types'
import { defaultOptions, RetrievalControls, searchBody, validTopK, type RetrievalOptions } from '../components/retrieval-options'
import { Empty, ErrorNotice, HelpTip, PageHeader, PanelHeader, Skeleton, Spinner } from '../components/ui'
import { refreshStats } from '../hooks/queries'
import { formatLatency, modeDescription, modeLabel } from '../utils/format'

type Outcome = { result: SearchResult } | { error: unknown }
const scores: Array<{ key: 'semantic_score' | 'keyword_score' | 'rrf_score' | 'rerank_score'; label: string }> = [
  { key: 'semantic_score', label: 'Cosine' }, { key: 'keyword_score', label: 'BM25' },
  { key: 'rrf_score', label: 'RRF' }, { key: 'rerank_score', label: 'Reranker' },
]

function Hit({ hit, rank }: { hit: SearchHit; rank: number }) {
  return (
    <li className="hit-card">
      <div className="hit-title"><span className="rank-number">{rank}</span><FileText size={16} /><strong>{hit.filename}</strong>{hit.chunk.page !== null && <span className="neutral-tag">Page {hit.chunk.page}</span>}</div>
      <p className="hit-text">{hit.chunk.text}</p>
      <div className="hit-scores">{scores.map(({ key, label }) => hit[key] !== null && <span key={key}>{label}<strong>{hit[key].toFixed(key === 'rrf_score' ? 4 : 3)}</strong></span>)}</div>
      <div className="hit-id"><span>Chunk</span><code>{hit.chunk.id}</code></div>
    </li>
  )
}

export default function Search() {
  const client = useQueryClient()
  const abort = useRef<AbortController | null>(null)
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<RetrievalOptions>(defaultOptions)
  const [comparison, setComparison] = useState(false)
  const [running, setRunning] = useState<Mode | null>(null)
  const [run, setRun] = useState<{ query: string; modes: readonly Mode[] } | null>(null)
  const [outcomes, setOutcomes] = useState<Partial<Record<Mode, Outcome>>>({})
  const [canceled, setCanceled] = useState(false)

  useEffect(() => () => abort.current?.abort(), [])

  async function execute() {
    if (!query.trim() || !validTopK(options.topK) || abort.current) return
    const controller = new AbortController()
    const activeModes = comparison ? modes : [options.mode]
    abort.current = controller
    setRun({ query: query.trim(), modes: activeModes })
    setOutcomes({})
    setCanceled(false)
    try {
      for (const mode of activeModes) {
        if (controller.signal.aborted) break
        setRunning(mode)
        try {
          const result = await api.search(mode, searchBody(query, options), controller.signal)
          if (!controller.signal.aborted) setOutcomes((values) => ({ ...values, [mode]: { result } }))
        } catch (error) {
          if (!isAbort(error)) setOutcomes((values) => ({ ...values, [mode]: { error } }))
        }
      }
    } finally {
      abort.current = null
      setRunning(null)
      void refreshStats(client)
    }
  }

  return (
    <div className="page-stack">
      <PageHeader title="Search Playground" description="Inspect ranked passages and compare retrieval methods on the same query." />
      <form className="panel search-builder" onSubmit={(event) => { event.preventDefault(); void execute() }}>
        <PanelHeader title="Retrieval query" action={
          <label className="compare-toggle"><input type="checkbox" className="switch" checked={comparison} onChange={(event) => setComparison(event.target.checked)} /><Columns3 size={16} />Compare methods</label>
        } />
        <label className="field"><span>Search query</span><div className="input-with-icon"><SearchIcon size={18} /><input className="control" aria-label="Search query" maxLength={1000} required placeholder="e.g. What is the emergency access code for the Alder Relay?" value={query} onChange={(event) => setQuery(event.target.value)} /></div></label>
        {comparison && <div className="comparison-methods">{modes.map((mode) => <span className="neutral-tag" key={mode}>{modeLabel[mode]} <HelpTip label={`About ${modeLabel[mode]}`} text={modeDescription[mode]} /></span>)}</div>}
        <div className="search-toolbar">
          <RetrievalControls options={options} onChange={setOptions} showMode={!comparison} />
          {running ? <button type="button" className="button button-secondary" onClick={() => { setCanceled(true); abort.current?.abort() }}><Square size={15} />Cancel</button> : (
            <button type="submit" className="button button-primary" disabled={!query.trim() || !validTopK(options.topK)}><ScanSearch size={18} />{comparison ? 'Run comparison' : 'Run search'}<ArrowRight size={16} /></button>
          )}
        </div>
        {!validTopK(options.topK) && <p className="field-error">Enter a whole number from 1 to 30 for Top-K.</p>}
      </form>
      {!run ? <section className="panel"><Empty icon={SearchIcon} title="Run a retrieval query" description="Search indexed documents to inspect passages, source metadata, and measured latency." /></section> : (
        <>
          <div className="results-bar"><div><h2>Retrieval results</h2><p>{run.query}</p></div>{running && <span role="status"><Spinner /> Running {modeLabel[running]}</span>}{canceled && <span role="status">Search canceled</span>}</div>
          {run.modes.length > 1 && <p className="muted">Each column uses its own ranking scale. Compare source ranks and latency across methods.</p>}
          <div className={`results-grid ${run.modes.length > 1 ? 'side-by-side' : ''}`}>
            {run.modes.map((mode) => {
              const outcome = outcomes[mode]
              const result = outcome && 'result' in outcome ? outcome.result : undefined
              return (
                <section className="panel results-panel" key={mode}>
                  <PanelHeader title={modeLabel[mode]} action={<HelpTip label={`About ${modeLabel[mode]} retrieval`} text={modeDescription[mode]} />} />
                  {outcome && 'error' in outcome ? <ErrorNotice error={outcome.error} retry={() => void execute()} /> : result ? (
                    <>
                      <div className="result-meta"><span>{result.results.length} {result.results.length === 1 ? 'passage' : 'passages'}</span><span>Retrieval <strong>{formatLatency(result.timings.retrieval_ms)}</strong></span>{result.timings.rerank_ms !== null && <span>Reranking <strong>{formatLatency(result.timings.rerank_ms)}</strong></span>}</div>
                      {result.results.length ? <ol className="hit-list">{result.results.map((hit, index) => <Hit key={hit.chunk.id} hit={hit} rank={index + 1} />)}</ol> : <Empty icon={FileText} title="No matching passages" description="Try different wording or broaden your document selection." />}
                    </>
                  ) : canceled ? <p className="muted">Search canceled.</p> : <Skeleton label={running === mode ? `Searching ${modeLabel[mode]}` : `Waiting for ${modeLabel[mode]}`} />}
                </section>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
