import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { virtualMidi } from './virtual-midi.mjs'
const dir = process.env.TEST_DIR || 'test-results/session'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  acceptDownloads: true,
  hasTouch: true,
})
const errors = []
page.setDefaultTimeout(12000)
page.on('pageerror', e => {
  errors.push(e.message)
  console.log(e.message)
})
page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 250))
})
await page.addInitScript(virtualMidi)
const btn = name => page.getByRole('button', { name, exact: true })
const click = name => btn(name).click()
const label = name => page.getByLabel(name, { exact: true })
const key = k => page.keyboard.press(k)
const send = (id, ...data) => page.evaluate(([id, data]) => window.ports.send(id, ...data), [id, data])
const hit = async (id, n, cc = false) =>
  page.evaluate(
    ([id, n, cc]) => {
      window.ports.send(id, cc ? 176 : 144, n, 110)
      window.ports.send(id, cc ? 176 : 128, n, 0)
    },
    [id, n, cc]
  )
const cell = (col, row) => page.locator('[data-slot="' + col + '-' + row + '"]')
const main = (col, row) => cell(col, row).locator('.slot-main')
const state = (col, row, value) =>
  page.locator('[data-slot="' + col + '-' + row + '"][data-state="' + value + '"]').waitFor()
const options = (col, row) => cell(col, row).locator('.slot-more').click()
const read = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem('strata:p:' + localStorage.getItem('strata:current:v1')))
  )
const snap = async () => {
  await key('Control+s')
  return read()
}
const clip = async (col, row) => (await snap()).tracks[col].clips?.find(v => v.scene === row)
const led = (id, status, n, v) =>
  page.waitForFunction(
    ([id, status, n, v]) => {
      const last = window.ports.log.filter(e => e[0] === id && e[1] === status && e[2] === n).at(-1)
      return last && last[3] === v
    },
    [id, status, n, v]
  )
