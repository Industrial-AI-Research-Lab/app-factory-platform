import { PRODUCT_NAME } from '../../utils/brand'
import { issuesForField } from '../../utils/workflow_validation'
import { ContractKeyField, PhaseLabelField, TextFields } from './panelFields'

const TEXT_FIELDS = [
  {
    key: 'operation',
    label: 'Operation',
    placeholder: 'e.g. snapshot_web_sources',
    hint: `The MCP operation ${PRODUCT_NAME} calls. No agent runs here.`,
  },
  {
    key: 'server',
    label: 'Server',
    placeholder: 'e.g. domain_research',
    hint: 'The MCP server whose enabled tool provides the operation.',
  },
  {
    key: 'binding',
    label: 'Binding',
    placeholder: 'e.g. news_broad_snapshot',
    hint: 'Task type whose bindings fill every argument and the saved result.',
  },
]

export default function ToolNodeFields({ form, onChange, disabled, validationIssues = [] }) {
  return (
    <>
      <PhaseLabelField form={form} onChange={onChange} disabled={disabled} issues={validationIssues} />
      <TextFields
        fields={TEXT_FIELDS}
        form={form}
        onChange={onChange}
        disabled={disabled}
        issues={validationIssues}
      />
      <ContractKeyField
        label="Reads"
        hint="Context keys the bindings read."
        values={form.reads}
        onChange={(values) => onChange('reads', values)}
        placeholder="Add context keys"
        disabled={disabled}
        issues={issuesForField(validationIssues, 'reads')}
      />
      <ContractKeyField
        label="Writes"
        hint="The one context key that receives the result."
        values={form.writes}
        onChange={(values) => onChange('writes', values)}
        placeholder="The one key that receives the result"
        disabled={disabled}
        issues={issuesForField(validationIssues, 'writes')}
      />
    </>
  )
}
