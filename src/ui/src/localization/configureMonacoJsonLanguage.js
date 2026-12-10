import { config } from '@vscode/l10n'

const bundles = import.meta.glob('../monacoJsonMessages/*.json', { eager: true, import: 'default' })
const contents = bundles[`../monacoJsonMessages/${self.name}.json`]
if (contents) config({ contents })
