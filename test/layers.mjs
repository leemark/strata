import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { virtualMidi } from './virtual-midi.mjs'

const url = (process.env.APP_URL || 'http://127.0.0.1:3000/').split('#')[0]
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(15000)
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 200))
})
const button = name => page.getByRole('button', { name, exact: true })
const click = name => button(name).click()
const range = name => page.getByRole('slider', { name, exact: true })
const sound = side => page.getByLabel('Sound ' + side, { exact: true })
const key = k => page.keyboard.press(k)
const blend = range('Pad blend')
const stored = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem('strata:p:' + localStorage.getItem('strata:current:v1')))
  )
const save = async () => {
  await key('Control+s')
  return (await stored()).tracks[0]
}
const send = (...data) => page.evaluate(data => window.ports.send('push', ...data), data)
const cc = (id, value) => send(176, id, value)
const press = async (id, shift = false) => {
  if (shift) await cc(49, 127)
  await cc(id, 127)
  await cc(id, 0)
  if (shift) await cc(49, 0)
}
const audible = on =>
  page.waitForFunction(on => {
    const meters = [...document.querySelectorAll('.meter-main .meter-fill')]
    return (
      meters.length === 2 &&
      meters.every(m => (on ? parseFloat(m.style.height) > 4 : parseFloat(m.style.height) === 0))
    )
  }, on)

