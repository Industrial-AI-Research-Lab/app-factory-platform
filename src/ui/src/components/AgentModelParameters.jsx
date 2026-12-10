import { useEffect, useState } from 'react'
import ModelPicker from './ModelPicker'
import { apiJson } from '../utils_api'
import { useTranslation } from '../localization/useTranslation.js'
import { useLocaleFormat } from '../localization/useLocaleFormat.js'
import { useErrorMessage } from '../localization/useErrorMessage.js'
import { maskBrand } from '../utils/brand'
import {
  getAgentModelChangeFields,
  getReasoningControlMode,
  getReasoningEffortOptions,
  getTemperatureControlState,
} from '../pages/agentConfigurationState'

const Field = ({ label, children }) => (
  <label className="block">
    <span className="block text-xs text-ash mb-1">{label}</span>
    {children}
  </label>
)

const modelConfigPath = (model) => String(model)
  .split('/')
  .map(encodeURIComponent)
  .join('/')

export default function AgentModelParameters({ agent, agentKey, onChange, onChangeMany }) {
  const t = useTranslation()
  const { formatNumber } = useLocaleFormat()
  const errorMessage = useErrorMessage()
  const [config, setConfig] = useState(null)
  const [requestError, setRequestError] = useState(null)
  const error = requestError?.message

  useEffect(() => {
    const controller = new AbortController()
    setConfig(null)
    setRequestError(null)
    if (!agent.model) return () => controller.abort()

    apiJson('/settings/model-config/' + modelConfigPath(agent.model), {
      signal: controller.signal,
    })
      .then((nextConfig) => {
        if (controller.signal.aborted) return
        setConfig(nextConfig)
      })
      .catch((failure) => {
        if (!controller.signal.aborted && failure.name !== 'AbortError') setRequestError(failure)
      })

    return () => controller.abort()
  }, [agent.model])

  const temperature = config?.temperature
  const forcedTemperature = temperature?.forced
  const minTemperature = temperature?.min ?? 0
  const maxTemperature = temperature?.max ?? 2
  const temperatureControl = getTemperatureControlState(
    temperature,
    agent.temperature,
  )
  const reasoning = config?.reasoning
  const controlMode = getReasoningControlMode(reasoning)
  const reasoningEfforts = getReasoningEffortOptions(reasoning)
  const selectedEffort = agent.reasoning_effort || ''
  const selectedEffortIsUnsupported = Boolean(
    selectedEffort && !reasoningEfforts.includes(selectedEffort),
  )
  const showReasoning = controlMode !== 'hidden' || Boolean(selectedEffort)
  const useEffortSelect = controlMode === 'effort-select' || controlMode === 'hidden'
  const defaultEffortLabel = reasoning?.default_effort
    ? t('models.defaultEffort', { effort: t(`models.effortValue.${reasoning.default_effort}`, { defaultValue: reasoning.default_effort }) })
    : t('models.useModelDefault')
  return (
    <>
      <Field label={t('models.model')}>
        <ModelPicker
          value={agent.model}
          onChange={(value) => {
            const fields = getAgentModelChangeFields(value)
            if (onChangeMany) onChangeMany(agentKey, fields)
            else {
              onChange(agentKey, 'model', fields.model)
              onChange(agentKey, 'temperature', fields.temperature)
            }
          }}
        />
      </Field>
      <Field label={t('models.temperature', { value: formatNumber(agent.temperature) || t('models.defaultValue') })}>
        <input
          type="range"
          min={forcedTemperature ?? minTemperature}
          max={forcedTemperature ?? maxTemperature}
          step="0.1"
          value={temperatureControl.displayValue}
          disabled={temperatureControl.disabled}
          onChange={(event) => onChange(agentKey, 'temperature', Number(event.target.value))}
          className="w-full accent-ink disabled:opacity-50"
        />
        {forcedTemperature != null && (
          <span className="text-xs text-ash">
            {t('models.forcedTemperature', { value: formatNumber(forcedTemperature) })}
          </span>
        )}
        {temperatureControl.forcedMismatch && (
          <button
            type="button"
            onClick={() => onChange(agentKey, 'temperature', Number(forcedTemperature))}
            className="block text-xs text-info hover:text-info/80"
          >
            {t('models.useForced')}
          </button>
        )}
        {temperature?.supported === false && (
          <span className="text-xs text-ash">
            {t('models.customTemperatureUnavailable')}
          </span>
        )}
        {temperatureControl.unsupportedValue && (
          <button
            type="button"
            onClick={() => onChange(agentKey, 'temperature', null)}
            className="block text-xs text-info hover:text-info/80"
          >
            {t('models.useModelDefault')}
          </button>
        )}
      </Field>
      {showReasoning && (
        <Field label={t('models.effort')}>
          {useEffortSelect ? (
            <>
              <select
                value={selectedEffort}
                onChange={(event) => onChange(agentKey, 'reasoning_effort', event.target.value || null)}
                disabled={!config}
                className="w-full bg-paper border border-control-line rounded px-2 py-1.5 text-sm"
              >
                <option value="">{defaultEffortLabel}</option>
                {selectedEffortIsUnsupported && (
                  <option value={selectedEffort} disabled>
                    {t('models.effortUnavailable', { effort: t(`models.effortValue.${selectedEffort}`, { defaultValue: selectedEffort }) })}
                  </option>
                )}
                {reasoningEfforts.map((effort) => (
                  <option key={effort} value={effort}>{t(`models.effortValue.${effort}`, { defaultValue: effort })}</option>
                ))}
              </select>
              {reasoning?.mandatory && (
                <span className="text-xs text-ash">
                  {t('models.reasoningRequired')}
                </span>
              )}
            </>
          ) : (
            <>
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={Boolean(selectedEffort)}
                  disabled={!config}
                  onChange={(event) => onChange(
                    agentKey,
                    'reasoning_effort',
                    event.target.checked ? (reasoning?.default_effort || 'medium') : null,
                  )}
                  className="accent-ink"
                />
                {t('models.enableReasoning')}
              </label>
              <span className="text-xs text-ash">
                {t('models.reasoningUsesDefault')}
              </span>
            </>
          )}
        </Field>
      )}
      {requestError && <div role="alert" className="col-span-full text-xs text-danger">
        <p>{errorMessage(requestError, 'errors.modelConfigUnavailable')}</p>
        {error && <details><summary>{t('common.technicalDetails')}</summary><p>{maskBrand(error)}</p></details>}
      </div>}
    </>
  )
}
