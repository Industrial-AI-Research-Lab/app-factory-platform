import { useTranslation } from '../../localization/useTranslation'
import { useErrorMessage } from '../../localization/useErrorMessage'
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Plus, Trash2, RefreshCw, AlertTriangle } from 'lucide-react'
import { apiFetch, readApiError } from '../../utils_api'
import { maskBrand } from '../../utils/brand'

const PART_OPTIONS = ['text', 'data']
const CONTEXT_KEY_DATALIST_ID = 'a2a-context-keys'

/** Required extensions whose param schema the backend auto-fills from the run prompt. */
function requiredParamExtensions(card) {
  const extensions = card?.capabilities?.extensions
  if (!Array.isArray(extensions)) return []
  return extensions.filter(
    (e) => e?.required && e?.params && typeof e.params.properties === 'object'
  )
}

/**
 * A2A-specific config fields: server picker, agent-card guidance, and structured reads/writes.
 *
 * a2a_agent reads/writes are arrays of dicts (NOT plain string keys like phase nodes):
 *   read  = { key, context_key, part }   -> pulls a context value into the agent message
 *   write = { artifact_name, context_key, required } -> requires the agent to fill a key
 * The node's server_id is the A2A server's Mongo _id, so the picker option value is that _id.
 *
 * `contextKeyOptions` ([{key, source}]) drives the context_key autocomplete so the author
 * picks from keys that actually exist in this workflow instead of guessing them.
 */
