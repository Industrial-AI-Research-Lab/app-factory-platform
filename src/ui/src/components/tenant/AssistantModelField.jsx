import ModelPicker from '../ModelPicker'
import Switch from '../ui/Switch'
import { useTranslation } from '../../localization/useTranslation'

export default function AssistantModelField({ tenantId, value, onChange, enabled, onEnabledChange }) {
  const t = useTranslation()
  return <section className="space-y-2" aria-label={t('adminUi.assistantModel')}>
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium">{t('adminUi.assistantEnabled')}</span>
      <Switch checked={enabled} onChange={onEnabledChange} label={t('adminUi.assistantEnabled')} disabled={!enabled && !value} />
    </div>
    {!value && <p className="text-sm text-ash">{t('adminUi.assistantModelRequired')}</p>}
    <h2 className="text-sm font-medium">{t('adminUi.assistantModel')}</h2>
    {value && <p className="break-words text-sm text-graphite">{value.connection_slug} · {value.model_id}</p>}
    <ModelPicker inline tenantId={tenantId} value={value?.model_id || ''} onSelectModel={row => {
      if (row?.connection_slug) onChange({ connection_slug: row.connection_slug, model_id: row.id })
    }} />
  </section>
}
