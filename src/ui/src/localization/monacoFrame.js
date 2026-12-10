import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker'
import CssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker'
import HtmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker'
import TypescriptWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker'
import { codePalette } from '../theme/codePalette'
import { defineCodeEditorTheme } from '../theme/codeEditorTheme'
import { installJsonDiagnostics } from './monacoJsonDiagnostics'

const locale = new URLSearchParams(location.search).get('locale')
const messages = {
  ru: () => import('monaco-editor/esm/nls.messages.ru.js'),
  'zh-Hans': () => import('monaco-editor/esm/nls.messages.zh-cn.js'),
}

document.documentElement.lang = Object.hasOwn(messages, locale) ? locale : 'en'
document.documentElement.style.backgroundColor = codePalette['code-ground']
globalThis.MonacoEnvironment = {
  getWorker(_, language) {
    switch (language) {
      case 'json': return new JsonWorker()
      case 'css': case 'scss': case 'less': return new CssWorker()
      case 'html': case 'handlebars': case 'razor': return new HtmlWorker()
      case 'javascript': case 'typescript': return new TypescriptWorker()
      default: return new EditorWorker()
    }
  },
}

// Monaco resolves some strings while loading its modules. Each frame loads
// the requested resources before evaluating the editor and owns its globals.
globalThis.monacoReady = Promise.resolve(Object.hasOwn(messages, locale) && messages[locale]())
  .then(() => import('monaco-editor'))
  .then(monaco => {
    defineCodeEditorTheme(monaco)
    const observeJsonDiagnostics = installJsonDiagnostics(monaco, document.documentElement.lang)
    globalThis.monaco = monaco
    return { monaco, observeJsonDiagnostics }
  })
