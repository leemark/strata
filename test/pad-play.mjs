import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { virtualMidi } from './virtual-midi.mjs'
const dir = process.env.TEST_DIR || 'test-results'
await mkdir(dir, { recursive: true })
const url = process.env.APP_URL || 'http://127.0.0.1:3000/'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true })
page.setDefaultTimeout(10000)
const errors = []
page.on('pageerror', e => errors.push(e.message))
const btn = name => page.getByRole('button', { name, exact: true })
const tap = name => btn(name).tap()
const pad = i => page.locator('[data-pad="' + i + '"]')
const finger = async (id, i) => {
  const { x, y, width, height } = await pad(i).boundingBox()
  return { id, x: x + width * 0.5, y: y + height * 0.5, force: 0.7 }
}
const snap = async () => {
  await page.keyboard.press('Control+s')
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem('strata:p:' + localStorage.getItem('strata:current:v1')))
  )
}
const stats = async (width, height, mode) => {
  await page.setViewportSize({ width, height })
  await page.evaluate(
    () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  )
  const metrics = await page.evaluate(() => {
    const grid = document.querySelector('.pad-matrix').getBoundingClientRect()
    const pads = [...document.querySelectorAll('.pad-cell')]
    const nav = document.querySelector('.nav-bar')
    const transport = document.querySelector('.top-inner')
    const overflow = els =>
      els
        .filter(e => e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2)
        .map(e => [
          e.className,
          e.textContent.slice(0, 28),
          e.scrollWidth - e.clientWidth,
          e.scrollHeight - e.clientHeight,
        ])
        .slice(0, 4)
    const dial = document.querySelector('.pad-macros .dial').getBoundingClientRect()
    const last = document.querySelector('.pad-main').getBoundingClientRect()
    return {
      width: document.documentElement.scrollWidth,
      padCount: pads.length,
      overflow: overflow([
        nav,
        transport,
        ...document.querySelectorAll(
          '.pad-config,.pad-top,.macro-head,.pad-pitch,.pad-matrix,.macro-grid,.pad-bottom,.pad-modes,.nav-right,.pad-cell,.midi-dialog .dialog-body,.midi-dialog .dialog-actions'
        ),
      ]),
      size: [Math.round(grid.width), Math.round(grid.height)],
      knob: [dial.width, dial.height],
      height: document.documentElement.scrollHeight,
      offScreen: last.right > innerWidth || last.left < 0,
    }
  })
  assert.equal(metrics.width, width, mode + ' horizontal overflow ' + width)
  assert.equal(metrics.padCount, 64)
  assert.equal(metrics.offScreen, false)
  assert.ok(Math.abs(metrics.knob[0] - metrics.knob[1]) < 1)
  assert.deepEqual(
    metrics.overflow,
    [],
    mode + ' overflow at ' + width + ' ' + JSON.stringify(metrics.overflow)
  )
  return metrics
}
const shot = async name => {
  if (process.env.SCREEN_DIR)
    await page.screenshot({ path: process.env.SCREEN_DIR + '/' + name + '.png', fullPage: true })
}
try {
  await page.addInitScript(virtualMidi)
  await page.goto(url, { waitUntil: 'networkidle' })
  if (!process.env.LAYOUT_ONLY) {
    await tap('Project menu')
    await tap('New project')
    await page.getByLabel('Project name').fill('Pad performance')
    await tap('Create project')
    await tap('Pads')
    await tap('Chords')
    await tap('Record notes (R)')
    await btn('Finish recording (R)').waitFor()
    await pad(0).tap()
    await tap('Stop and rewind')
    const recorded = (await snap()).tracks[0].notes
    assert.deepEqual(
      recorded.map(n => n.pitch).sort((a, b) => a - b),
      [48, 52, 55]
    )
    assert.equal(new Set(recorded.map(n => n.start)).size, 1)
    console.log('✓ Single-tap chord recorded as three editable notes')
    await tap('Notes')
    const cdp = await page.context().newCDPSession(page)
    const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const a = await finger(1, 0)
    const b = await finger(2, 4)
    const c = await finger(1, 1)
    await touch('touchStart', [a])
    await touch('touchStart', [a, b])
    await page.locator('[data-pad="0"].playing').waitFor()
    await page.locator('[data-pad="4"].playing').waitFor()
    await touch('touchMove', [c, b])
    await page.locator('[data-pad="0"].playing').waitFor({ state: 'hidden' })
    await page.locator('[data-pad="1"].playing').waitFor()
    await page.locator('[data-pad="4"].playing').waitFor()
    await touch('touchEnd', [])
    await page.locator('.pad-cell.playing').first().waitFor({ state: 'hidden' })
    await page.keyboard.press('Shift+Escape')
    await tap('Drums')
    await tap('Steps')
    await pad(0).tap()
    await pad(20).tap()
    assert.equal((await snap()).tracks[1].notes.length, 2)
    await tap('Play (Space)')
    await page.locator('.pad-cell.cursor').first().waitFor()
    await page.getByText('Bar 1B', { exact: true }).waitFor()
    await tap('Stop and rewind')
    console.log('✓ Multi-touch polyphony, sliding notes, drum step editing and playback follow')
    await tap('Notes')
  } else await tap('Pads')
  await tap('MIDI')
  await tap('Connect MIDI')
  await tap('Launchkey 49 MK2')
  await shot('phone-midi')
  await stats(390, 844, 'Mobile MIDI')
  await stats(320, 640, 'Small MIDI')
  await tap('Open pads')
  await page.getByLabel('Root note', { exact: true }).selectOption('1')
  await page.getByLabel('Scale', { exact: true }).selectOption('Harmonic minor')
  for (const mode of ['Notes', 'Chords', 'Drums', 'Steps']) {
    await tap(mode)
    const sizes =
      mode === 'Notes'
        ? [
            320, 360, 375, 390, 414, 480, 501, 550, 600, 670, 671, 720, 779, 781, 809, 820, 821, 900,
            901, 950, 980, 1024, 1151, 1280, 1440, 1600,
          ]
        : [320, 375, 390, 600, 820, 821, 941, 1090, 1366]
    for (const width of sizes) {
      const height =
        width === 320 ? 640 : width === 1280 ? 720 : width < 500 ? 844 : width === 820 ? 1180 : 900
      await stats(width, height, mode)
      if ([320, 390, 821].includes(width) && ['Chords', 'Drums'].includes(mode))
        await shot('pads-' + mode.toLowerCase() + '-' + width)
    }
  }
  assert.deepEqual(errors, [])
  console.log('✓ Pad grids, knobs, toolbar and MIDI settings fit phone through desktop widths')
} catch (error) {
  await page.screenshot({ path: dir + '/pads-failure.png', fullPage: true }).catch(() => {})
  throw error
} finally {
  await browser.close()
}