try {
  await page.addInitScript(virtualMidi)
  await page.goto(url + '#layers', { waitUntil: 'networkidle' })
  await button('Velvet Tape + Cathedral').waitFor()
  const project = await stored()
  const initial = project.tracks[0]
  assert.equal(initial.patch.layer, undefined)
  await click('Close pad layers')
  await click('Layers')
  await sound('B').selectOption('ice-floes')
  const first = await save()
  assert.equal(first.patch.layer.b.id, 'ice-floes')
  const a = { ...first.patch }
  delete a.layer
  assert.deepEqual(a, initial.patch)
  await click('Remove sound B')
  assert.deepEqual(await save(), initial)
  await click('Layers')
  await click('Velvet Tape + Cathedral')
  assert.equal(await blend.inputValue(), '42')
  await click('Preview layers')
  await audible(true)
  await blend.press('End')
  assert.equal(await blend.inputValue(), '100')
  await key('Control+z')
  assert.equal(await blend.inputValue(), '42')
  await blend.press('Home')
  assert.equal(await blend.inputValue(), '0')
  await click('Stop layer preview')
  await audible(false)
  await key('Control+z')
  assert.equal(await blend.inputValue(), '42')
  await click('Edit sound B')
  await range('Cutoff').press('End')
  await range('Reverb').press('Home')
  const tuned = await save()
  assert.equal(tuned.patch.layer.b.patch.cutoff, 20000)
  assert.equal(tuned.patch.layer.b.patch.reverb, 0)
  assert.equal(tuned.patch.cutoff, 1410)
  assert.equal(tuned.patch.reverb, 38)
  assert.deepEqual(tuned.notes, initial.notes)
  await click('Edit sound A')
  await click('Save pair')
  await page.getByLabel('Preset name').fill('Velvet and choir')
  await click('Save preset')
  await click('Presets')
  await click('Load Solar Drift')
  await click('Done')
  await button('Solar Drift').waitFor()
  await click('Presets')
  await click('Custom')
  await click('Load Velvet and choir')
  await click('Done')
  assert.deepEqual((await save()).patch, tuned.patch)
  await page.reload({ waitUntil: 'networkidle' })
  assert.deepEqual((await stored()).tracks[0].patch, tuned.patch)
  assert.equal(await sound('A').inputValue(), 'velvet-tape')
  console.log(
    '✓ Add B without changing A, pair shortcuts, preview, independent edits, undo, save as preset, reload'
  )

  await click('MIDI')
  await click('Connect MIDI')
  await button('Ableton Push 2 Live Port').waitFor()
  await click('Open pads')
  await click('Chords')
  await send(144, 36, 112)
  await page.locator('[data-pad="0"].playing').waitFor()
  await cc(77, 3)
  assert.equal(await blend.inputValue(), '45')
  assert.equal(await range('Layer blend').getAttribute('aria-valuenow'), '45')
  await cc(77, 127)
  assert.equal(await blend.inputValue(), '44')
  await cc(49, 127)
  await cc(77, 1)
  await cc(49, 0)
  const shifted = await save()
  assert.equal(shifted.patch.chorus, tuned.patch.chorus + 1)
  assert.equal(shifted.patch.layer.mix, 44)
  await press(45, true)
  assert.equal(await sound('B').inputValue(), 'ice-floes')
  await press(45)
  assert.equal(await sound('A').inputValue(), 'cathedral')
  assert.equal(await sound('B').inputValue(), 'ice-floes')
  await press(44)
  await press(44, true)
  await page.locator('[data-pad="0"].playing').waitFor()
  await cc(64, 127)
  await send(128, 36, 0)
  await press(31, true)
  assert.ok(await blend.isDisabled())
  const bypassed = await save()
  assert.equal(bypassed.patch.layer.mix, 44)
  await cc(77, 2)
  assert.equal((await save()).patch.chorus, bypassed.patch.chorus + 2)
  await press(31, true)
  assert.equal(await blend.inputValue(), '44')
  await cc(64, 0)
  assert.deepEqual((await save()).notes, initial.notes)
  await press(110, true)
  await page.locator('.fx-rack').waitFor()
  const beforeFx = await save()
  await cc(77, 3)
  const afterFx = await save()
  assert.equal(afterFx.patch.layer.mix, 44)
  assert.ok(afterFx.patch.preDelay > beforeFx.patch.preDelay)
  await click('Effects channel')
  await click('B · Cathedral')
  await cc(77, 3)
  const otherFx = await save()
  assert.equal(otherFx.patch.preDelay, afterFx.patch.preDelay)
  assert.ok(otherFx.patch.layer.b.patch.preDelay > afterFx.patch.layer.b.patch.preDelay)
  console.log(
    '✓ Push 2 chord, relative encoder 7, Shift shortcuts, sustain, bypass, chorus and rack priority on A and B'
  )

  await click('Synth')
  await key('Shift+m')
  await blend.click()
  await cc(71, 1)
  await page
    .locator('.learn-bar')
    .getByText(/CC 71 → Pad blend/)
    .waitFor()
  await key('Escape')
  await cc(71, 2)
  assert.equal(await blend.inputValue(), '46')
  await key('Shift+m')
  await range('Cutoff').click()
  await cc(77, 1)
  await page
    .locator('.learn-bar')
    .getByText(/CC 77 → Cutoff/)
    .waitFor()
  await key('Escape')
  await cc(77, 2)
  const mapped = await save()
  assert.equal(mapped.patch.layer.mix, 46)
  assert.ok(mapped.patch.layer.b.patch.cutoff > otherFx.patch.layer.b.patch.cutoff)
  assert.equal(mapped.patch.cutoff, otherFx.patch.cutoff)
  await click('Remove sound B')
  await page.keyboard.down('a')
  await audible(true)
  await press(31, true)
  await button('Bypass sound B').waitFor()
  await blend.press('End')
  await audible(true)
  await page.keyboard.up('a')
  assert.equal((await save()).patch.layer.b.id, 'cathedral')
  assert.equal((await stored()).tracks.length, project.tracks.length)
  console.log(
    '✓ Learned blend target and overrides, adding a second sound to a held key from Push 2, single track'
  )

  for (const view of ['Synth', 'Pads']) {
    await click(view)
    for (const [width, height] of [
      [1440, 900],
      [1180, 720],
      [1024, 768],
      [910, 670],
      [820, 915],
      [768, 920],
      [601, 860],
      [600, 810],
      [390, 844],
      [320, 568],
    ]) {
      await page.setViewportSize({ width, height })
      const result = await page.evaluate(() => {
        const display = document.querySelector('.display-shell .display-screen').getBoundingClientRect()
        const controls = [...document.querySelectorAll('.pad-layer-display :is(button, select, input)')]
        const clipped = controls.filter(control => {
          const r = control.getBoundingClientRect()
          return (
            r.x < display.x - 1 ||
            r.right > display.right + 1 ||
            r.y < display.y - 1 ||
            r.bottom > display.bottom + 1
          )
        })
        return {
          width: document.documentElement.scrollWidth,
          clipped: clipped.map(c => c.getAttribute('aria-label')),
        }
      })
      assert.deepEqual(result, { width, clipped: [] }, view + ' ' + width)
    }
  }
  assert.deepEqual(errors, [])
  console.log('✓ Layer controls fit desktop and mobile Synth and Pads views')
} catch (error) {
  console.error(
    error,
    errors,
    await page
      .locator('body')
      .innerText()
      .catch(() => '')
  )
  process.exitCode = 1
} finally {
  await browser.close()
}
