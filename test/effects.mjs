import { chromium } from 'playwright-core'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { virtualMidi } from './virtual-midi.mjs'
import { newProject, uid } from '../src/model.ts'
import { writeWav } from '../src/files.ts'
import { dry } from '../src/effects.ts'

// A short gated test tone followed by silence makes every repeat measurable.
function probe() {
  const rate = 44100
  const values = Float32Array.from({ length: rate * 2 }, (_, i) => {
    const time = i / rate - 0.02
    return time >= 0 && time < 0.025 ? 0.3 * Math.sin(2 * Math.PI * 400 * time) : 0
  })
  const wave = Buffer.from(
    writeWav({
      length: values.length,
      sampleRate: rate,
      numberOfChannels: 1,
      getChannelData: () => values,
    })
  )
  const p = newProject('Routing test')
  p.bpm = 120
  p.bars = 1
  const track = p.tracks[0]
  const id = 'file-' + uid()
  Object.assign(track.patch, dry)
  track.clips = [
    {
      id: uid(),
      name: 'Test pulse',
      scene: 0,
      bars: 1,
      notes: [],
      audio: { id, duration: 2, peaks: [30, 0, 0], size: wave.length },
    },
  ]
  p.originals = { [id]: wave.toString('base64') }
  return {
    name: 'routing.strata.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(p)),
  }
}
function analyse(data) {
  const rate = data.readUInt32LE(24)
  assert.equal(data.readUInt16LE(22), 2)
  const frames = (data.length - 44) / 4
  const duration = frames / rate
  const amplitude = (start, end, ch = 0) => {
    let peak = 0
    for (let i = Math.round(rate * start); i < Math.min(frames, Math.round(rate * end)); i++)
      peak = Math.max(peak, Math.abs(data.readInt16LE(44 + 4 * i + 2 * ch)))
    return peak
  }
  const first = (start, threshold = 500, ch = 0) => {
    for (let i = Math.round(rate * start); i < frames; i++)
      if (Math.abs(data.readInt16LE(44 + 4 * i + 2 * ch)) > threshold) return i / rate
    return Infinity
  }
  assert.ok(amplitude(0, 0.07) > 1200, 'Dry signal is present')
  for (const channel of [0, 1]) assert.ok(amplitude(0, duration, channel) < 32767, 'No clipped samples')
  return { duration, amplitude, first }
}
const dir = process.env.TEST_DIR || 'test-results/effects'
await mkdir(dir, { recursive: true })
const app = process.env.APP_URL || 'http://127.0.0.1:3000/'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  hasTouch: true,
  acceptDownloads: true,
})
const errors = []
page.on('pageerror', e => {
  errors.push(e.message)
  console.error(e)
})
page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 260))
})
page.setDefaultTimeout(11000)
await page.addInitScript(virtualMidi)
const btn = name => page.getByRole('button', { name, exact: true })
const click = name => btn(name).click()
const label = name => page.getByLabel(name, { exact: true })
const knob = name => page.getByRole('slider', { name, exact: true })
const val = async name => Number(await knob(name).getAttribute('aria-valuenow'))
const enter = async (name, value) => {
  await knob(name).press('Enter')
  const input = label(name + ' value')
  await input.fill(String(value))
  await input.press('Enter')
  assert.equal(await val(name), value)
}
const snap = async () => {
  await page.keyboard.press('Control+s')
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem('strata:p:' + localStorage.getItem('strata:current:v1')))
  )
}
const cc = (n, value = 127, device = 'push') =>
  page.evaluate(([n, v, id]) => window.ports.send(id, 176, n, v), [n, value, device])
