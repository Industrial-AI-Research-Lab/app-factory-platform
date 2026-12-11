import { Trans } from 'react-i18next'
import { maskBrand } from '../utils/brand'
import { formatModelPrice, modelPriceSourceKey } from '../utils/modelPrice'
import { useLocaleFormat } from '../localization/useLocaleFormat.js'
import { useTranslation } from '../localization/useTranslation.js'
import Button from './ui/Button'
import LoadingState from './ui/LoadingState'
import EmptyState from './ui/EmptyState'
import Badge from './ui/Badge'
import { modelReasoning } from './inlineModelCatalog'

function ModelCharacteristics({ model }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  return <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ash">
    <span>{t('models.context')}: {model.context_length > 0 ? formatNumber(model.context_length) : t('models.priceUnknown')}</span>
    {modelReasoning(model) === null && <span>{t('models.reasoning')}: {t('models.priceUnknown')}</span>}
  </span>
}

function ModelCard({ model, selected, onChange }) {
  const t = useTranslation()
  const { locale } = useLocaleFormat()
  const formatPrice = (amount) => formatModelPrice(amount, { locale, unknown: t('models.priceUnknown'), minimumFractionDigits: 2 })
  return <button type="button" aria-pressed={selected} onClick={() => onChange(model.id)} className={`block w-full rounded-lg border px-4 py-3 text-left text-sm text-ink hover:bg-mist-soft ${selected ? 'border-ink bg-mist-soft' : 'border-hairline bg-paper'}`}>
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="min-w-0 break-words font-medium">{maskBrand(model.name) || maskBrand(model.id)}</span>
      {modelReasoning(model) === true && <Badge tone="violet">{t('models.reasoningModel')}</Badge>}
      {model.is_free === true && <Badge tone="success">{t('models.free')}</Badge>}
    </span>
    <span className="mt-1 block break-words text-xs text-ash">{maskBrand(model.provider) || t('models.providerUnknown')} · <span className="break-all font-mono">{maskBrand(model.id)}</span></span>
    <ModelCharacteristics model={model} />
    <span className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-ash tabular-nums">
      <span><Trans t={t} i18nKey="models.inputPrice"
        values={{ price: formatPrice(model.input_price) }} components={{ amount: <span className="text-ink" /> }} /></span>
      <span><Trans t={t} i18nKey="models.outputPrice"
        values={{ price: formatPrice(model.output_price) }} components={{ amount: <span className="text-ink" /> }} /></span>
      <span>{t('models.units')}</span>
    </span>
    <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ash">
      <span>{t('models.inputSource', { source: t(modelPriceSourceKey(model.input_price_source)) })}</span>
      <span>{t('models.outputSource', { source: t(modelPriceSourceKey(model.output_price_source)) })}</span>
    </span>
  </button>
}

export function ModelPickerResults({ models, loading, error, reset, value, onChange, hasMore, loadingMore, sentinelRef, cards = false }) {
  const t = useTranslation()
  const { locale } = useLocaleFormat()
  const formatPrice = (amount) => formatModelPrice(amount, { locale, unknown: t('models.priceUnknown') })
  if (loading && models.length === 0) {
    return <LoadingState label={t('models.loading')} className="!px-3 !py-3" />
  }
  if (models.length === 0 && !error) {
    return <EmptyState title={t('models.empty')} className="!px-3 !py-3" />
  }
  return (
    <>
      {error && (
        <div role="alert" className="px-3 py-3 space-y-2 text-sm text-danger">
          <p>{t('models.loadFailed')}</p>
          <p className="text-xs break-words">{maskBrand(error)}</p>
          <Button variant="secondary" size="sm" onClick={reset}>{t('common.retry')}</Button>
        </div>
      )}
      {models.map(m => cards ? <ModelCard key={m.id} model={m} selected={value === m.id} onChange={onChange} /> : (
        <button
          key={m.id}
          type="button"
          aria-pressed={value === m.id}
          onClick={() => onChange(m.id)}
          className={`w-full text-left px-3 py-2 text-sm hover:bg-mist-soft ${cards ? `rounded-lg border ${value === m.id ? 'border-ink' : 'border-hairline'}` : ''} ${value === m.id ? 'bg-mist text-ink' : 'text-ink'}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium">{maskBrand(m.name) || maskBrand(m.id)}</span>
            <span className={`text-xs flex-shrink-0 ${m.is_free ? 'text-success' : 'text-ash'}`}>
              {m.is_free ? t('models.free') : maskBrand(m.provider) || ''}
            </span>
          </div>
          <div className="text-xs text-ash truncate">{maskBrand(m.id)}</div>
          <ModelCharacteristics model={m} />
          <div className="mt-1 space-y-0.5 text-xs text-ash tabular-nums break-words">
            <div><Trans t={t} i18nKey="models.inputPrice"
              values={{ price: formatPrice(m.input_price) }} components={{ amount: <span /> }} /> · {t(modelPriceSourceKey(m.input_price_source))}</div>
            <div><Trans t={t} i18nKey="models.outputPrice"
              values={{ price: formatPrice(m.output_price) }} components={{ amount: <span /> }} /> · {t(modelPriceSourceKey(m.output_price_source))}</div>
            <div>{t('models.units')}</div>
          </div>
        </button>
      ))}
      {hasMore && !error && (
        <div ref={sentinelRef} className="py-2 text-center">
          <span className="text-xs text-ash">{t(loadingMore ? 'models.loadingMore' : 'models.scrollMore')}</span>
        </div>
      )}
    </>
  )
}
