import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
  headless: true,
  args: ['--disable-dev-shm-usage', '--no-sandbox'],
})
const tab = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
tab.on('pageerror', err => errors.push(err.message))
await tab.addInitScript(() => {
  const port = {
    id: 'port0',
    name: 'Test keys',
    manufacturer: 'Virtual',
    type: 'input',
    state: 'connected',
    onmidimessage: null,
  }
  const midi = { inputs: new Map([[port.id, port]]), onstatechange: null }
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: async () => midi })
  window.testInput = bytes => port.onmidimessage?.({ data: new Uint8Array(bytes), target: port })
  window.unplug = () => {
    midi.inputs.delete(port.id)
    port.state = 'disconnected'
    midi.onstatechange?.({ port })
  }
})
const send = (...bytes) => tab.evaluate(data => window.testInput(data), bytes)
const click = name => tab.getByRole('button', { name, exact: true }).click()
const value = async name =>
  Number(await tab.getByRole('slider', { name, exact: true }).getAttribute('aria-valuenow'))
const note = tab.locator('[data-note="62"].playing')
tab.setDefaultTimeout(12000)
try {
  await tab.goto(process.env.APP_URL || 'http://127.0.0.1:3000/', { waitUntil: 'networkidle' })
  await click('MIDI')
  await click('Connect MIDI')
  await tab.getByText('Test keys').waitFor()
  await click('Close')
  await send(0x91, 62, 92)
  await note.waitFor()
  await send(0xb1, 64, 127)
  await send(0x81, 62, 0)
  await tab.waitForTimeout(100)
  assert.equal(await note.count(), 1)
  await send(0xb1, 64, 0)
  await note.waitFor({ state: 'hidden' })
  await send(0xe1, 0, 96)
  await send(0xb1, 1, 64)
  assert.equal(await value('Pitch bend'), 0.5)
  assert.ok(Math.abs((await value('Modulation')) - 64 / 127) < 0.01)
  console.log('✓ Virtual MIDI note on/off, sustain, pitch bend and modulation')
  await send(0x91, 62, 90)
  await note.waitFor()
  await send(0x91, 62, 0)
  await note.waitFor({ state: 'hidden' })
  await send(0x91, 62, 90)
  await note.waitFor()
  await tab.keyboard.down('a')
  const key = tab.locator('[data-note="60"].playing')
  await key.waitFor()
  await send(0xb1, 64, 127)
  await send(0x91, 65, 74)
  await send(0x81, 65, 0)
  await tab.evaluate(() => window.unplug())
  await tab.getByRole('button', { name: 'MIDI waiting' }).waitFor()
  await note.waitFor({ state: 'hidden', timeout: 3000 })
  await tab.locator('[data-note="65"].playing').waitFor({ state: 'hidden' })
  assert.equal(await key.count(), 1)
  await tab.keyboard.up('a')
  await key.waitFor({ state: 'hidden' })
  assert.equal(await value('Pitch bend'), 0)
  assert.equal(await value('Modulation'), 0)
  assert.deepEqual(errors, [])
  console.log('✓ Zero velocity releases a key and disconnecting silences held notes')
} finally {
  await browser.close()
}
