import './configureMonacoJsonLanguage'
import { ClientCapabilities, getLanguageService, TextDocument } from 'vscode-json-languageservice'
import { URI, Utils } from 'vscode-uri'

let service
let options

self.onmessage = async ({ data }) => {
  if (data.options) {
    options = data.options
    service = getLanguageService({
      clientCapabilities: ClientCapabilities.LATEST,
      schemaRequestService: options.enableSchemaRequest ? async url => (await fetch(url)).text() : undefined,
      workspaceContext: {
        resolveRelativePath: (relativePath, resource) => Utils.resolvePath(Utils.dirname(URI.parse(resource)), relativePath).toString(),
      },
    })
    service.configure(options)
    return
  }

  const { id, uri, version, text } = data
  try {
    const document = TextDocument.create(uri, 'json', version, text)
    const diagnostics = await service.doValidation(document, service.parseJSONDocument(document), options)
    self.postMessage({ id, diagnostics })
  } catch (error) {
    self.postMessage({ id, error: error.message })
  }
}
