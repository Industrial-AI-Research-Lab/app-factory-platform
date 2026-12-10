import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Badge, Button, EmptyState, Field, Input, LoadingState, PasswordInput, Select, Sheet } from '../ui'
import { useTenantLlmConnection } from '../../hooks/useTenantLlmConnection'
import { maskBrand } from '../../utils/brand'
import { connectionPayload } from './tenantLlmConnection'
import { useTranslation } from '../../localization/useTranslation'
import { useLocaleFormat } from '../../localization/useLocaleFormat'

const TYPES = { bifrost: 'Bifrost', litellm: 'LiteLLM', openai: 'OpenAI', openrouter: 'OpenRouter' }
const STATUS = {
  idle: ['neutral', 'adminUi.catalogIdle'],
  syncing: ['info', 'adminUi.catalogSyncing'],
  ready: ['success', 'adminUi.catalogReady'],
  error: ['danger', 'adminUi.catalogSyncError'],
}

export default function TenantLlmGateway(props) {
  return <Gateway key={props.tenantId} {...props} />
}

function Gateway({ tenantId, onCatalogChange, inline = false, onBusyChange, onEditingChange }) {
  const t = useTranslation()
  const { formatDate } = useLocaleFormat()
  const gateway = useTenantLlmConnection(tenantId, onCatalogChange)
  const { connection, loading, busy, error, issue, notice, conflict } = gateway
  const [draft, setDraft] = useState(null)
  const [original, setOriginal] = useState(null)
  const [errors, setErrors] = useState({})
  useEffect(() => { onBusyChange?.(busy) }, [busy, onBusyChange])
  useEffect(() => { onEditingChange?.(!!draft) }, [draft, onEditingChange])
  const syncing = connection?.catalog_status === 'syncing'
  const [tone, status] = Object.hasOwn(STATUS, connection?.catalog_status) ? STATUS[connection.catalog_status] : ['neutral', 'adminUi.catalogUnknown']
  const payload = draft ? connectionPayload(draft, original) : null
  const edit = () => {
    setOriginal(connection)
    setDraft({ type: connection?.type || 'bifrost', base_url: connection?.base_url || '', api_key: '' })
    setErrors({})
  }
  const close = () => { if (!busy) { setDraft(null); setErrors({}) } }
  const update = (field, value) => setDraft(previous => ({ ...previous, [field]: value }))
  const save = async () => {
    const nextErrors = {}
    const needsUrl = ['bifrost', 'litellm'].includes(draft.type)
    const retainsHiddenUrl = original?.type === 'bifrost' && !original.base_url && draft.type === 'bifrost' && !draft.base_url.trim()
    if (needsUrl && !draft.base_url.trim() && !retainsHiddenUrl) nextErrors.base_url = 'adminUi.enterGatewayUrl'
    if (draft.base_url.trim()) {
      try {
        const url = new URL(draft.base_url.trim())
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error()
      } catch { nextErrors.base_url = 'adminUi.gatewayUrlNoCredentials' }
    }
    if (!connection && !draft.api_key.trim()) nextErrors.api_key = 'adminUi.enterApiKey'
    if (draft.api_key.includes('***') || draft.api_key.includes('•••')) nextErrors.api_key = 'adminUi.enterUnmaskedKey'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length || !payload) return
    if (await gateway.save(payload, original)) setDraft(null)
  }

  const editor = draft && <fieldset disabled={busy} className="space-y-5">
    <Field label={inline ? t('adminUi.provider') : t('adminUi.type')}><Select name="gateway_type" value={draft.type} onChange={event => update('type', event.target.value)}>{Object.entries(TYPES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</Select></Field>
    <Field label="URL" error={errors.base_url && t(errors.base_url)} helper={connection && !connection.base_url ? t('adminUi.retainGatewayUrl') : t('adminUi.gatewayUrlHelper')}><Input name="gateway_url" value={draft.base_url} maxLength={2048} onChange={event => update('base_url', event.target.value)} placeholder="https://gateway.example.com/v1" /></Field>
    <Field label={t(inline || connection ? 'adminUi.newGatewayApiKey' : 'adminUi.gatewayApiKey')} error={errors.api_key && t(errors.api_key)} helper={inline || connection ? t('adminUi.retainGatewayKey') : t('adminUi.gatewayKeyHelper')}><PasswordInput name="gateway_key" value={draft.api_key} maxLength={4096} autoComplete="new-password" onChange={event => update('api_key', event.target.value)} /></Field>
  </fieldset>

  return (
    <section aria-label={t('adminUi.llmGateway')} className="border-t border-hairline pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={inline ? 'text-sm font-medium text-ink' : 'text-base font-medium text-ink'}>{t('adminUi.llmGateway')}</h2>
        {connection && <Badge tone={connection.catalog_stale ? 'warning' : tone}>{t(connection.catalog_stale ? 'adminUi.catalogStale' : status)}</Badge>}
      </div>
      {!inline && <p className="mt-1 text-sm text-ash">{t('adminUi.connectTheGatewayYourTenantUsesTo')}</p>}
      {error && <div role="alert" className="mt-3 space-y-2 text-sm text-danger">
        <p className="break-words">{maskBrand(error)}</p>
        <Button variant="secondary" size="sm" onClick={() => { setDraft(null); gateway.load() }} disabled={busy}>{inline ? t('adminUi.reloadTenantSettings') : t('adminUi.reloadGatewaySettings')}</Button>
      </div>}
      {notice && <p role="status" className="mt-3 text-sm text-ink">{notice}</p>}
      {loading ? <LoadingState label={t('adminUi.loadingGateway')} /> : issue ? <p role="alert" className="mt-3 text-sm text-warning">{issue}</p> : connection ? <>
        {inline ? !draft && <div className="mt-4 space-y-4">
          <Field label={t('adminUi.provider')} size="sm"><Input readOnly value={TYPES[connection.type] || connection.type} /></Field>
          <Field label={t('adminUi.providerApiKey')} size="sm"><Input readOnly value={connection.api_key_masked || (connection.api_key_configured ? t('adminUi.configured') : t('adminUi.notConfigured'))} /></Field>
          <Field label="URL" size="sm"><Input readOnly value={connection.base_url || t('adminUi.notProvided')} /></Field>
        </div> : <dl className="mt-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-[140px_minmax(0,1fr)]">
          <dt className="text-ash">{t('adminUi.type')}</dt><dd>{TYPES[connection.type] || connection.type}</dd>
          <dt className="text-ash">URL</dt><dd className="break-all">{connection.base_url || t('adminUi.notProvided')}</dd>
          <dt className="text-ash">{t('adminUi.gatewayApiKey')}</dt><dd>{connection.api_key_masked || (connection.api_key_configured ? t('adminUi.configured') : t('adminUi.notConfigured'))}</dd>
          <dt className="text-ash">{t('adminUi.lastSynchronized')}</dt><dd>{formatDate(connection.catalog_updated_at) || t('adminUi.notAvailable')}</dd>
        </dl>}
        {inline && <p className="mt-3 text-xs text-ash">{t('adminUi.lastCatalogSync')} {formatDate(connection.catalog_updated_at) || t('adminUi.noCatalogData')}</p>}
        {connection.catalog_error && <p role="alert" className="mt-3 break-words text-sm text-danger">{maskBrand(connection.catalog_error)}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {!draft && <Button variant="secondary" size="sm" onClick={edit} disabled={busy || conflict}>{t('adminUi.editGateway')}</Button>}
          <Button variant="secondary" size="sm" onClick={gateway.refresh} disabled={busy || syncing || conflict || !!draft}><RefreshCw aria-hidden="true" />{t(busy ? 'adminUi.pleaseWait' : 'adminUi.refreshModelCatalog')}</Button>
        </div>
      </> : !error && !(inline && draft) && <EmptyState title={t('adminUi.noGatewayLabel')} description={t('adminUi.addGatewayUrlLabel')} action={<Button onClick={edit} disabled={!tenantId}>{t('adminUi.setUpGateway')}</Button>} />}
      {inline ? draft && <div className="mt-4 space-y-4">{editor}<div className="flex justify-end gap-2"><Button variant="secondary" size="sm" disabled={busy} onClick={close}>{t('adminUi.cancelTenantAction')}</Button><Button size="sm" disabled={busy || !payload || conflict} onClick={save}>{busy ? t('adminUi.savingOrganization') : t('adminUi.saveGateway')}</Button></div></div> : <Sheet open={!!draft} onClose={close} title={connection ? t('adminUi.editLlmGateway') : t('adminUi.setUpLlmGateway')} description={t('adminUi.yourTenantUsesOneGatewayTheCatalog')} error={error ? maskBrand(error) : null} onSubmit={save}
        actions={<><Button variant="secondary" onClick={close} disabled={busy}>{t('adminUi.cancel')}</Button><Button type="submit" disabled={busy || !payload || conflict}>{busy ? t('adminUi.mcpServerSettingsModal.saving') : t('adminUi.save')}</Button></>}>
        {editor}
      </Sheet>}
    </section>
  )
}
