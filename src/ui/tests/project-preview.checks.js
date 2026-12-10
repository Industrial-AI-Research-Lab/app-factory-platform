import { contrastRatio } from '../src/theme/contrast.js'

const transparentApp = '<!doctype html><meta name="color-scheme" content="light dark"><p id="preview-copy">Preview content</p>'

function rgbAsHex(color) {
  return '#' + color.match(/\d+/g).slice(0, 3).map(channel => Number(channel).toString(16).padStart(2, '0')).join('')
}

export async function verifyPreviewPalettes(frame, surfaces, { waitFor, assert }) {
  const deviceTheme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  const sample = document.createElement('span')
  sample.style.colorScheme = deviceTheme
  sample.style.backgroundColor = 'Canvas'
  document.body.append(sample)
  const canvas = getComputedStyle(sample).backgroundColor
  sample.remove()

  frame.srcdoc = transparentApp
  await waitFor(() => frame.contentDocument?.getElementById('preview-copy'), 'The preview document did not load')
  const preview = frame.contentDocument
  const copy = preview.getElementById('preview-copy')

  for (const [appearance, surface] of Object.entries(surfaces)) {
    document.getElementById(`choose-${appearance}`).click()
    await waitFor(() => document.documentElement.dataset.theme === appearance, `The document did not switch to ${appearance}`)
    assert(frame.isConnected, 'The appearance change reopened the deployed app')
    assert(frame.contentDocument === preview, 'The appearance change reloaded the deployed app')
    const embedded = frame.contentWindow.getComputedStyle(copy)
    const frameStyle = getComputedStyle(frame)
    assert(frameStyle.colorScheme === deviceTheme, 'The preview did not keep the device color scheme')
    assert(frame.contentWindow.matchMedia(`(prefers-color-scheme: ${deviceTheme})`).matches, 'The preview document did not receive the device scheme')
    const shell = getComputedStyle(frame.parentElement).backgroundColor
    assert(rgbAsHex(shell) === surface, 'The preview shell did not follow the platform appearance')
    assert(frameStyle.backgroundColor === canvas, 'The preview background did not match the device canvas')
    const contrast = contrastRatio(rgbAsHex(embedded.color), rgbAsHex(frameStyle.backgroundColor))
    assert(contrast >= 4.5, `Preview text contrast is ${contrast.toFixed(2)}:1 for a ${deviceTheme} device and the ${appearance} palette`)
  }
}
