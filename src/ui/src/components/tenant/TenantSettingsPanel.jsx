import { useState } from 'react'
import { Save } from 'lucide-react'
import ModelPicker from '../ModelPicker'
import TenantLlmGateway from './TenantLlmGateway'
import AssistantModelField from './AssistantModelField'
import { Field, Input } from '../ui'
import { useTranslation } from '../../localization/useTranslation'

export default function TenantSettingsPanel({ form, saving, saveDisabled = false, onFieldChange, onSave, children, tenantId, organization = false, onCatalogChange, onGatewayBusyChange, onGatewayEditingChange }) {
  const t = useTranslation()
  const [catalogRevision, setCatalogRevision] = useState(0)
  if (!form) return null

  const catalogChanged = () => { setCatalogRevision(value => value + 1); onCatalogChange?.() }
  if (organization) return <div className="space-y-5">
    <TenantLlmGateway tenantId={tenantId} onCatalogChange={catalogChanged} onBusyChange={onGatewayBusyChange} onEditingChange={onGatewayEditingChange} inline />
    <section className="space-y-3 border-t border-hairline pt-5"><h2 className="text-sm font-medium">{t('adminUi.organizationDefaultModel')}</h2>
      <ModelPicker key={`${tenantId}:${catalogRevision}`} value={form.default_model} onChange={value => onFieldChange('default_model', value)} tenantId={tenantId} inline />
    </section>
    <AssistantModelField key={`assistant:${catalogRevision}`} tenantId={tenantId} value={form.assistant_model} enabled={form.assistant_enabled} onEnabledChange={value => onFieldChange('assistant_enabled', value)} onChange={value => onFieldChange('assistant_model', value)} />
    <section className="space-y-4 border-t border-hairline pt-5"><h2 className="text-sm font-medium">{t('adminUi.organizationLimits')}</h2>
      <Field label={t('adminUi.organizationMaxConcurrentProjects')} helper={t('adminUi.organizationLimitHelp')}><Input type="number" name="max_concurrent_projects" min="1" step="1" value={form.max_concurrent_projects} onChange={event => onFieldChange('max_concurrent_projects', event.target.value)} /></Field>
    </section>{children}
  </div>

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
        <div className="block">
          <span className="text-xs text-ash block mb-1">{t('adminUi.defaultModel')}</span>
          <ModelPicker key={`${tenantId}:${catalogRevision}`} value={form.default_model} onChange={val => onFieldChange('default_model', val)} tenantId={tenantId} />
        </div>
        <label className="block"><span className="text-xs text-ash">{t('adminUi.maxConcurrentProjects')}</span><input type="number" min="1" value={form.max_concurrent_projects} onChange={e => onFieldChange('max_concurrent_projects', e.target.value)} className="w-full bg-paper border border-hairline rounded px-2 py-1.5 text-sm mt-1" /></label>
      </div>
      <TenantLlmGateway tenantId={tenantId} onCatalogChange={() => setCatalogRevision(value => value + 1)} />
      <AssistantModelField key={`assistant:${catalogRevision}`} tenantId={tenantId} value={form.assistant_model} enabled={form.assistant_enabled} onEnabledChange={value => onFieldChange('assistant_enabled', value)} onChange={value => onFieldChange('assistant_model', value)} />
      {children}
      <div className="flex justify-end items-center gap-3">
        {saveDisabled && (
          <span className="text-xs text-danger">{t('adminUi.fixInvalidPluginConfigurationBeforeSaving')}</span>
        )}
        <button onClick={onSave} disabled={saving || saveDisabled} className="px-3 py-1.5 text-xs bg-action text-action-fg hover:bg-action-hover rounded flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed">
          <Save className="w-3.5 h-3.5" /> {saving ? t('adminUi.saving') : t('adminUi.saveSettings')}
        </button>
      </div>
    </div>
  )
}
