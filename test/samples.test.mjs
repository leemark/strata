import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createSample,
  decodeFile,
  loopBuffer,
  peaksOf,
  validateSize,
  MAX_SAMPLE_BYTES,
  MAX_FILES,
} from '../src/audio/samples.ts'
import { newProject, newLayer } from '../src/model.ts'
import { parseSession } from '../src/files.ts'

function createBuffer(numberOfChannels, length, sampleRate) {
  const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
  return {
    numberOfChannels,
    length,
    sampleRate,
    duration: length / sampleRate,
    getChannelData: c => channels[c],
  }
}
const context = { createBuffer }
const input = createBuffer(2, 10, 10)
input.getChannelData(0).set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
input.getChannelData(1).set([9, 8, 7, 6, 5, 4, 3, 2, 1, 0])

test('sample trims and reverse preserve channel separation and the source', () => {
  assert.equal(loopBuffer(context, input, { start: 0, end: 1, reverse: false, fade: 0 }), input)
  const cut = { start: 0.2, end: 0.8, reverse: false, fade: 0 }
  const forward = loopBuffer(context, input, cut)
  assert.deepEqual([...forward.getChannelData(0)], [2, 3, 4, 5, 6, 7])
  const reversed = loopBuffer(context, input, { ...cut, reverse: true })
  assert.deepEqual([...reversed.getChannelData(0)], [7, 6, 5, 4, 3, 2])
  assert.deepEqual([...reversed.getChannelData(1)], [2, 3, 4, 5, 6, 7])
  assert.deepEqual([...input.getChannelData(0)], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
})
test('the loop crossfade overlaps the tail and head, then rejoins the next sample', () => {
  const b = loopBuffer(context, input, { start: 0, end: 1, reverse: false, fade: 0.3 })
  assert.equal(b.length, 7)
  const data = b.getChannelData(0)
  assert.deepEqual([...data.slice(0, 5)], [3, 4, 5, 6, 7])
  assert.ok(Math.abs(data[5] - 9 * Math.SQRT1_2) < 1e-6)
  assert.equal(data.at(-1), 2)
})
test('peaks are scaled, bounded and finite for silence', () => {
  const b = createBuffer(2, 48000, 48000)
  assert.deepEqual(peaksOf(b), Array(240).fill(0))
  b.getChannelData(0).set([0.4], 0)
  b.getChannelData(0).set([0.2], 1000)
  const sample = createSample({ name: 'Balcony.WAV', size: 400 }, b)
  assert.equal(sample.name, 'Balcony')
  assert.equal(sample.peaks[0], 100)
  assert.equal(sample.peaks[5], 50)
  assert.equal(sample.duration, 1)
})
test('audio project metadata round-trips, with safe duration, size and fade bounds', () => {
  const p = newProject()
  const id = 'file-new'
  const sample = createSample({ name: 'porch.wav', size: 2048 }, createBuffer(2, 48000, 48000))
  p.layers.push({ ...newLayer(id), sample })
  assert.deepEqual(parseSession(p), p)
  for (const values of [
    { fade: 0.8 },
    { duration: 121 },
    { size: 0 },
    { size: MAX_SAMPLE_BYTES + 1 },
    { end: 2 },
    { start: -1 },
  ]) {
    const altered = structuredClone(p)
    Object.assign(altered.layers.at(-1).sample, values)
    assert.throws(() => parseSession(altered), /Invalid project/)
  }
  const large = {
    layers: [{ sample: { size: MAX_SAMPLE_BYTES } }, { sample: { size: MAX_SAMPLE_BYTES } }],
  }
  validateSize(large)
  assert.throws(() => validateSize(large, 1), /48 MB/)
  assert.throws(() => validateSize({ layers: Array(MAX_FILES).fill({ sample }) }, 1), /six imported/)
})
test('oversize audio is rejected before decoding', async () => {
  await assert.rejects(() => decodeFile(null, { size: MAX_SAMPLE_BYTES + 1 }), /24 MB/)
})
