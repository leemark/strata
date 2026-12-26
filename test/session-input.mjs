import { chromium } from 'playwright-core'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { writeWav } from '../src/files.ts'
import { virtualMidi } from './virtual-midi.mjs'

const dir = resolve(process.env.TEST_DIR || 'test-results/session-audio')
await mkdir(dir, { recursive: true })
const rate = 48000
const tone = Float32Array.from(
  { length: rate * 3 },
  (_, i) => 0.2 * Math.sin((i * 2 * Math.PI * 400) / rate)
)
const wav = Buffer.from(
  writeWav({ length: tone.length, numberOfChannels: 1, sampleRate: rate, getChannelData: () => tone })
)
await writeFile(dir + '/signal.wav', wav)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: [
    '--disable-dev-shm-usage',
    '--no-sandbox',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture=' + dir + '/signal.wav',
  ],
})
const base = process.env.APP_URL || 'http://127.0.0.1:3000/'
const errors = []
async function open() {
  const page = await browser.newPage({ viewport: { width: 1320, height: 820 }, acceptDownloads: true })
  page.setDefaultTimeout(18000)
  page.on('pageerror', e => {
    errors.push(e.message)
    console.error(e)
  })
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  await page.addInitScript(virtualMidi)
  await page.addInitScript(() => {
    const laboratory = (window.lab = { requests: [], tracks: [], peak: 0, deny: false, loops: [] })
    const devices = navigator.mediaDevices
    const open = devices.getUserMedia.bind(devices)
    devices.getUserMedia = async opts => {
      laboratory.requests.push(opts)
      if (laboratory.deny) throw new DOMException('Denied', 'NotAllowedError')
      const stream = await open(opts)
      laboratory.tracks.push(...stream.getTracks())
      return stream
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.loop && this.context instanceof AudioContext)
        lab.loops.push({
          duration: this.buffer.duration,
          rate: this.playbackRate.value,
          at: this.context.currentTime,
          scheduled: args[0],
          offset: args[1],
        })
      return start.apply(this, args)
    }
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      const result = connect.apply(this, args)
      if (this.context instanceof AudioContext && args[0] === this.context.destination) {
        const meter = this.context.createAnalyser()
        connect.call(this, meter)
        const values = new Float32Array(meter.fftSize)
        setInterval(() => {
          meter.getFloatTimeDomainData(values)
          let peak = 0
          for (const v of values) peak = Math.max(Math.abs(v), peak)
          lab.peak = Math.max(lab.peak, peak)
        }, 40)
      }
      return result
    }
  })
  await page.goto(base, { waitUntil: 'networkidle' })
  return page
}
let page = await open()
const btn = name => page.getByRole('button', { name, exact: true })
const click = name => btn(name).click()
const label = name => page.getByLabel(name, { exact: true })
const state = (col, row, status) =>
  page.locator('[data-slot="' + col + '-' + row + '"][data-state="' + status + '"]').waitFor()
const slot = (col, row) => page.locator('[data-slot="' + col + '-' + row + '"] .slot-main')
const menu = (col, row) => page.locator('[data-slot="' + col + '-' + row + '"] .slot-more').click()
const take = async () => {
  await page.keyboard.press('Control+s')
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem('strata:p:' + localStorage.getItem('strata:current:v1')))
  )
}
const count = () => page.evaluate(() => lab.requests.length)
const off = () => page.waitForFunction(() => lab.tracks.every(t => t.readyState === 'ended'))
const download = async (name, file) => {
  const event = page.waitForEvent('download', { timeout: 40000 })
  await click(name)
  await (await event).saveAs(dir + '/' + file)
  return readFile(dir + '/' + file)
}
const peak = pcm => {
  let peak = 0
  for (let i = 44; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)))
  return peak
}
const shot = async name => {
  if (process.env.SCREEN_DIR)
    await page.screenshot({ path: process.env.SCREEN_DIR + '/' + name + '.png', fullPage: true })
}
const midi = async (id, n) =>
  page.evaluate(
    ([id, n]) => {
      window.ports.send(id, 144, n, 120)
      window.ports.send(id, 128, n, 0)
    },
    [id, n]
  )
