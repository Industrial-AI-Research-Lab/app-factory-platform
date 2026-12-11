import { useEffect, useState, useRef, useMemo } from 'react'
import { Trans } from 'react-i18next'
import { RefreshCw, Search, Check, Clock, Zap, Play, AlertCircle, Brain } from 'lucide-react'
import { apiFetch } from '../utils_api'
import { maskBrand } from '../utils/brand'
import { useModels } from '../hooks/useModels'
import { useTranslation } from '../localization/useTranslation'
import { useLocaleFormat } from '../localization/useLocaleFormat'
import { formatModelPrice } from '../utils/modelPrice'
import { modelReasoning } from '../components/inlineModelCatalog'

export default function Settings() {
  const t = useTranslation()
  const { locale, formatDate, formatNumber } = useLocaleFormat()
  // Models metadata state (stale / updated_at / rate-limit — берём из хука)
  const [refreshing, setRefreshing] = useState(false)
  const [rateLimited, setRateLimited] = useState(false)
  const [minutesUntilRefresh, setMinutesUntilRefresh] = useState(0)
  const [refreshError, setRefreshError] = useState(null)
  const [refreshSucceeded, setRefreshSucceeded] = useState(false)

  // Default model state
  const [defaultModel, setDefaultModel] = useState(null)
  const [defaultModelName, setDefaultModelName] = useState(null)
  const [defaultModelSaved, setDefaultModelSaved] = useState(false)

  // Test model state
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState(null)

  // Search/filter state — передаём в useModels, бэкенд применяет их сам
  const [searchQuery, setSearchQuery] = useState('')
  const [reasoningOnly, setReasoningOnly] = useState(false)

  // ── Backend-driven model search ───────────────────────────────────────
  const {
    models,
    loading: modelsLoading,
    loadingMore,
    error: modelsError,
    hasMore,
    fetchMore,
    reset: resetModels,
    filteredCount,
    totalCount,
    updatedAt: modelsUpdatedAt,
    stale: modelsStale,
    warnings: modelWarnings,
    maxPriceFilter,
  } = useModels({
    q: searchQuery,
    reasoning: reasoningOnly ? true : undefined,
    limit: 50,
  })

  // Sentinel для инфинити-лоада в скролл-контейнере списка
  const sentinelRef = useRef(null)
  useEffect(() => {
    if (!sentinelRef.current) return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) fetchMore() },
      { threshold: 0.1 }
    )
    observer.observe(sentinelRef.current)
    return () => observer.disconnect()
  }, [fetchMore])

  useEffect(() => {
    fetchDefaultModel()
  }, [])

  const fetchDefaultModel = async () => {
    try {
      const res = await apiFetch('/settings/default-model')
      const data = await res.json()
      setDefaultModel(data.model_id)
      setDefaultModelName(data.model_name)
    } catch (err) {
      console.error('Failed to fetch default model:', err)
    }
  }

  const testModel = async (withReasoning = false, effort = 'medium') => {
    if (!defaultModel) return
    setTesting(true)
    setTestResult(null)
    try {
      const params = new URLSearchParams({
        model_id: defaultModel,
        reasoning: withReasoning.toString(),
        effort: effort
      })
      const res = await apiFetch(`/settings/test-model?${params}`, {
        method: 'POST'
      })
      const data = await res.json()
      setTestResult({ ...data, reasoning_used: withReasoning })
    } catch (err) {
      setTestResult({ success: false, error: err.message })
    } finally {
      setTesting(false)
    }
  }

  // Check if current model supports reasoning.
  // Сначала ищем в уже загруженном списке; если модель там не нашлась
  // (например, она за пределами первых 50 по текущим фильтрам) — делаем
  // точечный запрос по точному id, чтобы не потерять reasoning-кнопки.
  const [defaultModelMeta, setDefaultModelMeta] = useState(null)

  useEffect(() => {
    if (!defaultModel) { setDefaultModelMeta(null); return }
    const found = models.find(m => m.id === defaultModel)
    if (found) { setDefaultModelMeta(found); return }
    // Модель не в текущем батче — точечный запрос
    apiFetch(`/settings/models?q=${encodeURIComponent(defaultModel)}&limit=5`)
      .then(r => r.json())
      .then(data => {
        const exact = (data.models || []).find(m => m.id === defaultModel)
        if (exact) setDefaultModelMeta(exact)
      })
      .catch(() => {})
  }, [defaultModel, models])

  const currentModelSupportsReasoning = !!defaultModelMeta?.is_reasoning

  const refreshModels = async () => {
    setRefreshing(true)
    setRateLimited(false)
    setRefreshError(null)
    setRefreshSucceeded(false)
    try {
      const res = await apiFetch('/settings/models/refresh', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail?.message || data.detail?.code || data.error || `HTTP ${res.status}`)
      if (data.rate_limited) {
        setRateLimited(true)
        setMinutesUntilRefresh(data.minutes_until_refresh || 0)
      } else {
        setRefreshSucceeded(true)
      }
      resetModels()
    } catch (err) {
      setRefreshError(err.message)
    } finally {
      setRefreshing(false)
    }
  }

  const saveDefaultModel = async (modelId) => {
    const model = models.find(m => m.id === modelId)
    try {
      const res = await apiFetch(`/settings/default-model?model_id=${encodeURIComponent(modelId)}&model_name=${encodeURIComponent(model?.name || '')}`, {
        method: 'PUT'
      })
      if (res.ok) {
        setDefaultModel(modelId)
        setDefaultModelName(model?.name || null)
        setDefaultModelSaved(true)
        setTestResult(null) // Clear test result when model changes
        setTimeout(() => setDefaultModelSaved(false), 1500)
      }
    } catch (err) {
      console.error('Failed to save default model:', err)
    }
  }

  // Группируем модели по полю provider (бэкенд уже добавил его).
  // Порядок групп — порядок первого появления в отсортированном списке.
  const groupedModels = useMemo(() => {
    const groups = {}
    const order = []
    models.forEach(model => {
      const provider = model.provider || model.id?.split('/')[0] || 'other'
      if (!groups[provider]) {
        groups[provider] = []
        order.push(provider)
      }
      groups[provider].push(model)
    })
    return order.map(provider => [provider, groups[provider]])
  }, [models])

  const formatPrice = (model) => {
    const isFree = model.input_price === 0 && model.output_price === 0
    return {
      input: formatModelPrice(model.input_price, { locale, unknown: t('models.priceUnknown') }),
      output: formatModelPrice(model.output_price, { locale, unknown: t('models.priceUnknown') }),
      isFree,
    }
  }

  return (
    <div className="min-h-screen bg-canvas">
      <div className="px-8 py-6 border-b border-hairline">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-3xl font-bold text-ink">{t('adminUi.settings')}</h1>
        </div>
      </div>
      <div className="max-w-4xl mx-auto p-8 space-y-8">
        {/* Default Model Selection */}
        <div className="bg-paper rounded-xl border border-hairline p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-ink">{t('adminUi.defaultModel')}</h2>
            <div className="flex items-center gap-2">
              {modelsUpdatedAt && (
                <span className="text-xs text-ash">
                  {t('adminUi.updated')} {formatDate(modelsUpdatedAt)}
                  {modelsStale && <span className="text-warning ml-1">{t('adminUi.stale')}</span>}
                </span>
              )}
              <button
                onClick={refreshModels}
                disabled={refreshing}
                className="flex items-center gap-1.5 bg-paper border border-hairline hover:bg-mist-soft disabled:opacity-50 text-ink px-3 py-1.5 rounded-lg text-sm"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                {t('adminUi.refreshModels')}
              </button>
            </div>
          </div>

          {rateLimited && (
            <div className="mb-4 p-3 bg-warning-soft border border-warning-line rounded-lg text-warning text-sm flex items-center gap-2">
              <Clock className="w-4 h-4" />
              {t('adminUi.rateLimitedCanRefreshAgainIn')} {formatNumber(minutesUntilRefresh)} {t('adminUi.minutesUnit')}
            </div>
          )}
          {refreshError && <div role="alert" className="mb-4 text-sm text-danger">{maskBrand(refreshError)}</div>}
          {refreshSucceeded && <div role="status" className="mb-4 text-sm text-success">{t('adminUi.modelCatalogUpdated')}</div>}
          {modelWarnings.map(warning => (
            <div key={warning.provider} role="status" className="mb-4 text-sm text-warning">
              {t('adminUi.modelProviderStale', {
                provider: maskBrand(warning.provider),
                time: warning.last_success_at ? formatDate(warning.last_success_at) : t('models.priceUnknown'),
              })}
            </div>
          ))}

          {/* Current Default Model */}
          {defaultModel && (
            <div className="mb-4 p-4 bg-canvas border border-hairline rounded-lg">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs text-ash mb-1">{t('adminUi.currentDefault')}</div>
                  <div className="flex items-center gap-2">
                    <span className="text-ink font-medium">{maskBrand(defaultModelName) || defaultModel}</span>
                    {currentModelSupportsReasoning && (
                      <Brain className="w-4 h-4 text-violet" title={t('adminUi.supportsReasoning')} />
                    )}
                  </div>
                  <div className="text-xs text-ash">{defaultModel}</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => testModel(false)}
                    disabled={testing}
                    className="flex items-center gap-1.5 bg-action hover:bg-action-hover disabled:opacity-50 text-action-fg px-3 py-1.5 rounded-lg text-sm"
                  >
                    <Play className={`w-4 h-4 ${testing ? 'animate-pulse' : ''}`} />
                    {testing ? t('adminUi.testing') : t('adminUi.test')}
                  </button>
                  {currentModelSupportsReasoning && (
                    <button
                      onClick={() => testModel(true, 'medium')}
                      disabled={testing}
                      className="flex items-center gap-1.5 bg-action hover:bg-action-hover disabled:opacity-50 text-action-fg px-3 py-1.5 rounded-lg text-sm"
                      title={t('adminUi.testWithReasoningEnabled')}
                    >
                      <Brain className={`w-4 h-4 ${testing ? 'animate-pulse' : ''}`} />
                      {testing ? t('adminUi.testing') : t('adminUi.testReasoning')}
                    </button>
                  )}
                </div>
              </div>

              {/* Test Result */}
              {testResult && (
                <div className={`mt-3 p-3 rounded-lg text-sm ${testResult.success ? 'bg-success-soft border border-success-line' : 'bg-danger-soft border border-danger-line'}`}>
                  {testResult.success ? (
                    <div>
                      <div className="flex items-center gap-2 text-success mb-2">
                        <Check className="w-4 h-4" />
                        <span className="font-medium">{t('adminUi.success')}</span>
                        {testResult.reasoning_used && <span className="text-violet text-xs">{t('adminUi.reasoningSuffix')}</span>}
                        <span className="text-success">• {formatNumber(testResult.latency_ms)} {t('adminUi.ms')}</span>
                        <span className="text-success">• {formatNumber(testResult.tokens?.total || 0)} {t('adminUi.tokens')}</span>
                      </div>
                      {testResult.response ? (
                        <div className="text-graphite bg-paper border border-hairline p-2 rounded text-xs font-mono whitespace-pre-wrap">{maskBrand(testResult.response)}</div>
                      ) : (
                        <div className="text-ash bg-paper border border-hairline p-2 rounded text-xs italic">{t('adminUi.noResponseContentModelMayHaveReturned')}</div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-danger">
                      <AlertCircle className="w-4 h-4" />
                      <span>{maskBrand(testResult.error)}</span>
                      {testResult.latency_ms && <span className="text-danger">• {formatNumber(testResult.latency_ms)} {t('adminUi.ms')}</span>}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <p className="text-ash mb-4">
            {t('adminUi.selectTheDefaultLlmModelForNew')}
            {maxPriceFilter && (
              <span className="text-warning ml-1">
                {t('adminUi.filteredTo')}{maxPriceFilter}{t('adminUi.perMillionTokensSuffix')}
              </span>
            )}
          </p>

          {/* Search + Filter — параметры уходят на бэкенд через useModels */}
          <div className="flex gap-2 mb-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ash" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('adminUi.searchModels')}
                className="w-full bg-paper border border-control-line rounded-lg pl-10 pr-4 py-2 text-ink"
              />
            </div>
            <button
              onClick={() => setReasoningOnly(!reasoningOnly)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm border transition-colors ${
                reasoningOnly
                  ? 'bg-violet-soft border-violet-line text-violet'
                  : 'bg-canvas border-hairline text-ash hover:border-ink/20'
              }`}
              title={t('adminUi.filterToReasoningModelsOnly')}
            >
              <Brain className="w-4 h-4" />
              {reasoningOnly ? t('adminUi.reasoningOnly') : t('adminUi.reasoning')}
            </button>
          </div>

          {modelsLoading ? (
            <div className="text-ash py-8 text-center">{t('adminUi.loadingModels')}</div>
          ) : modelsError ? (
            <div className="text-danger py-4">{maskBrand(modelsError)}</div>
          ) : models.length === 0 ? (
            <div className="text-ash py-8 text-center">
              {searchQuery || reasoningOnly
                ? t('adminUi.noModelsMatchYourFilters')
                : t('adminUi.noModelsCachedClickRefreshModelsTo')}
            </div>
          ) : (
            <div className="max-h-96 overflow-y-auto space-y-4 pr-2">
              {groupedModels.map(([provider, providerModels]) => (
                <div key={provider}>
                  <h3 className="text-sm font-medium text-ash mb-2 capitalize sticky top-0 bg-paper py-1">
                    {provider} ({providerModels.length})
                  </h3>
                  <div className="space-y-1">
                    {providerModels.map(model => (
                      <button
                        key={model.id}
                        onClick={() => saveDefaultModel(model.id)}
                        className={`w-full text-left p-3 rounded-lg border transition-colors ${
                          defaultModel === model.id
                            ? 'bg-mist border-ink text-ink'
                            : 'bg-canvas border-hairline hover:border-ink/20 text-ink'
                        }`}
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="w-full flex-1 min-w-0 sm:w-auto">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium truncate">{maskBrand(model.name)}</span>
                              {model.is_reasoning && (
                                <Brain className="w-4 h-4 text-violet flex-shrink-0" title={t('adminUi.reasoningModel')} />
                              )}
                              {modelReasoning(model) === null && (
                                <span className="text-xs text-ash">{t('models.reasoning')}: {t('models.priceUnknown')}</span>
                              )}
                              {defaultModel === model.id && (
                                <Check className="w-4 h-4 text-info flex-shrink-0" />
                              )}
                            </div>
                            <div className="text-xs text-ash truncate">{model.id}</div>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-ash flex-shrink-0 sm:ml-2">
                            <span>{model.context_length
                              ? `${formatNumber(model.context_length / 1000, { maximumFractionDigits: 0 })}${t('adminUi.contextThousands')}`
                              : `${t('adminUi.context')}: ${t('models.priceUnknown')}`}</span>
                            {(() => {
                              const price = formatPrice(model)
                              return (
                                <span className={`flex flex-col items-end ${price.isFree ? 'text-success' : ''}`} title={t('adminUi.inputOutputPer1mTokens')}>
                                  <span className="flex items-center gap-1">
                                    {price.isFree && <Zap className="w-3 h-3" />}
                                    <Trans t={t} i18nKey="models.inputPrice" values={{ price: price.input }} components={{ amount: <span /> }} />
                                  </span>
                                  <Trans t={t} i18nKey="models.outputPrice" values={{ price: price.output }} components={{ amount: <span /> }} />
                                </span>
                              )
                            })()}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {/* Sentinel для инфинити-лоада */}
              {hasMore && (
                <div ref={sentinelRef} className="py-3 text-center">
                  {loadingMore
                    ? <span className="text-xs text-ash">{t('adminUi.loadingMoreModels')}</span>
                    : <span className="text-xs text-ash">{t('adminUi.scrollToLoadMore')}</span>
                  }
                </div>
              )}
            </div>
          )}

          {defaultModelSaved && (
            <div className="mt-3 text-sm text-success flex items-center gap-1">
              <Check className="w-4 h-4" /> {t('adminUi.defaultModelSaved')}
            </div>
          )}

          <div className="mt-4 text-xs text-ash">
            {t('adminUi.totalModels')} {formatNumber(totalCount)} {t('adminUi.matchingFilters')} {formatNumber(filteredCount)} {t('adminUi.loadedCount')} {formatNumber(models.length)}
          </div>
        </div>

      </div>
    </div>
  )
}
