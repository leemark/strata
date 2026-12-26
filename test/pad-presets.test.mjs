import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, KITS, createTrack, newProject, recipe, settingsEqual } from '../src/model.ts'
import { parseProject } from '../src/files.ts'
import { harmonics, textures, textureValue, textureParams, textureControls } from '../src/textures.ts'
import { isTarget, targetValue, moveControl, titleFor } from '../src/midi/targets.ts'

const additions = PRESETS.filter(p => p.category === 'Pad' && p.patch.texture)
const read = p => parseProject(JSON.stringify(p))

test('The new pads are contiguous, polyphonic and preserve original program positions', () => {
  assert.deepEqual(
    PRESETS.slice(0, 16).map(p => p.id),
    [
      'solar',
      'glass',
      'horizon',
      'bloom',
      'hollow',
      'sub',
      'analog',
      'mist',
      'prism',
      'brass',
      'rubber',
      'cloud',
      'felt',
      'tape',
      'carbon',
      'droplet',
    ]
  )
  assert.equal(additions.length, 16)
  assert.deepEqual(PRESETS.slice(16, 32), additions)
  assert.equal(new Set(PRESETS.map(p => p.name)).size, PRESETS.length)
  assert.deepEqual(new Set(additions.map(p => p.patch.texture)), new Set(textures))
  for (const { id, description, patch } of additions) {
    assert.ok(description, id)
    assert.ok(patch.poly && patch.release > 1 && patch.sustain >= 50, id)
    assert.ok(harmonics[patch.texture].some(n => n > 0))
    for (const key of textureControls) {
      const { min, max, step } = textureParams[key]
      assert.ok(patch[key] >= min && patch[key] <= max, id + ' ' + key)
      assert.ok(Math.abs(Math.round(patch[key] / step) * step - patch[key]) < 1e-6, id + ' ' + key)
    }
    const project = newProject()
    project.tracks = [createTrack(0, 'synth', recipe(id))]
    assert.deepEqual(read(project), project)
  }
})

test('Texture data is optional, copied into a track, editable and validated on import', () => {
  const project = newProject()
  const original = structuredClone(project)
  assert.deepEqual(read(project), original)
  const patch = project.tracks[0].patch
  assert.equal(patch.texture, undefined)
  patch.texture = 'Air'
  assert.equal(textureValue(patch, 'blend'), textureParams.blend.initial)
  assert.ok(!settingsEqual(patch, PRESETS[0].patch))
  assert.deepEqual(read(project), project)
  for (const [key, value] of [
    ['texture', 'Unknown'],
    ['texture', 'constructor'],
    ['texture', null],
    ['motion', -1],
    ['motion', 101],
    ['blend', '50'],
    ['blend', 101],
    ['rate', 0],
    ['rate', 3.1],
  ]) {
    const bad = structuredClone(project)
    bad.tracks[0].patch[key] = value
    assert.throws(() => read(bad), /Invalid project/, key)
  }
})

test('Texture MIDI controls change only the addressed synth and respect their ranges', () => {
  const track = createTrack(0, 'synth', additions[0])
  const s = {
    trackEdit: (edit, _, id) => {
      assert.equal(id, track.id)
      edit(track)
    },
  }
  for (const key of textureControls) {
    assert.ok(isTarget(key))
    assert.match(titleFor(key), /^Texture /)
    assert.equal(targetValue(s, key, createTrack(1, 'drums', KITS[0])), undefined)
    assert.equal(targetValue(s, key, createTrack(1)), undefined)
    const { min, max } = textureParams[key]
    moveControl(targetValue(s, key, track), 127, false, key)
    assert.equal(track.patch[key], max)
    moveControl(targetValue(s, key, track), 0, false, key)
    assert.equal(track.patch[key], min)
    moveControl(targetValue(s, key, track), 1, true, key)
    assert.ok(track.patch[key] > min)
  }
  assert.ok(!settingsEqual(track.patch, additions[0].patch))
})
