import { MAP_SETTINGS, issuesForField } from '../../utils/workflow_validation'
import { ContractKeyField, FieldErrors, FieldLabel, PhaseLabelField, TextFields } from './panelFields'

const TEXT_FIELDS = [
  {
    key: 'items_from',
    label: 'Items From',
    placeholder: 'e.g. web_snapshot.snapshot.source_ids',
    hint: 'Dotted path to the list in context. Each item (or batch) becomes one agent task.',
  },
  {
    key: 'item_key',
    label: 'Item Key',
    placeholder: 'e.g. source_id',
    hint: 'Field of a dict item that names it in run progress. Short id strings and numbers name themselves; anything else is named by its position.',
  },
  {
    key: 'task_type',
    label: 'Task Type',
    placeholder: 'Defaults to the node id',
    hint: 'A short machine name stamped on every item task and shown in logs. Empty = the node id is used.',
  },
  {
    key: 'binding',
    label: 'Binding',
    placeholder: 'e.g. news_broad_card',
    hint: 'Optional task type whose bindings pick the items and merge the answers into the value this node writes.',
  },
]

const NUMBER_FIELDS = [
  { key: 'batch_size', label: 'Batch Size', hint: 'Items per task.' },
  { key: 'concurrency', label: 'Concurrency', hint: 'Tasks running at once.' },
  {
    key: 'max_item_attempts',
    label: 'Attempts Per Item',
    hint: 'Only an item that fails its checks or its agent is tried again.',
  },
].map((field) => {
  const { low, high, fallback } = MAP_SETTINGS[field.key]
  return { ...field, type: 'number', min: low, max: high, placeholder: String(fallback) }
})

const ITEM_CHECKS_HINT =
  'Checks on each item answer, like a validator\'s. Array of {key, kind: "json_schema"|"value_relation", …}; key is "item" (the answer) or "item.<path>", and "map_item" names the input item. A failing item is retried with the failure as feedback.'

export default function MapNodeFields({ form, onChange, disabled, validationIssues = [], itemChecksEditor }) {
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
      <div className="grid grid-cols-3 gap-2">
        <TextFields
          fields={NUMBER_FIELDS}
          form={form}
          onChange={onChange}
          disabled={disabled}
          issues={validationIssues}
        />
      </div>
      <ContractKeyField
        label="Writes"
        hint="The one context key that receives the collected item answers."
        values={form.writes}
        onChange={(values) => onChange('writes', values)}
        placeholder="The one key that receives the collected outputs"
        disabled={disabled}
        issues={issuesForField(validationIssues, 'writes')}
      />
      <div>
        <FieldLabel text="Item Checks" hint={ITEM_CHECKS_HINT} />
        {itemChecksEditor}
        <FieldErrors issues={issuesForField(validationIssues, 'item_checks')} />
      </div>
    </>
  )
}
