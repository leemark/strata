import { chromium } from 'playwright-core'
import { mkdir, stat, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const dir = process.env.BOUNCE_DIR || 'test-results/bounces'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1280, height: 800 } })
page.on('console', msg => {
  if (msg.type() !== 'debug') console.log(msg.type(), msg.text().slice(0, 240))
})
page.on('pageerror', e => console.error(e))
page.setDefaultTimeout(17000)
const btn = name => page.getByRole('button', { name, exact: true })
const click = name => btn(name).click()
async function save(name, file) {
  const time = Date.now()
  const event = page.waitForEvent('download', { timeout: 100000 })
  await click(name)
  const dl = await event
  assert.equal(await dl.failure(), null)
  await dl.saveAs(dir + '/' + file)
  console.log(
    dl.suggestedFilename(),
    (await stat(dir + '/' + file)).size + ' bytes',
    Date.now() - time + ' ms'
  )
}
async function checkAudio(file, rate) {
  const pcm = await readFile(dir + '/' + file)
  assert.equal(pcm.toString('ascii', 0, 4), 'RIFF')
  assert.equal(pcm.toString('ascii', 8, 12), 'WAVE')
  assert.equal(pcm.readUInt16LE(22), 2)
  assert.equal(pcm.readUInt32LE(24), rate)
  assert.equal(pcm.readUInt16LE(34), 16)
  assert.equal(pcm.readUInt32LE(40), pcm.length - 44)
  const peaks = [0, 0]
  for (let i = 44; i < pcm.length; i += 4)
    for (let c = 0; c < 2; c++) {
      peaks[c] = Math.max(peaks[c], Math.abs(pcm.readInt16LE(i + c * 2)))
    }
  assert.ok(
    peaks.every(v => v > 500 && v < 32767),
    file + ' must be audible on both channels without clipping'
  )
  return (pcm.length - 44) / 4 / rate
}
try {
  await page.goto(process.env.APP_URL || 'http://127.0.0.1:3000/', { waitUntil: 'networkidle' })
  await click('Export')
  await save('Download WAV', 'starter.wav')
  await click('Export')
  await page.getByRole('button', { name: /MIDI Note data/ }).click()
  await save('Download MIDI', 'starter.mid')
  await click('Export')
  await page.getByRole('button', { name: /Project Editable session/ }).click()
  await save('Download project', 'starter.strata.json')
  const session = JSON.parse(await readFile(dir + '/starter.strata.json', 'utf-8'))
  assert.equal(session.tracks.length, 4)
  await click('Soundscapes')
  await click('Enable Morning Forest')
  await click('Enable Soft Rain')
  await click('Mixer')
  await click('Solo Soft Rain')
  await click('Export')
  await page.getByRole('switch', { name: 'Include release and effects tail' }).click()
  await page.getByLabel('Sample rate').selectOption('48000')
  await save('Download WAV', 'solo-rain.wav')
  await click('Unsolo Soft Rain')
  await click('Export')
  await save('Download WAV', 'blend.wav')
  const starter = await checkAudio('starter.wav', 44100)
  const solo = await checkAudio('solo-rain.wav', 48000)
  const mix = await checkAudio('blend.wav', 44100)
  assert.equal(starter, mix)
  assert.ok(Math.abs(solo - (60 / session.bpm) * session.bars * 4) < 1 / 48000)
  assert.ok(starter > solo, 'Release and effects tail must be present')
  const midi = await readFile(dir + '/starter.mid')
  assert.equal(midi.toString('ascii', 0, 4), 'MThd')
  assert.equal(midi.readUInt16BE(10), session.tracks.length + 1)
  console.log('✓ Audible stereo WAVs, requested sample rates, tails and MIDI file structure')
} catch (error) {
  console.error('FAIL', error.message, await page.locator('body').innerText())
  process.exitCode = 1
} finally {
  await browser.close()
}