const shot = async name => {
  if (process.env.SCREEN_DIR)
    await page.screenshot({ path: process.env.SCREEN_DIR + '/' + name + '.png', fullPage: true })
}
const download = async (name, path) => {
  const dl = page.waitForEvent('download')
  await click(name)
  await (await dl).saveAs(dir + '/' + path)
  return readFile(dir + '/' + path)
}
const stop = async () => {
  await click('Stop and rewind')
  await btn('Play (Space)').waitFor()
}
const session = async () => {
  await click('MIDI')
  await click('Connect MIDI')
  await btn('Ableton Push 2 Live Port').waitFor()
  await label('Pad lights').selectOption('push-out')
  await click('Launchpad S')
  await label('Pad lights').selectOption('classic-out')
  await click('Close dialog')
  await hit('push', 51, true)
  await page.locator('main.session').waitFor()
}
try {
  await page.goto(process.env.APP_URL || 'http://127.0.0.1:3000/', { waitUntil: 'networkidle' })
  const before = await read()
  await session()
  await state(0, 0, 'filled')
  await led('push', 144, 92, 125)
  await led('classic', 144, 0, 63)
  await led('classic', 144, 112, 12)
  await led('classic', 144, 8, 63)
  await led('push', 176, 43, 125)
  assert.equal(await page.locator('[data-slot]').count(), 32)
  await shot('session-idle')
  await hit('push', 92)
  await state(0, 0, 'playing')
  await led('push', 144, 92, 126)
  await led('classic', 144, 0, 60)
  await hit('classic', 1)
  await state(1, 0, 'queued')
  await hit('classic', 1)
  await state(1, 0, 'filled')
  await hit('classic', 8)
  await state(3, 0, 'queued')
  await state(3, 0, 'playing')
  assert.equal(await page.locator('[data-state=playing]').count(), 4)
  await led('push', 176, 43, 126)
  await led('classic', 144, 8, 60)
  await hit('push', 42, true)
  await state(0, 1, 'queued')
  await state(2, 0, 'stopping')
  await shot('session-play')
  await state(0, 1, 'playing')
  assert.equal(await page.locator('[data-state=playing]').count(), 2)
  await hit('push', 112, true)
  await page.locator('main.mixer').waitFor()
  await btn('Controller pad modes').waitFor()
  await led('classic', 144, 16, 60)
  await click('Edit Pluck effects')
  const delay = page.getByRole('slider', { name: 'Delay mix', exact: true })
  const beforeEcho = Number(await delay.getAttribute('aria-valuenow'))
  await send('push', 176, 71, 1)
  assert.equal(Number(await delay.getAttribute('aria-valuenow')), beforeEcho + 1)
  await hit('classic', 8)
  await led('push', 144, 92, 126)
  await led('classic', 144, 2, 60)
  await hit('push', 42, true)
  await led('classic', 144, 16, 60)
  await hit('push', 102, true)
  await hit('push', 51, true)
  await state(0, 1, 'filled')
  await click('Close effects rack')
  console.log('✓ Session stays playable from both grids in Mixer with the effect encoders active')
  await click('Pads')
  await led('classic', 144, 8, 12)
  await btn('Return to sequencer').waitFor()
  await hit('classic', 108, true)
  await state(1, 1, 'playing')
  await click('Pause (Space)')
  await btn('Play (Space)').waitFor()
  await click('Play (Space)')
  await state(1, 1, 'playing')
  await stop()
  console.log(
    '✓ Push 2 and Launchpad S matrix orientation, opt-in LEDs, cue cancellation, scene changes, per-track stops and cross-view playback'
  )

  await hit('push', 90, true)
  assert.match(await btn('Loop length').innerText(), /4 bars/)
  await send('classic', 176, 108, 127)
  await hit('classic', 106, true)
  await send('classic', 176, 108, 0)
  assert.match(await btn('Loop length').innerText(), /2 bars/)
  await click('Loop length')
  await click('1 bar')
  await hit('push', 60) // first column, fifth scene
  await state(0, 4, 'armed')
  await led('push', 176, 86, 127)
  await led('classic', 144, 64, 15)
  await state(0, 4, 'recording')
  await send('push', 144, 36, 80)
  await send('push', 144, 38, 115)
  await page.waitForTimeout(255)
  await send('push', 128, 36, 0)
  await send('push', 144, 38, 0)
  await send('keys', 144, 65, 100)
  await page.waitForTimeout(125)
  await send('keys', 128, 65, 0)
  await shot('session-record')
  await state(0, 4, 'playing')
  await led('classic', 144, 64, 60)
  await led('push', 144, 60, 126)
  const first = await clip(0, 4)
  assert.equal(first.bars, 1)
  assert.deepEqual(first.notes.map(n => n.pitch).sort(), [48, 52, 65])
  assert.ok(first.notes.some(n => Math.abs(n.velocity - 80 / 127) < 0.0001))
  assert.deepEqual(
    (await read()).tracks.map(t => t.notes),
    before.tracks.map(t => t.notes)
  )
  await hit('push', 86, true)
  await state(0, 4, 'recording')
  await hit('push', 37)
  await state(0, 4, 'playing')
  assert.equal((await clip(0, 4)).notes.length, 4)
  await key('Control+z')
  assert.deepEqual(await clip(0, 4), first)
  await key('Control+Shift+z')
  assert.equal((await clip(0, 4)).notes.length, 4)
  await hit('push', 29, true)
  await btn('Play (Space)').waitFor()
  console.log(
    '✓ One-bar count-in, Push switches to playable notes, second grid remains a launcher, Launchkey input, automatic wrap, overdub and undo'
  )

  await page.getByRole('switch', { name: 'Count-in' }).click()
  await hit('classic', 115) // fourth column, last row
  await state(3, 7, 'recording')
  await hit('classic', 112)
  await send('keys', 153, 37, 105)
  await send('keys', 137, 37, 0)
  await key('g')
  await state(3, 7, 'playing')
  const kit = await clip(3, 7)
  assert.ok(kit.notes.some(n => n.pitch === 36))
  assert.ok(kit.notes.some(n => n.pitch === 38))
  assert.equal(kit.notes.length, 3)
  await hit('push', 36, true)
  await state(3, 7, 'queued')
  await state(3, 7, 'playing')
  await hit('classic', 120)
  await state(3, 7, 'queued')
  await stop()
  await page.evaluate(() => window.ports.attach('rgb'))
  await hit('rgb', 108, true)
  await hit('rgb', 81)
  await state(0, 0, 'playing')
  await hit('rgb', 79)
  await state(1, 1, 'queued')
  await hit('rgb', 69, true)
  await state(2, 2, 'queued')
  await stop()
  console.log(
    '✓ Launchpad bottom row drum capture, Launchkey pad channel, desktop keys and MK2 note / modern CC scene buttons'
  )

  await key('Shift+m')
  await main(1, 0).click()
  await hit('keys', 33, true)
  await click('Done')
  await click('Synth')
  await hit('keys', 33, true)
  await state(1, 0, 'playing')
  await hit('push', 50, true)
  assert.match(await btn('Controller pad modes').innerText(), /Clips \+ notes/)
  await hit('push', 51, true)
  await stop()
  console.log('✓ Hardware length shortcuts, independent grid roles and a custom MIDI Learn slot mapping')
  await options(0, 4)
  await click('Rename clip')
  await label('Clip name').fill('Live keys')
  await click('Rename')
  await options(0, 4)
  await click('Duplicate clip')
  assert.equal((await clip(0, 5)).name, 'Live keys copy')
  await options(0, 5)
  await click('Clear slot')
  await state(0, 5, 'empty')
  await options(0, 5)
  await click('Copy from sequencer')
  assert.equal((await clip(0, 5)).notes.length, before.tracks[0].notes.length)
  await click('Scene 5 options')
  await click('Rename scene')
  await label('Scene name').fill('The room')
  await click('Rename')
  await click('Scene 5 options')
  await click('Export scene')
  assert.equal(await label('Export source').inputValue(), '4')
  await page.getByRole('button', { name: /MIDI Note data/ }).click()
  const midi = await download('Download MIDI', 'keys.mid')
  assert.equal(midi.toString('ascii', 0, 4), 'MThd')
  assert.ok(midi.includes(Buffer.from([0x90, 48, 80])))
  await options(0, 4)
  await click('Copy to sequencer')
  await click('Copy notes')
  await page.locator('main.sequencer').waitFor()
  assert.equal((await snap()).tracks[0].notes.length, 16)
  await key('Control+z')
  assert.deepEqual((await snap()).tracks[0].notes, before.tracks[0].notes)
  await page.reload({ waitUntil: 'networkidle' })
  await key('v')
  await btn('Launch scene 5 · The room').waitFor()
  assert.equal((await clip(0, 4)).name, 'Live keys')
  await main(0, 4).focus()
  await key('ArrowRight')
  await key('Shift+Enter')
  await state(0, 4, 'playing')
  await click('Launch quantization')
  await click('1 beat')
  await click('Stop all clips')
  await state(0, 4, 'filled')
  await stop()
  console.log(
    '✓ Rename, duplicate, clear, copy to and from sequencer, MIDI export, reload, arrow navigation and beat-quantized stop'
  )

  for (const width of [
    1600, 1440, 1280, 1151, 1024, 960, 951, 925, 900, 850, 810, 768, 720, 690, 672, 671, 670, 620, 586,
    581, 531, 515, 480, 455, 414, 390, 380, 375, 360, 345, 320,
  ]) {
    await page.setViewportSize({ width, height: width <= 670 ? 844 : 800 })
    const metrics = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      overflow: [
        ...document.querySelectorAll(
          '.nav-bar,.session-head,.session-actions,.session-tools,.session-foot,.session-board,.session-scroll'
        ),
      ]
        .filter(e => e.scrollWidth > e.clientWidth + 2)
        .map(e => [e.className, e.clientWidth, e.scrollWidth]),
    }))
    assert.equal(metrics.width, width, 'Page at width ' + width + ' ' + JSON.stringify(metrics))
    assert.deepEqual(metrics.overflow, [], 'Elements at width ' + width + ' ' + JSON.stringify(metrics))
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await main(1, 4).tap()
  await state(1, 4, 'recording')
  await page.locator('.session-keys button').nth(1).tap()
  await state(1, 4, 'playing')
  assert.equal((await clip(1, 4)).notes.length, 1)
  await main(1, 4).tap()
  await state(1, 4, 'filled')
  await stop()
  await page.setViewportSize({ width: 1290, height: 820 })
  await click('Track')
  await page.getByRole('button', { name: /Audio input Set up/ }).click()
  assert.match(await btn('Recording source').innerText(), /Audio in/)
  for (let i = 0; i < 3; i++) {
    await click('Track')
    await page.getByRole('button', { name: /Synthesizer Play/ }).click()
  }
  assert.equal(await page.locator('[data-slot]').count(), 64)
  await click('Select Audio 1')
  assert.match(await btn('Recording source').innerText(), /Audio in/)
  assert.ok(await btn('Track').isDisabled())
  await click('Select Synth 1')
  assert.match(await btn('Recording source').innerText(), /Notes/)
  await main(7, 7).click()
  await state(7, 7, 'recording')
  await key('s')
  await state(7, 7, 'playing')
  await stop()
  await page.goto((process.env.APP_URL || 'http://127.0.0.1:3000/').split('#')[0] + '#session', {
    waitUntil: 'networkidle',
  })
  await page.reload({ waitUntil: 'networkidle' })
  await state(7, 7, 'filled')
  await page.setViewportSize({ width: 390, height: 844 })
  await main(7, 7).scrollIntoViewIfNeeded()
  await main(7, 7).tap()
  await state(7, 7, 'playing')
  await stop()
  assert.deepEqual(errors, [])
  console.log(
    '✓ Direct Session link, 64 slots, audio and MIDI input assignments and last-column phone taps'
  )
  console.log('✓ Session grid and navigation at 31 viewport widths, touch recording and relaunch')
} catch (error) {
  console.log(
    'At failure:',
    await page
      .locator('main')
      .innerText()
      .catch(() => ''),
    await page.getByRole('status').allTextContents()
  )
  await page.screenshot({ path: dir + '/session-failure.png', fullPage: true })
  throw error
} finally {
  await browser.close()
}
