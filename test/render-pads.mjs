// Exercise the shipped WAV exporter in an isolated browser profile. Each pad
// plays the same sustained middle C, so changes in tone and gain are audible.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { PRESETS, createTrack, newProject, note } from '../src/model.ts'

const dir = process.env.PAD_OUTPUT || 'test-results/pad-samples'
const root = process.env.APP_URL || 'http://127.0.0.1:3000/'
const bank = PRESETS.filter(p => p.category === 'Pad' && p.patch.texture)
const rate = 48000
const project = newProject('Pad test')
project.bars = 3
project.bpm = 90
project.tracks = [createTrack(0, 'synth', bank[0])]
project.tracks[0].notes = [note(60, 0, 48, 0.9)]
await mkdir(dir, { recursive: true })

function verify(pcm, name) {
  assert.equal(pcm.toString('ascii', 0, 4), 'RIFF')
  assert.equal(pcm.toString('ascii', 8, 12), 'WAVE')
  assert.equal(pcm.readUInt16LE(22), 2)
  assert.equal(pcm.readUInt32LE(24), rate)
  assert.equal(pcm.readUInt16LE(34), 16)
  assert.equal(pcm.readUInt32LE(40), pcm.length - 44)
  const frames = (pcm.length - 44) / 4
  const peaks = [0, 0]
  let start = 0,
    body = 0,
    release = 0,
    side = 0,
    last = 0
  for (let i = 0; i < frames; i++) {
    const left = pcm.readInt16LE(44 + i * 4),
      right = pcm.readInt16LE(46 + i * 4)
    peaks[0] = Math.max(peaks[0], Math.abs(left))
    peaks[1] = Math.max(peaks[1], Math.abs(right))
    const energy = (left * left + right * right) / 2
    if (i < 0.01 * rate) start += energy
    if (i >= 3 * rate && i < 7 * rate) body += energy
    if (i >= 8 * rate && i < 8.2 * rate) release += energy
    side += (left - right) ** 2
    if (Math.abs(left) > 1 || Math.abs(right) > 1) last = i
  }
  const rms = Math.sqrt(body / (4 * rate))
  assert.ok(
    peaks.every(p => p > 1000 && p < 32767),
    name + ' is audible without clipping'
  )
  assert.ok(rms > 300 && rms < 8000, name + ' has a sustained tone')
  assert.ok(start / (0.01 * rate) < (rms * rms) / 8, name + ' fades in from silence')
  assert.ok(release / (0.2 * rate) > 100, name + ' has an audible release')
  assert.ok(side / frames > 1000, name + ' has stereo width')
  assert.ok(last > 8 * rate && last < frames - 64, name + ' decays to silence')
  // Keep 250 ms after the decay, omitting the unused silent tail of long effects.
  const n = Math.min(frames, last + rate / 4)
  const wav = pcm.subarray(0, 44 + 4 * n)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.writeUInt32LE(wav.length - 44, 40)
  console.log(
    name.padEnd(17),
    (20 * Math.log10(rms / 32768)).toFixed(1) + ' dBFS RMS',
    (n / rate).toFixed(2) + ' s'
  )
  return wav
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
try {
  const page = await browser.newPage({ acceptDownloads: true })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const button = name => page.getByRole('button', { name, exact: true })
  await page.addInitScript(p => {
    localStorage.setItem('strata:current:v1', p.id)
    localStorage.setItem('strata:p:' + p.id, JSON.stringify(p))
  }, project)
  await page.goto(root, { waitUntil: 'networkidle' })
  for (const [i, item] of bank.entries()) {
    if (i) await button('Next preset').click()
    await button(item.name).waitFor()
    await button('Export').click()
    await page.getByLabel('Sample rate').selectOption(String(rate))
    const event = page.waitForEvent('download', { timeout: 100000 })
    await button('Download WAV').click()
    const download = await event
    assert.equal(await download.failure(), null)
    const pcm = verify(await readFile(await download.path()), item.name)
    const name = String(i + 1).padStart(2, '0') + ' ' + item.name + ' - MIDI 60.wav'
    await writeFile(dir + '/' + name, pcm)
  }
  assert.deepEqual(errors, [])
  console.log('✓ All ' + bank.length + ' pads exported with stereo motion, sustain and release')
} finally {
  await browser.close()
}
