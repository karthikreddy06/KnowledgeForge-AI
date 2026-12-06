import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Monitor, Moon, Save, Settings2, Sun } from 'lucide-react'
import { api } from '../api/client'
import type { RuntimeSettings } from '../api/types'
import { ErrorNotice, PageHeader, PanelHeader, Skeleton, Spinner } from '../components/ui'
import { queries } from '../hooks/queries'
import { usePreferences, type Theme } from '../state/preferences'
import { useToast } from '../state/toasts'

type NumberKey = 'chunk_size' | 'chunk_overlap' | 'top_k' | 'retrieval_candidates' | 'rrf_k' | 'semantic_weight' | 'keyword_weight' | 'rerank_candidates'
const fields: Record<NumberKey, { label: string; min: number; max: number; step: number | 'any' }> = {
  chunk_size: { label: 'Chunk size (characters)', min: 100, max: 1500, step: 1 },
  chunk_overlap: { label: 'Chunk overlap (characters)', min: 0, max: 1499, step: 1 },
  top_k: { label: 'Default Top-K', min: 1, max: 30, step: 1 },
  retrieval_candidates: { label: 'Retrieval candidates', min: 1, max: 100, step: 1 },
  rrf_k: { label: 'RRF rank constant', min: 1, max: 500, step: 1 },
  semantic_weight: { label: 'Semantic weight', min: 0, max: 10, step: 'any' },
  keyword_weight: { label: 'Keyword weight', min: 0, max: 10, step: 'any' },
  rerank_candidates: { label: 'Reranking candidates', min: 1, max: 30, step: 1 },
}

function BackendSettings({ settings }: { settings: RuntimeSettings }) {
  const client = useQueryClient()
  const toast = useToast()
  const [draft, setDraft] = useState<Partial<Record<NumberKey, string>>>({})
  const [model, setModel] = useState<string>()
  const [rerank, setRerank] = useState<boolean>()
  const overlapInvalid = Number(draft.chunk_overlap ?? settings.chunk_overlap) >= Number(draft.chunk_size ?? settings.chunk_size)
  const invalidWeight = (key: 'semantic_weight' | 'keyword_weight') => Number(draft[key] ?? settings[key]) <= 0
  const weightsInvalid = invalidWeight('semantic_weight') || invalidWeight('keyword_weight')
  const modelValue = model ?? settings.ollama_model
  const modelInvalid = !modelValue.trim() || /[:-]cloud$/i.test(modelValue.trim())
  const dirty = Object.keys(draft).length > 0 || model !== undefined || rerank !== undefined

  const save = useMutation({
    mutationFn: api.saveSettings,
    onSuccess: (result) => {
      client.setQueryData(queries.settings.queryKey, result)
      void client.invalidateQueries({ queryKey: queries.health.queryKey })
      setDraft({})
      setModel(undefined)
      setRerank(undefined)
      toast('Backend settings saved.')
    },
  })

  function numberField(key: NumberKey) {
    const field = fields[key]
    const invalid = key === 'semantic_weight' || key === 'keyword_weight'
      ? invalidWeight(key) : key === 'chunk_overlap' && overlapInvalid
    return (
      <label className="field" key={key}><span>{field.label}</span>
        <input type="number" className="control" required min={field.min} max={field.max} step={field.step} value={draft[key] ?? settings[key]}
          aria-invalid={invalid || undefined}
          onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} />
      </label>
    )
  }

  return (
    <form className="page-stack" onSubmit={(event) => {
      event.preventDefault()
      if (!dirty || overlapInvalid || weightsInvalid || modelInvalid) return
      const patch: Partial<RuntimeSettings> = {}
      for (const key of Object.keys(draft) as NumberKey[]) patch[key] = Number(draft[key])
      if (model !== undefined) patch.ollama_model = model.trim()
      if (rerank !== undefined) patch.rerank_enabled = rerank
      save.mutate(patch)
    }}>
      <section className="panel">
        <PanelHeader title="Generation" description="Select an installed Ollama model by its local name and tag." />
        <label className="field settings-model"><span>Ollama model</span><input required className="control" type="text" value={modelValue} aria-invalid={modelInvalid || undefined} maxLength={120} onChange={(event) => setModel(event.target.value)} /></label>
        {modelInvalid && <p className="field-error">Enter an installed local model name.</p>}
        <p className="field-note">Run <code>ollama list</code> to see available local models.</p>
      </section>
      <section className="panel">
        <PanelHeader title="Document chunking" description="These values apply to new uploads. Reindex existing documents to apply changes." />
        <div className="form-grid">{numberField('chunk_size')}{numberField('chunk_overlap')}</div>
        {overlapInvalid && <p className="field-error" role="alert">Chunk overlap must be less than the chunk size.</p>}
      </section>
      <section className="panel">
        <PanelHeader title="Retrieval and ranking" description="Set defaults for search and chat. Individual requests can override Top-K and reranking." />
        <div className="form-grid">{numberField('top_k')}{numberField('retrieval_candidates')}{numberField('rrf_k')}{numberField('semantic_weight')}{numberField('keyword_weight')}{numberField('rerank_candidates')}</div>
        {weightsInvalid && <p className="field-error" role="alert">RRF weights must be greater than zero.</p>}
        <label className="toggle-label settings-toggle"><input type="checkbox" className="switch" checked={rerank ?? settings.rerank_enabled} onChange={(event) => setRerank(event.target.checked)} /><span>Enable reranking by default<small>Run the cross-encoder on the configured number of candidates.</small></span></label>
      </section>
      {save.isError && <ErrorNotice error={save.error} />}
      <div className="settings-save"><span className="muted">{dirty ? 'Unsaved backend changes' : 'Backend settings are up to date'}</span>
        <button type="submit" className="button button-primary" disabled={!dirty || overlapInvalid || weightsInvalid || modelInvalid || save.isPending}>{save.isPending ? <Spinner /> : <Save size={17} />}Save backend settings</button>
      </div>
    </form>
  )
}

const themes: { key: Theme; label: string; icon: typeof Sun }[] = [
  { key: 'light', label: 'Light', icon: Sun }, { key: 'dark', label: 'Dark', icon: Moon }, { key: 'system', label: 'System', icon: Monitor },
]

export default function Settings() {
  const data = useQuery(queries.settings)
  const { theme, compact, setTheme, setCompact } = usePreferences()
  return (
    <div className="page-stack">
      <PageHeader title="Settings" description="Manage browser preferences and configure the local retrieval engine." />
      <section className="panel">
        <PanelHeader title="Appearance" description="These preferences are saved in this browser." />
        <fieldset className="theme-options"><legend>Color theme</legend>
          {themes.map(({ key, label, icon: Icon }) => (
            <label key={key} className={theme === key ? 'theme-choice selected' : 'theme-choice'}>
              <input type="radio" name="theme" value={key} checked={theme === key} onChange={() => setTheme(key)} /><Icon size={19} />{label}
            </label>
          ))}
        </fieldset>
        <label className="toggle-label settings-toggle"><input type="checkbox" className="switch" checked={compact} onChange={(event) => setCompact(event.target.checked)} /><span>Compact sidebar<small>Show navigation icons on desktop.</small></span></label>
      </section>
      <div className="settings-section-title"><Settings2 size={18} /><h2>Backend configuration</h2></div>
      {data.isPending ? <section className="panel"><Skeleton /></section> : data.isError ? <ErrorNotice error={data.error} retry={() => void data.refetch()} /> : <BackendSettings settings={data.data} />}
    </div>
  )
}