export default function A2aNodeFields({ form, servers, contextKeyOptions, onChange, disabled, validationIssues = [] }) {
  const t = useTranslation()
  const errorMessage = useErrorMessage()
  const reads = Array.isArray(form.reads) ? form.reads : []
  const writes = Array.isArray(form.writes) ? form.writes : []

  const serverOptions = (servers || []).map((s) => ({
    value: s._id || s.id,
    label: s.name || s._id || s.id,
  }))
  const serverId = form.server_id || ''
  const pollIssue = validationIssues.find((issue) => issue.fields?.includes('a2a_poll_interval_seconds'))
  const timeoutIssue = validationIssues.find((issue) => issue.fields?.includes('a2a_task_timeout_seconds'))
  const selectedKnown = !serverId || serverOptions.some((o) => o.value === serverId)
  const selectedServer = (servers || []).find((s) => (s._id || s.id) === serverId) || null

  // Agent card: prefer a freshly-discovered card (this session) over the one cached on the
  // server record. Reset the local override whenever the picked server changes.
  const [discoveredCard, setDiscoveredCard] = useState(null)
  const [discovering, setDiscovering] = useState(false)
  const [discoverError, setDiscoverError] = useState(null)
  useEffect(() => {
    setDiscoveredCard(null)
    setDiscoverError(null)
  }, [serverId])

  const card = discoveredCard || selectedServer?.cached_agent_card_summary || null
  const skills = Array.isArray(card?.skills) ? card.skills : []
  const requiredExts = requiredParamExtensions(card)

  async function discoverCard() {
    if (!serverId || discovering) return
    setDiscovering(true)
    setDiscoverError(null)
    try {
      // refresh-cache forces a live re-fetch + persists, but returns only counts — so we
      // re-GET the server to pull the full (rich) cached_agent_card_summary back.
      const refreshed = await apiFetch(`/configurations/a2a/${serverId}/refresh-cache`, { method: 'POST' })
      if (!refreshed.ok) {
        throw await readApiError(refreshed)
      }
      const res = await apiFetch(`/configurations/a2a/${serverId}`)
      if (!res.ok) throw await readApiError(res)
      const data = await res.json()
      const summary = data?.cached_agent_card_summary || null
      setDiscoveredCard(summary)
      if (!summary) setDiscoverError({ fallbackKey: 'workflowUi.a2a.noCardSummary' })
    } catch (e) {
      setDiscoverError({ error: e, fallbackKey: e.status === 403 ? 'workflowUi.a2a.forbidden' : 'workflowUi.a2a.discoverFailed' })
    } finally {
      setDiscovering(false)
    }
  }

  const updateRead = (idx, patch) =>
    onChange('reads', reads.map((r, i) => (i === idx ? { ...r, ...patch } : r)))
  const addRead = () =>
    onChange('reads', [...reads, { key: '', context_key: '', part: 'text' }])
  const removeRead = (idx) =>
    onChange('reads', reads.filter((_, i) => i !== idx))

  const updateWrite = (idx, patch) =>
    onChange('writes', writes.map((w, i) => (i === idx ? { ...w, ...patch } : w)))
  const addWrite = () =>
    onChange('writes', [...writes, { artifact_name: '', context_key: '', required: false }])
  const removeWrite = (idx) =>
    onChange('writes', writes.filter((_, i) => i !== idx))

  const inputCls =
    'w-full px-2 py-1.5 bg-paper border border-control-line rounded text-sm text-ink disabled:bg-mist-soft disabled:text-ash'
  const rowInputCls =
    'w-full px-2 py-1 bg-paper border border-control-line rounded text-xs text-ink disabled:bg-mist-soft disabled:text-ash'

  return (
    <>
      {/* Server picker */}
      <div>
        <label className="block text-xs font-medium text-ash mb-1">{t('workflowUi.a2a.server')}</label>
        <select
          value={serverId}
          onChange={(e) => onChange('server_id', e.target.value)}
          disabled={disabled}
          className={inputCls}
        >
          <option value="">{t('workflowUi.a2a.selectServer')}</option>
          {serverOptions.map((o) => (
            <option key={o.value} value={o.value}>{maskBrand(o.label)}</option>
          ))}
          {/* Preserve a server_id that isn't in the current tenant's list (e.g. imported
              from another tenant) instead of silently dropping it on the next save. */}
          {!selectedKnown && (
            <option value={serverId}>{t('workflowUi.a2a.unavailableId', { id: serverId })}</option>
          )}
        </select>
        <Link
          to="/configurations/a2a"
          target="_blank"
          className="inline-flex items-center gap-1 mt-1.5 text-xs text-info hover:text-info/80 transition-colors"
        >
          <ExternalLink className="w-3 h-3" />
          {t('workflowUi.a2a.manageServers')}
        </Link>
        {!serverId && (
          <div className="mt-2 p-2 bg-danger-soft border border-danger-line rounded text-xs text-danger">
            {t('workflowUi.a2a.requiredServer')}
          </div>
        )}
        {serverId && !selectedKnown && (
          <div className="mt-2 p-2 bg-warning-soft border border-warning-line rounded text-xs text-warning">
            {t('workflowUi.a2a.unregisteredServer')}
          </div>
        )}
      </div>

      {/* Agent card — what the picked agent offers and requires */}
      {serverId && selectedKnown && (
        <div className="rounded border border-info-line bg-canvas p-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-info">{t('workflowUi.a2a.agentCard')}</span>
            <button
              type="button"
              onClick={discoverCard}
              disabled={discovering}
              className="inline-flex items-center gap-1 text-xs text-info hover:text-info/80 disabled:opacity-50"
              title={t('workflowUi.a2a.fetchHelp')}
            >
              <RefreshCw className={`w-3 h-3 ${discovering ? 'animate-spin' : ''}`} />
              {discovering ? t('workflowUi.a2a.discovering') : card ? t('workflowUi.a2a.refresh') : t('workflowUi.a2a.discover')}
            </button>
          </div>

          {discoverError && (
            <div className="flex items-start gap-1.5 p-1.5 bg-danger-soft border border-danger-line rounded text-xs text-danger">
              <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
              <span>{errorMessage(discoverError.error, discoverError.fallbackKey)}</span>
            </div>
          )}

          {!card && !discovering && !discoverError && (
            <div className="text-xs text-ash">
              {t('workflowUi.a2a.discoverHelp')}
            </div>
          )}

          {card && (
            <>
              <div className="text-xs text-graphite">
                {maskBrand(card.name) || t('workflowUi.a2a.agent')}{card.version ? <span className="text-ash"> · v{card.version}</span> : null}
              </div>

              {/* Required inputs — the high-value guidance: these are auto-filled, NOT reads */}
              {requiredExts.length > 0 && (
                <div className="rounded border border-warning-line bg-warning-soft p-1.5 space-y-1">
                  <div className="text-xs font-medium text-warning">{t('workflowUi.a2a.inputs')}</div>
                  {requiredExts.map((ext, i) => {
                    const props = ext.params.properties
                    const names = props && typeof props === 'object' ? Object.keys(props) : []
                    const req = Array.isArray(ext.params.required) ? ext.params.required : []
                    return (
                      <div key={ext.uri || i} className="flex flex-wrap items-center gap-1">
                        {names.map((p) => (
                          <span key={p} className="rounded bg-warning-soft border border-warning-line px-1.5 py-0.5 text-xs text-warning">
                            {maskBrand(p)}{req.includes(p) ? ' *' : ''}
                          </span>
                        ))}
                      </div>
                    )
                  })}
                  <div className="text-xs text-ash leading-snug">
                    {t('workflowUi.a2a.autoInputs')}
                  </div>
                </div>
              )}

              {/* Skills — collapsed; the examples hint at what the agent expects */}
              {skills.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-xs text-info">
                    {t('workflowUi.a2a.skillCount', { count: skills.length })}
                  </summary>
                  <div className="mt-1 space-y-1.5">
                    {skills.map((skill, i) => (
                      <div key={skill.id || i} className="rounded bg-paper border border-hairline p-1.5">
                        <div className="text-xs text-ink">{maskBrand(skill.name || skill.id)}</div>
                        {skill.description && (
                          <div className="text-xs text-ash leading-snug">{maskBrand(skill.description)}</div>
                        )}
                        {Array.isArray(skill.examples) && skill.examples.length > 0 && (
                          <div className="mt-1 text-xs text-ash italic truncate">
                            {t('workflowUi.a2a.skillExample', { example: maskBrand(skill.examples[0]) })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs font-medium text-ash mb-1">{t('workflowUi.a2a.pollInterval')}</label>
          <input
            type="number"
            min="0.1"
            step="0.1"
            value={form.a2a_poll_interval_seconds ?? 1}
            onChange={(e) => onChange('a2a_poll_interval_seconds', e.target.value)}
            disabled={disabled}
            className={`${inputCls} ${pollIssue ? 'border-danger-line' : ''}`}
          />
          {pollIssue && <p className="mt-1 text-xs text-danger">{pollIssue.short}</p>}
        </div>
        <div>
          <label className="block text-xs font-medium text-ash mb-1">{t('workflowUi.a2a.timeout')}</label>
          <input
            type="number"
            min="1"
            step="1"
            value={form.a2a_task_timeout_seconds ?? 3600}
            onChange={(e) => onChange('a2a_task_timeout_seconds', e.target.value)}
            disabled={disabled}
            className={`${inputCls} ${timeoutIssue ? 'border-danger-line' : ''}`}
          />
          {timeoutIssue && <p className="mt-1 text-xs text-danger">{timeoutIssue.short}</p>}
        </div>
      </div>

      {/* Reads */}
      <div className="space-y-2">
        <div>
          <label className="block text-xs font-medium text-ash">{t('workflowUi.a2a.reads')}</label>
          <p className="text-xs text-ash leading-snug">
            {t('workflowUi.a2a.readHelp')}
          </p>
        </div>
        {reads.map((r, idx) => (
          <div key={idx} className="rounded border border-hairline bg-paper p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-ash">{t('workflowUi.a2a.readNumber', { number: idx + 1 })}</span>
              <button
                type="button"
                onClick={() => removeRead(idx)}
                disabled={disabled}
                className="p-0.5 text-ash hover:text-danger/80 disabled:opacity-50"
                title={t('workflowUi.a2a.removeRead')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-ash mb-0.5">{t('workflowUi.a2a.source')}</label>
              <input
                type="text"
                list={CONTEXT_KEY_DATALIST_ID}
                value={r.context_key || ''}
                onChange={(e) => updateRead(idx, { context_key: e.target.value })}
                disabled={disabled}
                placeholder={t('workflowUi.a2a.sourceExample')}
                className={rowInputCls}
              />
            </div>
            <div>
              <label className="block text-xs text-ash mb-0.5">{t('workflowUi.a2a.sendAs')}</label>
              <input
                type="text"
                value={r.key || ''}
                onChange={(e) => updateRead(idx, { key: e.target.value })}
                disabled={disabled}
                placeholder={r.context_key ? t('workflowUi.a2a.defaultKey', { key: r.context_key }) : t('workflowUi.a2a.sourceDefault')}
                className={rowInputCls}
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-ash">{t('workflowUi.a2a.as')}</label>
              <select
                value={r.part || 'text'}
                onChange={(e) => updateRead(idx, { part: e.target.value })}
                disabled={disabled}
                className="px-1.5 py-1 bg-paper border border-control-line rounded text-xs text-ink disabled:bg-mist-soft disabled:text-ash"
              >
                {PART_OPTIONS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
              <span className="text-xs text-ash">{r.part === 'data' ? t('workflowUi.a2a.dataPart') : t('workflowUi.a2a.textPart')}</span>
            </div>
          </div>
        ))}
        {/* Shared by every source input above; native combobox = suggestions + free text. */}
        <datalist id={CONTEXT_KEY_DATALIST_ID}>
          {(contextKeyOptions || []).map((o) => (
            <option key={o.key} value={o.key} label={o.source} />
          ))}
        </datalist>
        <button
          type="button"
          onClick={addRead}
          disabled={disabled}
          className="inline-flex items-center gap-1 text-xs text-info hover:text-info/80 disabled:opacity-50"
        >
          <Plus className="w-3 h-3" /> {t('workflowUi.a2a.addRead')}
        </button>
      </div>

      {/* Writes */}
      <div className="space-y-2">
        <div>
          <label className="block text-xs font-medium text-ash">{t('workflowUi.a2a.writes')}</label>
          <p className="text-xs text-ash leading-snug">
            {t('workflowUi.a2a.writeHelp')}
          </p>
        </div>
        {writes.map((w, idx) => (
          <div key={idx} className="rounded border border-hairline bg-paper p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-ash">{t('workflowUi.a2a.writeNumber', { number: idx + 1 })}</span>
              <button
                type="button"
                onClick={() => removeWrite(idx)}
                disabled={disabled}
                className="p-0.5 text-ash hover:text-danger/80 disabled:opacity-50"
                title={t('workflowUi.a2a.removeWrite')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div>
              <label className="block text-xs text-ash mb-0.5">{t('workflowUi.a2a.artifactName')}</label>
              <input
                type="text"
                value={w.artifact_name || ''}
                onChange={(e) => updateWrite(idx, { artifact_name: e.target.value })}
                disabled={disabled}
                placeholder={t('workflowUi.a2a.artifactExample')}
                className={rowInputCls}
              />
            </div>
            <div>
              <label className="block text-xs text-ash mb-0.5">{t('workflowUi.a2a.storeAs')}</label>
              <input
                type="text"
                value={w.context_key || ''}
                onChange={(e) => updateWrite(idx, { context_key: e.target.value })}
                disabled={disabled}
                placeholder={w.artifact_name ? t('workflowUi.a2a.defaultKey', { key: w.artifact_name }) : t('workflowUi.a2a.artifactDefault')}
                className={rowInputCls}
              />
            </div>
            <label className="flex items-center gap-1.5 text-xs text-ash">
              <input
                type="checkbox"
                checked={w.required === true}
                onChange={(e) => updateWrite(idx, { required: e.target.checked })}
                disabled={disabled}
                className="rounded border-hairline bg-paper text-info focus:ring-ink disabled:opacity-50"
              />
              {t('workflowUi.a2a.requiredArtifact')}
            </label>
          </div>
        ))}
        <button
          type="button"
          onClick={addWrite}
          disabled={disabled}
          className="inline-flex items-center gap-1 text-xs text-info hover:text-info/80 disabled:opacity-50"
        >
          <Plus className="w-3 h-3" /> {t('workflowUi.a2a.addWrite')}
        </button>
      </div>
    </>
  )
}
