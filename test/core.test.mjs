import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PRESETS,
  KITS,
  PARAMS,
  SCENES,
  MIN_PITCH,
  MAX_PITCH,
  midiHz,
  black,
  noteName,
  firstLight,
  seconds,
  steps,
  stepTime,
  swayed,
  clamp,
  hasSolo,
  audible,
  newProject,
  createTrack,
  note,
  recipe,
  settingsEqual,
  db,
  modulo,
} from '../src/model.ts'
import { parseProject, writeWav, writeMidi, duplicateProject } from '../src/files.ts'
import { noteDuration } from '../src/audio/graph.ts'

test('all factory patches have valid control values and distinct ids', () => {
  const ids = new Set()
  for (const item of [...PRESETS, ...KITS]) {
    assert.ok(!ids.has(item.id))
    ids.add(item.id)
    assert.ok(settingsEqual(recipe(item.id).patch, item.patch))
    for (const [key, { min, max }] of Object.entries(PARAMS)) {
      assert.ok(item.patch[key] >= min && item.patch[key] <= max, item.id + ' ' + key)
    }
  }
})
test('pitch, decibel and keyboard helpers', () => {
  assert.equal(midiHz(69), 440)
  assert.equal(midiHz(57), 220)
  assert.equal(noteName(60), 'C4')
  assert.equal(black(61), true)
  assert.equal(modulo(-1, 16), 15)
  assert.equal(db(0), '−∞ dB')
  assert.equal(clamp(3, 0, 2), 2)
})
test('a starter session round-trips without losing parameters or notes', () => {
  const p = firstLight()
  assert.deepEqual(parseProject(JSON.stringify(p)), p)
  assert.equal(p.tracks.length, 4)
  assert.equal(p.layers.length, SCENES.length)
  for (const t of p.tracks)
    for (const n of t.notes) {
      assert.ok(n.start >= 0 && n.start + n.length <= steps(p))
      assert.ok(n.pitch >= MIN_PITCH && n.pitch <= MAX_PITCH)
      assert.ok(noteDuration(n, p) > 0)
    }
  const copy = duplicateProject(p)
  assert.notEqual(copy.id, p.id)
  copy.tracks[0].patch.detune = 4
  assert.notEqual(copy.tracks[0].patch.detune, p.tracks[0].patch.detune)
})
test('import rejects invalid graphs, numbers, sizes, ids and note data', () => {
  const checks = [
    p => (p.bpm = 0),
    p => (p.version = 0),
    p => (p.master = 1.5),
    p => (p.bars = 33),
    p => (p.tracks = []),
    p => (p.tracks[0].patch.wave = 'custom'),
    p => (p.tracks[0].notes[0].length = 1024),
    p => (p.tracks[0].notes[1].start = -1),
    p => (p.tracks[0].id = 'rain'),
    p => (p.tracks[1].id = p.tracks[0].id),
    p => (p.tracks[0].notes[1].id = p.tracks[0].notes[0].id),
    p => (p.tracks[3].notes[0].pitch = 60),
    p => (p.tracks[0].patch.release = 1e15),
    p => (p.tracks[1].name = ' '),
    p => (p.layers[0].rate = 0),
    p => (p.layers[0].enabled = 1),
    p => (p.name = 'a'.repeat(51)),
    p => p.tracks.push(...Array(8).fill(p.tracks[1])),
  ]
  for (const change of checks) {
    const p = firstLight()
    change(p)
    assert.throws(() => parseProject(JSON.stringify(p)), /Invalid project/)
  }
})
test('solo prioritizes enabled strips while honoring mute', () => {
  const p = newProject()
  p.layers[0].solo = true
  assert.equal(hasSolo(p), false)
  p.layers[0].enabled = true
  assert.equal(hasSolo(p), true)
  assert.equal(audible(p.tracks[0], true), false)
  assert.equal(audible(p.layers[0], true), true)
  p.layers[0].muted = true
  assert.equal(audible(p.layers[0], true), false)
})
test('swing conserves two-step length and tempo', () => {
  const p = newProject()
  p.bpm = 120
  assert.equal(stepTime(p), 0.125)
  assert.equal(seconds(p), 8)
  for (const swing of [0, 30, 65]) {
    assert.equal(swayed(0, swing), 0)
    assert.equal(swayed(2, swing), 2)
    assert.ok(swayed(1, swing) < 2)
    for (let i = 1; i < steps(p); i++) assert.ok(swayed(i, swing) > swayed(i - 1, swing))
  }
})
test('WAV header, stereo interleave, offsets and bounded samples', () => {
  const source = [new Float32Array([0, 1, -1, 0.5]), new Float32Array([0.25, 2, -2, 0])]
  const b = Buffer.from(
    writeWav({ sampleRate: 44100, numberOfChannels: 2, length: 4, getChannelData: c => source[c] }, 1, 3)
  )
  assert.equal(b.toString('ascii', 0, 4), 'RIFF')
  assert.equal(b.readUInt32LE(4), b.length - 8)
  assert.equal(b.toString('ascii', 8, 12), 'WAVE')
  assert.equal(b.readUInt32LE(24), 44100)
  assert.equal(b.readUInt16LE(22), 2)
  assert.equal(b.readUInt32LE(40), 12)
  assert.deepEqual(
    [...Array(6)].map((_, i) => b.readInt16LE(44 + i * 2)),
    [32767, 32767, -32768, -32768, 16384, 0]
  )
})
test('standard MIDI export uses a conductor track and channel 10 for drums', () => {
  const p = newProject()
  p.tracks[0].notes.push(note(60, 0, 2, 1), note(60, 2, 1))
  p.tracks.push(createTrack(1, 'drums'))
  p.tracks[1].notes.push(note(36, 5))
  const b = Buffer.from(writeMidi(p))
  assert.equal(b.toString('ascii', 0, 4), 'MThd')
  assert.equal(b.readUInt16BE(8), 1)
  assert.equal(b.readUInt16BE(10), 3)
  assert.equal(b.readUInt16BE(12), 480)
  assert.ok(b.includes(Buffer.from([0x99, 36])))
  assert.ok(b.includes(Buffer.from([0x90, 60, 127])))
  let k = 14
  for (let i = 0; i < 3; i++) {
    assert.equal(b.toString('ascii', k, k + 4), 'MTrk')
    k += 8 + b.readUInt32BE(k + 4)
    assert.equal(b.readUIntBE(k - 3, 3), 0xff2f00)
  }
  assert.equal(k, b.length)
})
