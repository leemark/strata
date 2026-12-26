import { initialDevice, safeDevice } from '../src/midi/config.ts'
import { isTarget, standard, moveControl } from '../src/midi/targets.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  detectProfile,
  identifyPads,
  launchkeyLights,
  profiles,
  padCell,
  padNumber,
  gridProfile,
  launchkeyCell,
  ledValue,
  relativeDelta,
  velocity,
} from '../src/midi/profiles.ts'
import {
  cellAt,
  chordLabel,
  chordScales,
  defaultPlay,
  inScale,
  padGrid,
  scaleNames,
  snap,
} from '../src/play/layout.ts'
import { noteName } from '../src/model.ts'

test('Each grid has exactly 64 distinct addresses, including zero on the original Launchpad', () => {
  for (const profile of Object.keys(profiles).filter(gridProfile)) {
    const numbers = Array.from({ length: 64 }, (_, i) => padNumber(profile, i))
    assert.equal(new Set(numbers).size, 64)
    numbers.forEach((n, i) => {
      assert.ok(n >= 0 && n <= 127)
      assert.equal(padCell(profile, n), i)
    })
    assert.equal(
      Array.from({ length: 128 }, (_, i) => padCell(profile, i)).filter(v => v !== undefined).length,
      64
    )
  }
  for (const [p, a, b, c, d] of [
    ['push2', 36, 43, 92, 99],
    ['classic', 112, 119, 0, 7],
    ['launchpad', 11, 18, 81, 88],
    ['rack', 36, 71, 64, 99],
  ]) {
    assert.deepEqual(
      [0, 7, 56, 63].map(i => padNumber(p, i)),
      [a, b, c, d]
    )
  }
  assert.equal(ledValue('classic', 'off'), 12)
  assert.equal(ledValue('push2', 'off'), 0)
  assert.equal(padCell('push2', 0), undefined)
})
test('Device names select profiles without classifying generic keyboards as grids', () => {
  for (const [name, result] of [
    ['MIDIIN2 (Ableton Push 2)', 'push2'],
    ['Ableton Push 2 Live Port', 'push2'],
    ['Launchpad Mini MK2', 'classic'],
    ['Launchpad S', 'classic'],
    ['Launchpad', 'classic'],
    ['Launchpad MK2', 'launchpad'],
    ['LPMiniMK3 MIDI Out', 'launchpad'],
    ['LPX MIDI', 'launchpad'],
    ['Launchpad Pro MK3', 'launchpad'],
    ['Launchkey 49 MK2', 'launchkey'],
    ['Launchkey Mini MK3 MIDI Port', 'launchkey'],
    ['USB MIDI', 'keyboard'],
  ])
    assert.equal(detectProfile(name), result, name)
  assert.deepEqual(
    [36, 39, 44, 47, 40, 43, 48, 51].map(n => launchkeyCell(n)),
    [0, 3, 4, 7, 8, 11, 12, 15]
  )
  assert.equal(launchkeyCell(35), -1)
  assert.equal(launchkeyCell(39, true), 3)
  assert.equal(relativeDelta(127), -1)
  assert.equal(relativeDelta(1), 1)
  assert.equal(relativeDelta(64), -64)
  assert.ok(velocity(40, 'Soft touch') > velocity(40, 'Natural'))
  assert.ok(velocity(40, 'Firm touch') < velocity(40, 'Natural'))
  assert.equal(velocity(0, 'Fixed'), 0)
})
test('Pads stay inside MIDI range in every key, supported octave and layout', () => {
  for (const root of [0, 3, 6, 11])
    for (const scale of scaleNames)
      for (const octave of [0, 1, 3, 4]) {
        const settings = { root, scale, octave, snap: true }
        for (const mode of ['Notes', 'Chords', 'Drums', 'Steps']) {
          const cells = padGrid(settings, mode)
          for (const cell of cells) {
            assert.ok(cell.label, scale + ' ' + mode + ' ' + cell.index)
            assert.ok(cell.pitches.every(n => n >= 0 && n <= 127))
            if (
              mode === 'Notes' ||
              mode === 'Steps' ||
              (mode === 'Chords' && chordScales.includes(scale))
            )
              assert.ok(cell.pitches.every(n => inScale(n, settings)))
          }
        }
        for (let pitch = 0; pitch < 128; pitch++) assert.ok(inScale(snap(pitch, settings), settings))
      }
  assert.equal(noteName(0), 'C-1')
  assert.equal(noteName(127), 'G9')
})
test('Root, inversion, seventh, drum strength and step page all follow the same bottom-left origin', () => {
  assert.deepEqual(cellAt(defaultPlay, 'Notes', 0).pitches, [48])
  assert.deepEqual(cellAt(defaultPlay, 'Chords', 0).pitches, [48, 52, 55])
  assert.deepEqual(cellAt(defaultPlay, 'Chords', 8).pitches, [52, 55, 60])
  assert.equal(cellAt(defaultPlay, 'Chords', 1).label, 'Dm')
  assert.equal(cellAt(defaultPlay, 'Chords', 24).label, 'Cmaj7')
  assert.equal(chordLabel([64, 67, 72]), 'C/E')
  assert.equal(chordLabel([60, 60, 64, 67]), 'C')
  assert.ok(cellAt(defaultPlay, 'Drums', 0).gain > cellAt(defaultPlay, 'Drums', 56).gain)
  assert.equal(cellAt(defaultPlay, 'Steps', 63, true, 3).step, 31)
})