const pushDevice = async () => {
  await cc(49)
  await cc(110)
  await cc(110, 0)
  await cc(49, 0)
}
const render = async (name, tail = false, rate = 44100) => {
  await click('Export')
  await label('Export source').selectOption('0')
  await page.getByLabel('Sample rate').selectOption(String(rate))
  if (!tail) await page.getByRole('switch', { name: 'Include release and effects tail' }).click()
  const dl = page.waitForEvent('download', { timeout: 40000 })
  await click('Download WAV')
  const path = dir + '/' + name + '.wav'
  await (await dl).saveAs(path)
  return analyse(await readFile(path))
}
const choosePreset = async name => {
  await click('Effect presets')
  await click(name)
}
const rack = page.locator('.fx-rack')
try {
  await page.goto(app + '#effects', { waitUntil: 'networkidle' })
  await rack.waitFor()
  await page.evaluate(() => document.fonts.ready)
  await knob('Synth 1 delay').press('End')
  assert.equal(await val('Delay mix'), 100)
  assert.equal(await val('Delay feedback'), 28)
  await click('Bypass delay')
  await knob('Delay mix').press('Shift+ArrowDown')
  await btn('Bypass delay').waitFor()
  await click('Edit Pluck effects')
  assert.equal(await val('Delay mix'), 44)
  await choosePreset('Wide echoes')
  assert.equal(await val('Pluck delay'), 52)
  assert.equal(await val('Pluck reverb'), 18)
  await page.keyboard.press('Control+z')
  assert.equal(await val('Pluck delay'), 44)
  await page.keyboard.press('Control+Shift+z')
  assert.equal(await val('Pluck delay'), 52)
  await click('Edit Master effects')
  assert.equal(await val('Delay mix'), 0)
  await choosePreset('Night drift')
  assert.equal(await val('Reverb mix'), 73)
  await click('Bypass channel effects')
  assert.equal((await snap()).effects.fx, false)
  await click('Bypass channel effects')
  await click('Reset delay and reverb')
  assert.equal(await val('Reverb mix'), 0)
  await click('Effects channel')
  await page.getByRole('dialog', { name: 'Effects channel' }).getByText('Drums', { exact: true }).click()
  await choosePreset('Tape slap')
  assert.equal(await val('Delay time'), 105)
  await click('Tempo sync')
  await label('Delay division setting').selectOption('4')
  assert.match(await rack.innerText(), /714 ms/)
  await page.reload({ waitUntil: 'networkidle' })
  await rack.waitFor()
  assert.equal(await val('Drums delay'), 42)
  assert.equal(await val('Pluck delay'), 52)
  assert.equal(await val('Synth 1 delay'), 99)
  await click('Soundscapes')
  await click('Load a blend')
  await click('Midnight cabin')
  await click('Stop preview')
  await click('Mixer')
  await click('Edit Soft Rain effects')
  await choosePreset('Glass hall')
  assert.equal(await val('Soft Rain reverb'), 64)
  assert.equal((await snap()).layers.find(l => l.id === 'rain').effects.roomSize, 4)
  await click('Close effects rack')
  console.log(
    '✓ Mixer sends, track isolation, five sound settings, undo, redo, master, layers and reload'
  )
  await click('MIDI')
  await click('Connect MIDI')
  await btn('Ableton Push 2 Live Port').waitFor()
  await click('Close dialog')
  await click('Edit Synth 1 effects')
  await click('Reset delay and reverb')
  await pushDevice()
  await rack.waitFor({ state: 'hidden' })
  await pushDevice()
  await rack.waitFor()
  const names = [
    'Delay mix',
    'Delay division',
    'Delay feedback',
    'Delay tone',
    'Reverb mix',
    'Reverb decay',
    'Reverb pre-delay',
    'Reverb tone',
  ]
  for (const [i, name] of names.entries()) {
    const before = await val(name)
    const down = i === 7
    await cc(71 + i, down ? 127 : 1)
    const now = await val(name)
    assert.ok(
      down ? now < before : now > before,
      name + ' responds to encoder ' + (i + 1) + ' ' + before + ' to ' + now
    )
  }
  await click('Tempo sync')
  const before = await val('Delay time')
  await cc(72, 3)
  assert.ok((await val('Delay time')) > before)
  await cc(21, 0, 'keys')
  await cc(21, 127, 'keys')
  assert.equal(await val('Delay mix'), 100)
  await click('Session')
  await click('Select Pluck')
  assert.equal(await val('Delay mix'), 52)
  await page.keyboard.press('Shift+f')
  await rack.waitFor({ state: 'hidden' })
  await click('Channel effects')
  await rack.waitFor()
  assert.equal(await val('Delay mix'), 52)
  console.log(
    '✓ Push 2 Shift + Device, eight relative encoders, Launchkey, Session targeting and keyboard shortcut'
  )
  const widths = [
    320, 345, 360, 375, 390, 410, 450, 475, 541, 580, 620, 650, 651, 680, 715, 750, 800, 830, 831, 855,
    889, 890, 900, 928, 950, 960, 961, 985, 1024, 1060, 1071, 1105, 1180, 1191, 1200, 1280, 1366, 1440,
    1920,
  ]
  for (const view of ['Session', 'Mixer']) {
    if (view === 'Mixer') await page.getByRole('navigation').getByText('Mixer', { exact: true }).click()
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 700 ? 830 : 760 })
      const failures = await page.evaluate(() => {
        const issues = []
        if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('page overflow')
        for (const element of document.querySelectorAll(
          '.fx-rack,.fx-module,.fx-module-head,.fx-selection,.strip-sends,.mixer .view-heading,.mixer .view-tools,.session-head,.session-actions'
        )) {
          if (element.offsetWidth && element.scrollWidth > element.clientWidth + 2)
            issues.push(element.className + ' ' + element.scrollWidth + '/' + element.clientWidth)
        }
        return issues
      })
      assert.deepEqual(failures, [], view + ' at ' + width + ' ' + failures)
    }
  }
  await page.setViewportSize({ width: 360, height: 760 })
  await btn('Reverb').tap()
  await knob('Reverb mix').waitFor()
  await label('Reverb decay setting').selectOption('4')
  assert.equal(await val('Reverb decay'), 4)
  await btn('Delay').tap()
  await knob('Delay mix').waitFor()
  await btn('Close effects rack').tap()
  console.log(
    '✓ Mixer and Session rack controls fit ' +
      widths.length +
      ' viewport widths, touch tabs and dropdowns work'
  )
  await page.setViewportSize({ width: 1280, height: 800 })
  const chooser = page.waitForEvent('filechooser')
  await click('Project menu')
  await click('Import project')
  await (await chooser).setFiles(probe())
  await page.getByRole('status').filter({ hasText: 'Opened' }).waitFor()
  await page.getByRole('navigation').getByText('Mixer', { exact: true }).click()
  await click('Edit Synth 1 effects')
  await knob('Delay mix').press('End')
  await enter('Delay feedback', 50)
  await label('Delay division setting').selectOption('2')
  await click('Ping-pong')
  const delayed = await render('ping')
  assert.equal(delayed.duration, 2)
  const start = delayed.first(0)
  const first = delayed.first(0.15),
    second = delayed.first(0.4, 250, 1)
  assert.ok(Math.abs(first - start - 0.25) < 0.003, 'First eighth note echo at 120 BPM, ' + first)
  assert.ok(Math.abs(second - start - 0.5) < 0.005, 'Second eighth note echo, ' + second)
  for (let n = 1; n <= 6; n++) {
    const at = delayed.first(n * 0.25 - 0.045, Math.max(10, 500 * 0.5 ** (n - 1)), (n - 1) % 2)
    assert.ok(
      Math.abs(at - start - n * 0.25) < 0.0015,
      'No cumulative timing drift after echo ' + n + ' at 44.1 kHz, ' + at
    )
  }
  const one = delayed.amplitude(0.25, 0.33)
  const two = delayed.amplitude(0.5, 0.58, 1)
  assert.ok(one > 1500 && two / one > 0.42 && two / one < 0.58, 'Feedback level matches its setting')
  assert.ok(
    delayed.amplitude(0.24, 0.34, 1) < 4 && delayed.amplitude(0.49, 0.58, 0) < 4,
    'Echoes alternate channels'
  )
  await click('Bypass channel effects')
  const bypass = await render('bypass')
  assert.ok(bypass.amplitude(0.15, 1.98) < 4 && bypass.amplitude(0.15, 1.98, 1) < 4)
  await click('Bypass channel effects')
  await click('Tempo sync')
  await enter('Delay time', 160)
  await knob('Delay feedback').press('Home')
  const free = await render('free')
  assert.ok(Math.abs(free.first(0.12) - start - 0.16) < 0.003)
  assert.ok(free.amplitude(0.29, 1.99) < 5 && free.amplitude(0.29, 1.99, 1) < 5)
  console.log(
    '✓ Stereo WAV has alternating 250 ms repeats at 50% feedback, dry bypass and a single 160 ms free echo'
  )
  await click('Bypass delay')
  await knob('Reverb mix').press('End')
  await enter('Reverb pre-delay', 100)
  await label('Reverb decay setting').selectOption('0')
  const room = await render('room')
  // The master highpass rings after the dry pulse. Measure against that dry reference.
  assert.equal(
    room.amplitude(0.075, 0.119),
    bypass.amplitude(0.075, 0.119),
    'No early wet signal before pre-delay'
  )
  assert.ok(
    Math.abs(room.first(0.1, 20) - start - 0.1) < 0.004,
    'Reflections start at the pre-delay time'
  )
  assert.ok(room.amplitude(0.15, 0.38) > 80, 'Early reflections')
  assert.ok(room.amplitude(0.69, 1.99) < 5, 'Short room decays')
  await label('Reverb decay setting').selectOption('3')
  const hall = await render('hall', true)
  assert.ok(
    hall.amplitude(0.8, 1.5) > 25 && hall.amplitude(0.8, 1.5, 1) > 25,
    'Long reverb is audible on both sides'
  )
  assert.ok(hall.duration > 5.6 && hall.duration <= 26, 'Included tail is bounded and long enough')
  await click('Bypass reverb')
  await click('Edit Master effects')
  await knob('Delay mix').press('End')
  await label('Delay division setting').selectOption('4')
  await enter('Delay feedback', 60)
  const master = await render('master', false, 48000)
  assert.ok(
    Math.abs(master.first(1.41, 150) - master.first(0) - 1.5) < 0.0015,
    'Stable straight repeats at 48 kHz'
  )
  assert.ok(Math.abs(master.first(0.15) - start - 0.5) < 0.003)
  assert.deepEqual(errors, [])
  console.log(
    '✓ 100 ms room pre-delay, short and long stereo decay, optional tails, module bypass and a 500 ms master echo'
  )
} catch (error) {
  console.error('Status', await page.getByRole('status').allTextContents(), errors)
  await page.screenshot({ path: dir + '/failure.png', fullPage: true })
  throw error
} finally {
  await browser.close()
}
