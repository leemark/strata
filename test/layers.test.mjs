import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTrack, newProject, note, PRESETS, recipe, settingsEqual } from '../src/model.ts'
import { parseProject } from '../src/files.ts'
import {
  editedTone,
  makeLayer,
  layerGains,
  pairedPatch,
  pairs,
  padBank,
  adjacentPad,
  suggestedPad,
} from '../src/pad-layers.ts'
import { effectTail, renderMix, setEffects, settingsFor } from '../src/effects.ts'
import {
  isTarget,
  moveControl,
  performanceControls,
  standard,
  targetValue,
} from '../src/midi/targets.ts'

const reload = p => parseProject(JSON.stringify(p))
const layered = (pair = pairs[0]) => {
  const track = createTrack(0, 'synth', pair.a)
  track.patch = pairedPatch(pair)
  return track
}

test('Two full pad patches travel in a single track, without changing the factory bank', () => {
  const library = structuredClone(PRESETS)
  assert.equal(padBank.length, 20)
  for (const pair of pairs) {
    const track = layered(pair)
    const before = newProject()
    before.tracks = [track]
    const restored = reload(before)
    assert.deepEqual(restored, before)
    assert.ok(settingsEqual(restored.tracks[0].patch, track.patch))
    assert.equal(track.patch.layer.a.name, pair.a.name)
    assert.equal(track.patch.layer.b.name, pair.b.name)
    assert.deepEqual(track.patch.layer.b.patch, pair.b.patch)
    const primary = { ...track.patch }
    delete primary.layer
    assert.deepEqual(primary, pair.a.patch)
    assert.ok(!settingsEqual(primary, track.patch))
    assert.equal(editedTone(track, track.id), track.patch.layer.b.patch)
    assert.equal(editedTone(track), track.patch)
    setEffects(track, { reverb: 13 }, track.id)
    assert.equal(settingsFor(track, track.id).reverb, 13)
    assert.equal(settingsFor(track).reverb, pair.a.patch.reverb)
    assert.ok(!settingsEqual(restored.tracks[0].patch, track.patch))
    track.patch.layer.enabled = false
    assert.equal(editedTone(track, track.id), track.patch)
    assert.deepEqual(reload(before), before)
  }
  assert.deepEqual(PRESETS, library)
})

test('Invalid balance, malformed second sound, nested layers and layered drums are rejected', () => {
  const p = newProject()
  const t = layered()
  p.tracks = [t]
  for (const bad of [-1, 101, 0.1, '50', null]) {
    t.patch.layer.mix = bad
    assert.throws(() => reload(p), /Invalid project/)
  }
  for (const edit of [
    layer => (layer.b.patch.filter = 'evil'),
    layer => (layer.b.patch.layer = structuredClone(layer)),
    layer => (layer.enabled = 'false'),
    layer => (layer.b.name = ''),
    layer => (layer.a.id = '../track'),
    layer => (layer.b.patch.texture = 'unlisted'),
  ]) {
    t.patch = pairedPatch(pairs[0])
    edit(t.patch.layer)
    assert.throws(() => reload(p), /Invalid project/)
  }
  t.kind = 'drums'
  t.patch = pairedPatch(pairs[0])
  assert.throws(() => reload(p), /Invalid project/)
  assert.throws(() => makeLayer(pairs[0].a, { ...pairs[0].b, patch: t.patch }), /single/)
})

test('Crossfade maintains power, selects each endpoint exactly and preserves bypassed mix', () => {
  const layer = layered().patch.layer
  assert.deepEqual(layerGains(), [1, 0])
  let previous = -1
  for (let i = 0; i <= 100; i++) {
    layer.mix = i
    const [a, b] = layerGains(layer)
    assert.ok(Math.abs(a * a + b * b - 1) < 1e-12)
    assert.ok(previous < b)
    previous = b
    if (i === 0) assert.deepEqual([a, b], [1, 0])
    if (i === 100) assert.deepEqual([a, b], [0, 1])
    if (i === 50) assert.ok(Math.abs(a - b) < 1e-12)
  }
  layer.enabled = false
  assert.deepEqual(layerGains(layer), [1, 0])
  assert.equal(layer.mix, 100)
})