test('Two bottom corners resolve the layout and distinguish Launchkey banks from an 8×8', () => {
  assert.deepEqual(identifyPads(112, 119, 'keyboard'), { profile: 'classic' })
  assert.deepEqual(identifyPads(11, 18, 'classic'), { profile: 'launchpad' })
  assert.deepEqual(identifyPads(36, 47, 'keyboard'), { profile: 'launchkey', straight: false })
  assert.deepEqual(identifyPads(36, 43, 'launchkey'), { profile: 'launchkey', straight: true })
  assert.deepEqual(identifyPads(36, 43, 'push2'), { profile: 'push2' })
  assert.deepEqual(identifyPads(36, 71, 'launchpad'), { profile: 'rack' })
  assert.equal(identifyPads(35, 47, 'keyboard'), undefined)
  assert.equal(launchkeyLights('MIDIOut2 (Launchkey 49 MK2)'), true)
  assert.equal(launchkeyLights('Launchkey 49 MK3 DAW'), false)
})
test('Per-device preferences reject out-of-range and malformed browser state', () => {
  const p = safeDevice(
    {
      enabled: 'false',
      profile: 'no',
      channel: 17,
      target: 99,
      padChannel: 0,
      transpose: -40,
      curve: 'invalid',
      assignments: [
        null,
        {},
        { target: 'toString', kind: 'cc', channel: 1, number: 7 },
        { target: 'master', kind: 'note', channel: 4, number: 128 },
      ],
    },
    'Launchkey MK2 InControl'
  )
  assert.deepEqual(p, initialDevice('Launchkey MK2 InControl'))
  assert.equal(p.enabled, false)
  assert.equal(initialDevice('MIDIIN2 (Launchkey MK2)').enabled, false)
  assert.equal(initialDevice('MIDIIN2 (Ableton Push 2)').enabled, true)
  for (const id of [
    'toString',
    '__proto__',
    'constructor',
    'track9-volume',
    'track0-pan',
    'sample9-pan',
    'track1-missing',
  ])
    assert.equal(isTarget(id), false, id)
  for (const id of [
    'play',
    'mute',
    'master',
    'track8-volume',
    'sample6-pan',
    'rain-volume',
    'cutoff',
    'hold',
  ])
    assert.equal(isTarget(id), true, id)
})
test('CC maps honor the specific controller and preserve relative motion across the control range', () => {
  assert.equal(standard('keyboard', 'synth', 74, 1), 'cutoff')
  assert.equal(standard('push2', 'synth', 74, 1), 'release')
  assert.equal(standard('push2', 'drums', 74, 1), 'pan')
  assert.equal(standard('launchkey', 'synth', 21, 1), 'cutoff')
  assert.equal(standard('launchkey', 'synth', 7, 1), 'master')
  assert.equal(standard('launchkey', 'synth', 47, 1), 'track7-volume')
  assert.equal(standard('classic', 'synth', 104, 1), 'octaveUp')
  let current = 2000
  const control = {
    info: { min: 40, max: 20000, log: true, step: 1 },
    get value() {
      return current
    },
    write: v => {
      current = v
    },
    format: String,
  }
  moveControl(control, 1, true, 'cutoff')
  assert.ok(current > 2000 && current < 2200)
  moveControl(control, 127, true, 'cutoff')
  assert.ok(Math.abs(current - 2000) < 2)
  moveControl(control, 127, false, 'cutoff')
  assert.equal(current, 20000)
  moveControl(control, 5, true, 'cutoff')
  assert.equal(current, 20000)
  moveControl(control, 0, false, 'cutoff')
  assert.equal(current, 40)
})