try {
  await click('MIDI')
  await click('Connect MIDI')
  await btn('Ableton Push 2 Live Port').waitFor()
  await click('Close dialog')
  await click('Session')
  await click('Loop length')
  await click('1 bar')
  await click('Recording source')
  await click('Mic or interface')
  assert.equal(await count(), 0)
  await click('Check input')
  await btn('Stop check').waitFor()
  await page.waitForFunction(() => lab.tracks.some(t => t.readyState === 'live'))
  await page.waitForFunction(
    () => parseFloat(document.querySelector('.session-level span').style.transform.split('(')[1]) > 0.1
  )
  await page.waitForTimeout(100)
  assert.equal(await page.evaluate(() => lab.peak), 0, 'Input is never monitored back to the speakers')
  await shot('session-devices')
  await label('Audio channels').selectOption('0')
  await click('Done')
  await off()
  await click('Select Pluck')
  assert.match(await btn('Recording source').innerText(), /Notes/)
  await click('Select Synth 1')
  assert.match(await btn('Recording source').innerText(), /Audio in/)
  assert.equal(await count(), 1)
  console.log(
    '✓ Input permission only on demand, channel choice, meter, no feedback and clean input release'
  )
  // A hardware pad can arm a take while the on-screen input check is still running.
  await click('Recording source')
  await click('Check input')
  await btn('Stop check').waitFor()
  await midi('push', 60)
  await state(0, 4, 'armed')
  await btn('Stop check').waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => lab.tracks.filter(t => t.readyState === 'live').length), 1)
  await click('Cancel')
  await off()
  await state(0, 4, 'empty')
  assert.equal(
    (await take()).tracks[0].clips.find(c => c.scene === 4),
    undefined
  )
  await page.evaluate(() => {
    lab.deny = true
  })
  await slot(0, 4).click()
  await page.getByRole('status').filter({ hasText: 'Audio input unavailable' }).waitFor()
  await off()
  await state(0, 4, 'empty')
  await page.evaluate(() => {
    lab.deny = false
  })
  await midi('classic', 64)
  await state(0, 4, 'armed')
  await state(0, 4, 'recording')
  await shot('session-audio')
  await state(0, 4, 'playing')
  await off()
  await page.waitForFunction(() => lab.loops.some(l => l.duration > 1))
  const firstPass = await page.evaluate(() => lab.loops)
  assert.ok(
    firstPass.length >= 2,
    'First transient is scheduled before the final recording buffer is ready'
  )
  assert.equal(firstPass[0].offset, 0)
  assert.ok(
    Math.abs(firstPass[1].scheduled - firstPass[0].scheduled - firstPass[1].offset) < 0.01,
    'The recorded loop continues in phase'
  )
  await page.waitForTimeout(180)
  await page.evaluate(() => {
    lab.peak = 0
  })
  await page.waitForFunction(() => lab.peak > 0.02)
  const captured = (await take()).tracks[0].clips.find(c => c.scene === 4)
  const duration = 240 / 84
  assert.ok(Math.abs(captured.audio.duration - duration) < 0.001)
  assert.equal(captured.bars, 1)
  assert.equal(captured.notes.length, 0)
  assert.ok(Math.max(...captured.audio.peaks) > 60)
  assert.ok(
    captured.audio.peaks.filter(n => n > 10).length > 175,
    'Most of the recording should contain the test tone'
  )
  assert.equal(await count(), 5)
  assert.ok(
    await page.evaluate(() =>
      lab.requests.every(r => r.video === false && r.audio.echoCancellation === false)
    )
  )
  await click('Stop and rewind')
  console.log(
    '✓ Cancel, permission denial, Launchpad-armed audio capture, exact one-bar length, automatic audible looping and mic release'
  )
  await menu(0, 4)
  await click('Duplicate clip')
  await menu(1, 5)
  const chooser = page.waitForEvent('filechooser')
  await click('Import audio loop')
  await (await chooser).setFiles(dir + '/signal.wav')
  await state(1, 5, 'filled')
  await click('Export')
  await page.getByRole('button', { name: /Project Editable/ }).click()
  const exported = JSON.parse((await download('Download project', 'loops.strata.json')).toString())
  assert.equal(
    Object.keys(exported.originals).length,
    2,
    'A duplicated clip must share the original recording'
  )
  const original = Buffer.from(exported.originals[captured.audio.id], 'base64')
  assert.equal(original.readUInt16LE(22), 1)
  assert.equal(peak(original) > 2000, true, 'Captured PCM must have signal')
  assert.ok(Math.abs((original.length - 44) / 2 / original.readUInt32LE(24) - duration) < 0.001)
  await page.reload({ waitUntil: 'networkidle' })
  await click('Session')
  assert.match(await btn('Recording source').innerText(), /Notes/)
  await slot(0, 4).click()
  await state(0, 4, 'playing')
  await page.waitForFunction(() => lab.peak > 0.02)
  assert.equal(await count(), 0)
  await click('Stop and rewind')
  await page.close()
  page = await open()
  const imported = page.waitForEvent('filechooser')
  await click('Project menu')
  await click('Import project')
  await (await imported).setFiles(dir + '/loops.strata.json')
  await page.getByRole('status').filter({ hasText: 'Opened' }).waitFor()
  await click('Session')
  await state(0, 4, 'filled')
  const copy = await take()
  const id = copy.tracks[0].clips.find(c => c.scene === 4).audio.id
  assert.notEqual(id, captured.audio.id)
  assert.equal(id, copy.tracks[0].clips.find(c => c.scene === 5).audio.id)
  await slot(0, 4).click()
  await state(0, 4, 'playing')
  await page.waitForFunction(() => lab.peak > 0.02)
  await click('Export playing clips')
  assert.equal(await label('Export source').inputValue(), 'live')
  await page.getByRole('button', { name: /MIDI Note data/ }).click()
  assert.ok(await btn('Download MIDI').isDisabled())
  await page.getByRole('button', { name: /WAV Stereo audio/ }).click()
  await page.getByRole('switch', { name: 'Include release and effects tail' }).click()
  const mix = await download('Download WAV', 'solo-loop.wav')
  const length = (mix.length - 44) / 4 / mix.readUInt32LE(24)
  assert.ok(Math.abs(length - duration) < 0.001)
  assert.ok(peak(mix) > 500 && peak(mix) < 32767, 'Audio-only export should be audible without clipping')
  await click('Stop and rewind')
  await click('Launch scene 6 · Scene 6')
  await state(1, 5, 'playing')
  await page.waitForFunction(() => lab.loops.length >= 3)
  const speeds = await page.evaluate(() =>
    lab.loops
      .slice(-2)
      .map(loop => loop.rate)
      .sort()
  )
  assert.ok(Math.abs(speeds[1] - 3 / duration) < 0.001)
  await click('Stop and rewind')
  assert.deepEqual(errors, [])
  console.log(
    '✓ Recording survives reload and portable project import, duplicate audio is shared safely, file clip speed matches, WAV contains captured signal'
  )
} catch (e) {
  console.log(
    'Status',
    await page.getByRole('status').allTextContents(),
    await page.evaluate(() => ({
      count: lab.requests.length,
      active: lab.tracks.map(track => track.readyState),
      peak: lab.peak,
      loops: lab.loops,
    }))
  )
  await page.screenshot({ path: dir + '/audio-failure.png', fullPage: true })
  throw e
} finally {
  await browser.close()
}
