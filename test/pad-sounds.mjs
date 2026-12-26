import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { virtualMidi } from './virtual-midi.mjs'

const root = (process.env.APP_URL || 'http://127.0.0.1:3000/').split('#')[0]
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.setDefaultTimeout(15000)
const errors = []
page.on('pageerror', e => {
  console.error(e.message)
  errors.push(e.message)
})
page.on('console', msg => {
  if (msg.type() === 'error') errors.push(msg.text().slice(0, 200))
})
const button = name => page.getByRole('button', { name, exact: true })
const click = name => button(name).click()
const slider = name => page.getByRole('slider', { name, exact: true })
const keyboard = key => page.keyboard.press(key)
const send = (id, ...data) =>
  page.evaluate(([id, ...data]) => window.ports.send(id, ...data), [id, ...data])
const cc = async (port, key) => {
  await send(port, 176, key, 127)
  await send(port, 176, key, 0)
}
const stored = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem('strata:p:' + localStorage.getItem('strata:current:v1')))
  )
const save = async () => {
  await keyboard('Control+s')
  return stored()
}
const sound = audible =>
  page.waitForFunction(audible => {
    const meters = [...document.querySelectorAll('.meter-main .meter-fill')]
    return (
      meters.length === 2 &&
      meters.every(m => (audible ? parseFloat(m.style.height) > 8 : parseFloat(m.style.height) === 0))
    )
  }, audible)

