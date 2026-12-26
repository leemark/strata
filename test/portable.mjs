import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'

const html = await readFile(process.argv[2] || 'Strata.html')
const server = createServer((_, res) =>
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
)
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + '/Strata.html'
const errors = []
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
try {
  const tab = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  tab.on('pageerror', error => errors.push(error.message))
  await tab.route('**/*', route => {
    if (route.request().url() === base) return route.continue()
    errors.push('Network request ' + route.request().url().slice(0, 100))
    return route.abort()
  })
  await tab.goto(base, { waitUntil: 'networkidle' })
  await tab.context().setOffline(true)
  const click = label => tab.getByRole('button', { name: label, exact: true }).click()
  assert.equal(await tab.locator('.piano-key').count(), 37)
  assert.ok(await tab.locator('.brand img').evaluate(el => el.naturalWidth > 0))
  const fonts = await tab.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts]
      .filter(f => f.status === 'loaded')
      .map(f => f.family)
      .sort()
  })
  assert.deepEqual(fonts, ['Inter', 'Plex', 'Space'])
  await click('Presets')
  await click('Pad')
  assert.equal(await tab.locator('.preset-option').count(), 20)
  await click('Preview String Tide')
  await tab.waitForFunction(
    () => parseFloat(document.querySelector('.meter-main .meter-fill')?.style.height) > 0
  )
  await click('Load String Tide')
  await click('Done')
  await click('Oscillator texture')
  assert.equal(
    await tab.getByRole('button', { name: 'Strings', exact: true }).getAttribute('aria-pressed'),
    'true'
  )
  await tab.keyboard.press('Escape')
  await click('Layers')
  await tab.getByLabel('Sound B', { exact: true }).selectOption('cathedral')
  await click('Preview layers')
  const blend = tab.getByRole('slider', { name: 'Pad blend', exact: true })
  await blend.press('End')
  assert.equal(await blend.inputValue(), '100')
  await blend.press('ArrowLeft')
  assert.equal(await blend.inputValue(), '99')
  await click('Stop layer preview')
  await click('Edit sound B')
  await click('Bypass sound B')
  assert.ok(await blend.isDisabled())
  await click('Enable sound B')
  assert.equal(await blend.inputValue(), '99')
  await click('Soundscapes')
  for (const scene of [
    'Morning Forest',
    'Alpine Wind',
    'Campfire',
    'Night Chorus',
    'Ocean Tide',
    'Soft Rain',
  ])
    await click('Enable ' + scene)
  await click('Play (Space)')
  await tab.getByRole('button', { name: 'Pause (Space)' }).waitFor()
  await click('Mixer')
  await tab.waitForFunction(
    () =>
      [...document.querySelectorAll('.mix-strip')].filter(
        n =>
          n.textContent.includes('Soundscape') &&
          parseFloat(n.querySelector('.meter-fill')?.style.height) > 0
      ).length === 6
  )
  await click('Stop and rewind')
  await click('Edit Soft Rain effects')
  await click('Effect presets')
  await click('Small room')
  assert.equal(
    await tab.getByRole('slider', { name: 'Soft Rain reverb' }).getAttribute('aria-valuenow'),
    '29'
  )
  await click('Close effects rack')
  await click('Session')
  await click('Launch scene 1 · First Light')
  await tab.locator('[data-slot="0-0"][data-state="playing"]').waitFor()
  await click('Stop and rewind')
  await click('Export')
  const saving = tab.waitForEvent('download', { timeout: 90000 })
  await click('Download WAV')
  const download = await saving
  const pcm = await readFile(await download.path())
  assert.equal(pcm.toString('ascii', 0, 4), 'RIFF')
  assert.equal(pcm.readUInt32LE(40), pcm.length - 44)
  assert.deepEqual(errors, [])
  console.log(
    '✓ Embedded app, icon, fonts, playable pad presets, all six audible layers, Session, mixer effects and WAV export work without network access.'
  )
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}
