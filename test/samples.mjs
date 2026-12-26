import { chromium } from 'playwright-core'
import { readFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
const base = process.env.APP_URL || 'http://127.0.0.1:3000/'
const folder = resolve(process.env.TEST_DIR || 'test-results')
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
const errors = []
async function open() {
  const tab = await browser.newPage({ viewport: { width: 1280, height: 768 }, acceptDownloads: true })
  tab.setDefaultTimeout(12000)
  tab.on('pageerror', e => {
    errors.push(e.message)
    console.error(e.message)
  })
  tab.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 160))
  })
  await tab.goto(base, { waitUntil: 'networkidle' })
  return tab
}
let page = await open()
const btn = name => page.getByRole('button', { name, exact: true })
const click = name => btn(name).click()
const info = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem('strata:p:' + localStorage.getItem('strata:current:v1')))
  )
const save = async () => {
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(100)
  return info()
}
const download = async (label, file) => {
  const pending = page.waitForEvent('download', { timeout: 45000 })
  await click(label)
  const d = await pending
  await d.saveAs(folder + '/' + file)
}
try {
  await click('Soundscapes')
  const f = process.env.SAMPLE || 'public/sounds/forest.mp3'
  const chooser = page.waitForEvent('filechooser')
  await click('Import audio')
  await (await chooser).setFiles(f)
  await page.getByLabel('Layer name').fill('Kitchen window')
  await page.getByRole('slider', { name: 'Loop start' }).press('ArrowRight')
  await page.getByRole('switch', { name: 'Reverse' }).click()
  await click('Preview')
  await page.locator('.trim-head').waitFor()
  await page.screenshot({ path: folder + '/sample-dialog.png' })
  await click('Stop')
  await click('Add layer')
  await btn('Disable Kitchen window').waitFor()
  const added = (await save()).layers.find(l => l.sample)
  assert.equal(added.sample.name, 'Kitchen window')
  assert.equal(added.sample.reverse, true)
  assert.ok(added.sample.start > 0)
  await page.reload({ waitUntil: 'networkidle' })
  await click('Soundscapes')
  await click('Preview layers')
  await page.getByText('Auditioning layers', { exact: true }).waitFor()
  await click('Mixer')
  await click('Solo Kitchen window')
  await click('Export')
  await page.getByRole('button', { name: /Project Editable/ }).click()
  await download('Download project', 'sample.strata.json')
  const copy = JSON.parse(await readFile(folder + '/sample.strata.json', 'utf-8'))
  const track = copy.layers.find(l => l.sample)
  assert.deepEqual(Buffer.from(copy.originals[track.id], 'base64'), await readFile(f))
  await page.close()
  page = await open()
  const openFile = page.waitForEvent('filechooser')
  await click('Project menu')
  await click('Import project')
  await (await openFile).setFiles(folder + '/sample.strata.json')
  await page.getByRole('status').filter({ hasText: 'Opened' }).waitFor()
  const restored = (await info()).layers.find(l => l.sample)
  assert.ok(restored.id !== track.id)
  assert.equal(restored.sample.name, track.sample.name)
  await click('Export')
  await download('Download WAV', 'sample.wav')
  const wave = await readFile(folder + '/sample.wav')
  let peak = 0
  for (let i = 44; i < wave.length; i += 2) peak = Math.max(peak, Math.abs(wave.readInt16LE(i)))
  assert.ok(peak > 600 && peak < 32767, 'Audible solo export without clipping')
  await click('Soundscapes')
  await click('Edit Kitchen window')
  await click('Remove')
  assert.equal((await save()).layers.length, 6)
  await page.keyboard.press('Control+z')
  assert.equal((await save()).layers.length, 7)
  assert.deepEqual(errors, [])
  console.log(
    '✓ Local audio import, trim, preview, reverse, reload, project portability, solo export and removal / undo'
  )
} catch (e) {
  console.error(e.message, e.stack?.split('\n').slice(1, 5), errors)
  await page.screenshot({ path: folder + '/sample-failure.png', fullPage: true })
  process.exitCode = 1
} finally {
  await browser.close()
}