try {
  await page.addInitScript(virtualMidi)
  await page.goto(root + '#pad-sounds', { waitUntil: 'networkidle' })
  await button('Preview Velvet Tape').waitFor()
  const start = await stored()
  assert.equal(await button('Pad').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.preset-option').count(), 20)
  assert.equal(
    await page.locator('.preset-option-name').first().getAttribute('aria-label'),
    'Load Velvet Tape'
  )
  const search = page.getByLabel('Search presets', { exact: true })
  await search.fill('choir')
  assert.equal(await page.locator('.preset-option').count(), 2)
  await click('Preview Cathedral')
  await sound(true)
  await button('Stop preview of Cathedral').waitFor()
  await click('Preview Hushed Voices')
  await button('Preview Cathedral').waitFor()
  await button('Stop preview of Hushed Voices').waitFor()
  await click('Stop preview of Hushed Voices')
  await sound(false)
  await search.fill('glass shimmer')
  await click('Preview Ice Floes')
  await sound(true)
  await keyboard('Escape')
  await sound(false)
  await button('Solar Drift').waitFor()
  assert.deepEqual(await stored(), start)
  assert.equal(await page.locator('.clock span').first().textContent(), '00:00.00')
  console.log(
    '✓ All 20 pads, search, audible chord previews, switching and stopping without changing the project'
  )

  await click('Presets')
  await click('Pad')
  await click('Favorite Velvet Tape')
  await click('Favorites')
  await click('Load Velvet Tape')
  await click('Done')
  await button('Velvet Tape').waitFor()
  assert.ok(
    await button('Velvet Tape').evaluate(el => el.scrollWidth <= el.clientWidth),
    'The full preset name fits the synth display'
  )
  const velvet = (await save()).tracks[0]
  assert.equal(velvet.preset, 'velvet-tape')
  assert.equal(velvet.patch.texture, 'Silk')
  assert.deepEqual(velvet.notes, start.tracks[0].notes)
  await keyboard('Control+z')
  await button('Solar Drift').waitFor()
  await keyboard('Control+Shift+z')
  await button('Velvet Tape').waitFor()
  await click('Oscillator texture')
  await page.keyboard.down('a')
  await sound(true)
  for (const name of ['Choir', 'Glass', 'Sub', 'Strings', 'Reed', 'Air', 'Bells', 'Off']) {
    await click(name)
    assert.equal(await button(name).getAttribute('aria-pressed'), 'true')
  }
  assert.equal(await slider('Blend').getAttribute('aria-disabled'), 'true')
  await click('Reset texture to preset')
  assert.equal(await button('Silk').getAttribute('aria-pressed'), 'true')
  await click('Choir')
  await slider('Blend').press('End')
  await slider('Motion').press('Home')
  await slider('Rate').press('Enter')
  await page.getByRole('spinbutton', { name: 'Rate value' }).fill('0.36')
  await keyboard('Enter')
  await page.keyboard.up('a')
  await keyboard('Escape')
  await click('Presets')
  await click('Save preset')
  await page.getByLabel('Preset name').fill('My Choral Pad')
  await click('Save preset')
  await button('My Choral Pad').waitFor()
  const custom = (await save()).tracks[0].patch
  assert.equal(custom.texture, 'Choir')
  assert.equal(custom.blend, 100)
  assert.equal(custom.motion, 0)
  assert.equal(custom.rate, 0.36)
  await page.goto(root, { waitUntil: 'networkidle' })
  await page.reload({ waitUntil: 'networkidle' })
  await button('My Choral Pad').waitFor()
  await click('Presets')
  assert.equal(await button('Favorite Velvet Tape').getAttribute('aria-pressed'), 'true')
  await click('Custom')
  await click('Load My Choral Pad')
  await click('Done')
  assert.deepEqual((await save()).tracks[0].patch, custom)
  console.log(
    '✓ Chords, oscillator textures, edits during a held note, undo, favorites and saved patches after reload'
  )

  await click('Presets')
  await click('Pad')
  await click('Load Velvet Tape')
  await click('Done')
  await click('MIDI')
  await click('Connect MIDI')
  await button('Ableton Push 2 Live Port').waitFor()
  await click('Open pads')
  await click('Chords')
  const pad = page.locator('[data-pad="0"].playing')
  await send('push', 144, 36, 95)
  await pad.waitFor()
  await cc('push', 45)
  await button('Cathedral').waitFor()
  await send('push', 128, 36, 0)
  await send('classic', 144, 112, 100)
  await pad.waitFor()
  await cc('classic', 107)
  await button('Ice Floes').waitFor()
  await send('classic', 128, 112, 0)
  await pad.waitFor({ state: 'hidden' })
  await click('Synth')
  await click('Oscillator texture')
  await keyboard('Shift+m')
  await slider('Motion').click()
  await send('push', 176, 71, 1)
  await page
    .locator('.learn-bar')
    .getByText(/CC 71 → Texture Motion/)
    .waitFor()
  await keyboard('Escape')
  await keyboard('Escape')
  const before = (await save()).tracks[0].patch
  await send('push', 176, 71, 2)
  const after = (await save()).tracks[0].patch
  assert.ok(after.motion > before.motion)
  assert.equal(after.cutoff, before.cutoff)
  console.log(
    '✓ Virtual Push 2 and Launchpad chord pads, patch changes and MIDI Learn on a Push encoder'
  )

  await click('Browse Pad presets')
  for (const [width, height] of [
    [1280, 720],
    [768, 900],
    [390, 844],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height })
    const layout = await page.evaluate(() => {
      const body = document.querySelector('.preset-dialog .dialog-content')
      const list = document.querySelector('.preset-list')
      const overflow = [
        ...document.querySelectorAll('.preset-option,.preset-dialog .dialog-actions,.preset-search'),
      ].some(el => el.scrollWidth > el.clientWidth + 2)
      return {
        width: document.documentElement.scrollWidth,
        overflow,
        body: body.scrollWidth - body.clientWidth,
        list: list.scrollWidth - list.clientWidth,
      }
    })
    assert.deepEqual(layout, { width, overflow: false, body: 0, list: 0 })
  }
  await click('Preview Slow Cinema')
  await button('Stop preview of Slow Cinema').waitFor()
  await click('Done')
  await button('Ice Floes').waitFor()
  assert.deepEqual((await save()).tracks[0].patch, after)
  console.log(
    '✓ Preset controls fit phone and desktop sizes, with previews independent of the loaded sound'
  )

  const onlyDrums = { ...start, tracks: start.tracks.filter(t => t.kind === 'drums') }
  await page.evaluate(p => localStorage.setItem('strata:p:' + p.id, JSON.stringify(p)), onlyDrums)
  await page.goto(root + '#pad-sounds')
  await page.reload({ waitUntil: 'networkidle' })
  await click('Preview Daybreak')
  assert.deepEqual(await stored(), onlyDrums)
  await click('Load Daybreak')
  await button('Daybreak').waitFor()
  const updated = await save()
  assert.deepEqual(updated.tracks[0], onlyDrums.tracks[0])
  assert.equal(updated.tracks[1].preset, 'daybreak')
  assert.equal(updated.tracks[1].kind, 'synth')
  assert.deepEqual(errors, [])
  console.log('✓ Direct links preserve drum-only projects and add a synth only on explicit selection')
} catch (error) {
  console.error(
    error.message,
    await page
      .locator('body')
      .innerText()
      .catch(() => ''),
    errors
  )
  process.exitCode = 1
} finally {
  await browser.close()
}