test('Push 2 encoder 7 targets only the layered instrument and Shift retains chorus', () => {
  const t = layered(),
    solo = createTrack(1),
    drums = createTrack(2, 'drums')
  const map = (track, cc = 77, shift = false) => standard('push2', track.kind, cc, 1, track, shift)
  assert.ok(isTarget('padBlend'))
  assert.equal(map(solo), 'chorus')
  assert.equal(map(drums), 'chorus')
  assert.equal(map(t), 'padBlend')
  assert.equal(map(t, 77, true), 'chorus')
  assert.equal(map(t, 31, true), 'padLayer')
  assert.equal(map(t, 31), 'layout')
  assert.equal(map(t, 45, true), 'nextPadB')
  assert.equal(map(t, 44, true), 'previousPadB')
  assert.equal(map(t, 45), 'next')
  assert.equal(performanceControls(t)[6], 'padBlend')
  assert.equal(performanceControls(solo)[6], 'chorus')
  const s = {
    trackEdit(edit, _, id) {
      assert.equal(id, t.id)
      edit(t)
    },
  }
  const target = () => targetValue(s, 'padBlend', t)
  const turn = (raw, relative = true) => moveControl(target(), raw, relative, 'padBlend')
  assert.equal(turn(1), 43)
  assert.equal(turn(127), 42)
  assert.equal(turn(127, false), 100)
  assert.equal(turn(5), 100)
  assert.equal(turn(0, false), 0)
  assert.equal(turn(125), 0)
  assert.equal(turn(64, false), 50)
  assert.equal(t.patch.chorus, pairs[0].a.patch.chorus)
  assert.equal(targetValue(s, 'padBlend', solo), undefined)
  assert.equal(targetValue(s, 'padBlend', drums), undefined)
  t.patch.layer.enabled = false
  assert.equal(target(), undefined)
  assert.equal(map(t), 'chorus')
})

test('Browsing one pad skips the other and wraps without picking another pair', () => {
  for (const p of padBank) {
    const b = suggestedPad(p.id)
    assert.notEqual(p.id, b.id)
    let current = p
    const seen = new Set()
    for (let i = 0; i < 19; i++) {
      seen.add(current.id)
      current = adjacentPad(current.id, b.id, 1)
    }
    assert.equal(current.id, p.id)
    assert.equal(seen.size, 19)
    assert.ok(!seen.has(b.id))
    assert.equal(adjacentPad(adjacentPad(p.id, b.id, -1).id, b.id, 1).id, p.id)
  }
  assert.equal(adjacentPad('custom', 'solar', 1), recipe('velvet-tape'))
})

test('Bounce lengths follow the audible release and effects, including clips and bypass', () => {
  const p = newProject()
  const t = layered()
  p.tracks = [t]
  t.notes = [note(60, 0, 12)]
  const a = t.patch,
    b = a.layer.b.patch
  const tail = part => Math.min(24, part.release + effectTail(part, p.bpm))
  assert.ok(tail(b) > tail(a))
  assert.equal(renderMix(p).tail, tail(b))
  a.layer.mix = 100
  assert.equal(renderMix(p).tail, tail(b))
  a.layer.mix = 0
  assert.equal(renderMix(p).tail, tail(a))
  a.layer.mix = 72
  a.layer.enabled = false
  assert.equal(renderMix(p).tail, tail(a))
  a.layer.enabled = true
  assert.equal(renderMix(p, new Map([[t.id, { clip: { audio: {} } }]])).tail, effectTail(a, p.bpm))
  t.muted = true
  assert.equal(renderMix(p).tail, 0)
})
