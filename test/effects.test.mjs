import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firstLight, newProject } from '../src/model.ts'
import { parseProject } from '../src/files.ts'
import {
  renderMix,
  dry,
  divisions,
  resolveEffects,
  fxPreset,
  controlChange,
  setEffects,
  settingsFor,
  echoSeconds,
  effectTail,
  effectPresets,
} from '../src/effects.ts'
import { isTarget, rackEncoder, targetValue, switchControl } from '../src/midi/targets.ts'

const read = p => parseProject(JSON.stringify(p))

test('Legacy patches have the same dotted eighth time until edited and independent feedback', () => {
  const p = firstLight()
  const t = p.tracks[0],
    fx = resolveEffects(t.patch)
  assert.equal(fx.sync, true)
  assert.equal(echoSeconds(fx, 120), 0.375)
  assert.equal(echoSeconds(fx, 60), 0.75)
  assert.equal(fx.feedback, Math.round(18 + t.patch.delay * 0.43))
  assert.deepEqual(read(p), p)
  setEffects(t, controlChange('delay', 85))
  assert.equal(resolveEffects(t.patch).feedback, fx.feedback)
  assert.equal(t.patch.delay, 85)
  assert.equal(settingsFor(p), dry)
  assert.equal(effectTail(undefined, p.bpm), 0)
  assert.equal(effectTail({ ...t.patch, fx: false }, p.bpm), 0)
  assert.equal(effectTail({ ...t.patch, reverbOn: false, delayOn: false }, p.bpm), 0)
  assert.equal(effectTail({ ...t.patch, division: 6, feedback: 85 }, 40), 20)
  for (const [i, division] of divisions.entries())
    assert.ok(Math.abs(echoSeconds({ ...fx, division: i }, 40) - division.beats * 1.5) < 1e-8)
  const slap = resolveEffects(fxPreset('Tape slap'))
  assert.equal(echoSeconds(slap, 60), 0.105)
  assert.equal(echoSeconds(slap, 180), 0.105)
})

test('Effect sends and preset settings round trip on channels, layers and the master', () => {
  const p = firstLight()
  const channels = [...p.tracks, p.layers[2], p]
  const names = Object.keys(effectPresets)
  for (const [i, channel] of channels.entries()) setEffects(channel, fxPreset(names[i % names.length]))
  assert.deepEqual(read(p), p)
  setEffects(p.layers[2], controlChange('reverb', 100))
  assert.equal(settingsFor(p.layers[2]).reverb, 100)
  assert.notEqual(settingsFor(p).reverb, 100)
  assert.deepEqual(settingsFor(p.layers[1]), dry)
  assert.deepEqual(read(p), p)
  for (const [key, bad] of Object.entries({
    feedback: 86,
    echoTone: 250,
    roomTone: 18001,
    roomSize: 2.5,
    division: 7,
    preDelay: 201,
    milliseconds: 9,
    sync: 'yes',
    pingPong: 0,
    reverbOn: 1,
    delayOn: null,
  })) {
    const badFile = structuredClone(p)
    badFile.effects[key] = bad
    assert.throws(() => read(badFile), undefined, key)
  }
})

test('Rack MIDI encoders, bypass and per-channel sends use independent targets', () => {
  const p = newProject(),
    track = p.tracks[0]
  const s = { p, track, fxChannel: p, effects: setEffects }
  for (const id of [
    'rackPower',
    'rackDelay',
    'rackSync',
    'rackReverb',
    'rackStereo',
    'rain-delay',
    'track1-reverb',
    'output-delay',
    'rack-roomTone',
    'showEffects',
  ])
    assert.ok(isTarget(id), id)
  for (const id of ['track9-delay', 'other-reverb', 'rack-unknown']) assert.ok(!isTarget(id))
  const d = track.patch.delay
  targetValue(s, 'rack-delay', track).write(24)
  assert.equal(settingsFor(p).delay, 24)
  assert.equal(track.patch.delay, d)
  assert.equal(rackEncoder(s, 1), 'rack-division')
  switchControl(s, 'rackSync', track)
  assert.equal(rackEncoder(s, 1), 'rack-milliseconds')
  switchControl(s, 'rackPower', track)
  assert.equal(settingsFor(p).fx, false)
  switchControl(s, 'rackDelay', track)
  assert.equal(settingsFor(p).delayOn, true)
  assert.equal(settingsFor(p).fx, true)
  targetValue(s, 'rain-reverb', track).write(47)
  targetValue(s, 'track1-reverb', track).write(35)
  assert.equal(settingsFor(p.layers[0]).reverb, 47)
  assert.equal(track.patch.reverb, 35)
  assert.equal(settingsFor(p).reverb, 0)
})

test('Export includes audible effect tails without padding a short loop for silent tracks', () => {
  const p = firstLight()
  const track = p.tracks[2]
  p.tracks[0].patch = { ...p.tracks[0].patch, ...fxPreset('Night drift') }
  const clips = new Map([[track.id, { clip: { audio: {} }, offset: 0 }]])
  const mix = renderMix(p, clips)
  assert.equal(mix.tracks.length, 1)
  assert.equal(mix.tail, effectTail(track.patch, p.bpm))
  assert.ok(renderMix(p).tail > mix.tail)
  track.solo = true
  assert.equal(renderMix(p).tail, mix.tail + track.patch.release)
  p.effects = fxPreset('Wide echoes')
  assert.equal(renderMix(p, clips).tail, mix.tail + effectTail(p.effects, p.bpm))
  track.muted = true
  assert.equal(renderMix(p, clips).tracks.length, 0)
})
