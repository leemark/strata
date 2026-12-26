import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Launcher } from '../src/session/launcher.ts'
import { SessionClock, nextBoundary } from '../src/session/clock.ts'
import {
  initializeClips,
  clipAt,
  cloneClip,
  putClip,
  repeatNotes,
  renderClips,
  slicePattern,
  nextEmpty,
} from '../src/session/clips.ts'
import { firstLight, newProject, note, uid } from '../src/model.ts'
import { parseProject } from '../src/files.ts'
import { projectAudio, validateSize } from '../src/audio/samples.ts'
import { sessionCell, sceneButton, sideButton, padNumber } from '../src/midi/profiles.ts'
import { slotLight } from '../src/midi/lights.ts'
import { standard } from '../src/midi/targets.ts'

const initial = () => {
  const p = firstLight()
  initializeClips(p)
  return p
}
const roundTrip = p => parseProject(JSON.stringify(p))
test('First Light clips use independent IDs, preserve the roll and initialize only once', () => {
  const p = firstLight(),
    roll = structuredClone(p)
  initializeClips(p)
  assert.equal(p.sceneNames.length, 8)
  assert.deepEqual(
    p.tracks.map(t => t.notes),
    roll.tracks.map(t => t.notes)
  )
  assert.equal(
    p.tracks.reduce((n, t) => n + t.clips.length, 0),
    11
  )
  const serialized = JSON.stringify(p)
  initializeClips(p)
  assert.equal(JSON.stringify(p), serialized)
  assert.deepEqual(roundTrip(p), p)
  assert.deepEqual(roundTrip(roll), roll)
  const blank = newProject()
  initializeClips(blank)
  assert.equal(blank.tracks[0].clips, undefined)
  const t = blank.tracks[0]
  t.notes = [note(65, 1, 2), note(60, 15, 2)]
  const cut = slicePattern(t, 0, 1)
  assert.equal(cut.notes[1].length, 1)
  putClip(t, cut)
  putClip(t, cloneClip(cut, 1))
  assert.deepEqual(roundTrip(blank), blank)
  assert.equal(nextEmpty(t), 2)
})

test('Corrupt slot data cannot enter the scheduler or collide with asset IDs', () => {
  const p = initial()
  for (const fn of [
    c => (c.scene = 8),
    c => (c.scene = 1),
    c => (c.scene = 1.1),
    c => (c.bars = 0),
    c => (c.bars = 33),
    c => (c.notes = []),
    c => (c.notes[0].length = 65),
    c => (c.notes[1].id = c.notes[0].id),
    c => (c.audio = {}),
    c => (c.id = 'rain'),
  ]) {
    const copy = structuredClone(p)
    fn(copy.tracks[0].clips[0])
    assert.throws(() => roundTrip(copy), /Invalid project/)
  }
  const t = p.tracks[0]
  const clip = {
    name: 'Voice',
    id: uid(),
    scene: 6,
    bars: 2,
    notes: [],
    audio: { id: 'file-abc', duration: 4, peaks: [0, 100], size: 19000000 },
  }
  putClip(t, clip)
  putClip(t, cloneClip(clip, 7))
  assert.equal(projectAudio(p).length, 1)
  assert.deepEqual(roundTrip(p), p)
  assert.throws(() => validateSize(p, 35000000, true), /24 MB/)
  const large = structuredClone(p)
  putClip(large.tracks[1], { ...cloneClip(clip, 7), audio: { ...clip.audio, id: 'file-xyz' } })
  assert.throws(() => validateSize(large, 19000000, true), /48 MB/)
  t.clips.at(-1).audio = { ...clip.audio, duration: 1 }
  assert.throws(() => roundTrip(p), /Conflicting/)
  clip.audio.id = 'rain'
  assert.throws(() => roundTrip(p), /recording/)
})

test('Scene transitions are bar-aligned, respect empty stops and switch without early UI changes', () => {
  const p = initial(),
    c = new SessionClock()
  const [synth, pluck, bass, kit] = p.tracks
  assert.equal(c.source(synth, 64), undefined)
  assert.equal(nextBoundary(15.975, 16), 16)
  assert.equal(nextBoundary(16, 16), 32)
  assert.equal(nextBoundary(14, 4), 16)
  c.scene(p, 0, 16)
  assert.equal(c.source(synth, 15), undefined)
  assert.equal(c.source(kit, 16).step, 0)
  assert.equal(c.status(kit, 0, 15.99), 'queued')
  assert.equal(c.advance(15.99), false)
  assert.equal(c.advance(16), true)
  assert.equal(c.status(kit, 0, 16), 'playing')
  assert.equal(c.source(bass, 142).step, 62)
  c.scene(p, 1, 144)
  assert.equal(c.status(kit, 0, 129), 'stopping')
  assert.equal(c.source(synth, 143).clip.scene, 0)
  assert.equal(c.source(synth, 144).clip.scene, 1)
  assert.equal(c.source(kit, 144), null)
  assert.equal(c.advance(144.01), true)
  assert.equal(c.active.size, 2)
  assert.equal(c.source(pluck, 192).step, 16)
  c.cue(kit.id, 0, 196)
  c.advance(200)
  assert.equal(c.source(kit, 208).step, 12)
  assert.equal(c.source(pluck, 208).step, 0)
  const snap = c.snapshot(p)
  assert.equal(snap.get(synth.id).offset, -52)
  assert.equal(snap.get(kit.id).offset, 0)
  const mix = renderClips(p, snap, 4)
  assert.equal(mix.tracks[2].notes.length, 0)
  assert.equal(mix.tracks[3].notes.length, kit.notes.length)
  assert.deepEqual(roundTrip(mix), mix)
  kit.clips = []
  c.prune(p)
  assert.equal(c.active.has(kit.id), false)
  c.reset()
  assert.equal(c.enabled, false)
})

test('Count-in, held notes, velocity, duplicate pitches, quantized length, automatic looping and overdub', () => {
  const p = initial(),
    clock = new SessionClock(),
    t = p.tracks[0]
  const gate = { track: t.id, pitch: 60, velocity: 0.55 }
  const take = clock.begin(t, 5, 1, 16, true, 'push')
  clock.strike(gate, 12)
  clock.strike({ ...gate, track: 'other' }, 18)
  assert.equal(take.changes, 0)
  clock.strike(gate, 15.8)
  assert.equal(clock.status(t, 5, 15), 'armed')
  clock.advance(16)
  assert.equal(clock.status(t, 5, 16), 'recording')
  clock.release(gate, 18.6)
  const [n] = take.clip.notes
  assert.equal(n.length, 3)
  assert.equal(n.velocity, 0.55)
  assert.equal(n.start, 0)
  clock.strike(gate, 31.9)
  clock.strike({ ...gate, velocity: 0.66 }, 31.99, 1)
  clock.strike(gate, 32)
  assert.equal(take.clip.notes.length, 2)
  assert.equal(take.clip.notes[1].length, 1)
  assert.equal(take.clip.notes[1].velocity, 0.66)
  assert.equal(clock.source(t, 31), null)
  assert.equal(clock.source(t, 32).clip.id, take.clip.id)
  const done = clock.finish(32.15)
  putClip(t, done.clip)
  assert.equal(clock.source(t, 32).step, 0)
  assert.equal(clock.source(t, 80).step, 0)
  assert.equal(t.notes.length, 16)
  const before = structuredClone(done.clip)
  const overdub = clock.begin(t, 5, 4, 48, false)
  assert.equal(overdub.end, 64)
  clock.advance(48)
  clock.strike({ ...gate, pitch: 62 }, 49.96)
  assert.deepEqual(clock.source(t, 50).clip, before)
  const copy = clock.finish(64).clip
  assert.equal(copy.notes.length, 3)
  assert.equal(copy.notes[2].length, 14)
  assert.deepEqual(clipAt(t, 5), before)
  putClip(t, copy)
  assert.deepEqual(roundTrip(p), p)
  assert.equal(repeatNotes(copy, 4).length, 12)
  clock.begin(t, 6, 2, 80, true)
  clock.finish(75, true)
  assert.equal(clock.queued.size, 0)
  assert.equal(clock.active.get(t.id).scene, 5)
})

test('Every physical grid pad and edge button maps to exactly one Session coordinate', () => {
  for (const layout of ['push2', 'classic', 'launchpad', 'rack', 'linear']) {
    for (let column = 0; column < 8; column++)
      for (let row = 0; row < 8; row++) {
        const n = padNumber(layout, (7 - row) * 8 + column)
        assert.deepEqual(sessionCell(layout, n), { column, row })
        assert.equal(sceneButton(layout, 144, n), undefined)
      }
    if (layout === 'linear') continue
    for (let row = 0; row < 8; row++) {
      const side = sideButton(layout, row)
      assert.equal(sceneButton(layout, side.status, side.number), row)
    }
  }
  assert.deepEqual(sessionCell('push2', 92), { column: 0, row: 0 })
  assert.deepEqual(sessionCell('classic', 119), { column: 7, row: 7 })
  assert.deepEqual(sessionCell('launchpad', 11), { column: 0, row: 7 })
  assert.equal(sceneButton('launchpad', 144, 89), 0)
  assert.equal(sceneButton('launchpad', 176, 19), 7)
  assert.equal(sceneButton('classic', 144, 120), 7)
  assert.equal(sceneButton('push2', 176, 43), 0)
  assert.equal(sceneButton('push2', 176, 36), 7)
  assert.equal(standard('push2', 'synth', 51, 1), 'showSession')
  assert.equal(standard('classic', 'synth', 108, 1), 'showSession')
  assert.equal(standard('launchpad', 'synth', 95, 1), 'showSession')
  assert.equal(slotLight('classic', 'empty', false, 0), 12)
  assert.equal(slotLight('classic', 'recording', true, 0), 15)
  assert.equal(slotLight('push2', 'recording', true, 0), 127)
  assert.equal(slotLight('push2', 'playing', true, 0), 126)
  assert.notEqual(slotLight('push2', 'queued', false, 0), slotLight('push2', 'queued', true, 0))
})

test('A slow audio decode cannot override newer pads or restart a stopped column', async () => {
  const p = initial()
  const track = p.tracks[0],
    other = p.tracks[1]
  const audio = { id: 'file-abc', size: 2400, peaks: [20, 50], duration: 1 }
  putClip(track, { id: uid(), name: 'Sound', bars: 1, scene: 4, notes: [], audio })
  putClip(other, { id: uid(), name: 'Sound 2', bars: 1, scene: 4, notes: [], audio })
  const session = new SessionClock()
  const jobs = []
  const engine = {
    session,
    ctx: {},
    unlock: () => true,
    boundary: () => 16,
    rawStep: () => 1,
    gridChanged() {},
    playing: true,
    loops: {
      buffers: new Map(),
      load() {
        const job = Promise.withResolvers()
        jobs.push(job)
        return job.promise
      },
    },
  }
  const studio = {
    p,
    engine,
    view: 'Session',
    emit() {},
    select() {},
    notify(message) {
      assert.fail(message)
    },
  }
  const launcher = new Launcher(studio)
  const complete = async () => {
    for (const job of jobs.splice(0)) job.resolve({})
    await new Promise(resolve => setImmediate(resolve))
  }
  launcher.trigger(track, 4)
  assert.equal(launcher.loading, true)
  assert.equal(launcher.status(track, 4, 1), 'queued')
  launcher.trigger(track, 0)
  await complete()
  assert.equal(session.queued.get(track.id).scene, 0)
  session.reset()
  launcher.trigger(track, 4)
  launcher.trigger(track, 4)
  assert.equal(launcher.loading, false)
  await complete()
  assert.equal(session.rolling, false)
  launcher.launchScene(4)
  launcher.stopTrack(track)
  await complete()
  assert.equal(session.queued.has(track.id), false)
  assert.equal(session.queued.get(other.id).scene, 4)
  launcher.trigger(track, 4)
  launcher.stopPending()
  await complete()
  assert.equal(session.queued.has(track.id), false)
})

test('An early finish keeps quantized notes inside the shortened clip', () => {
  const p = initial(),
    track = p.tracks[0]
  const session = new SessionClock(),
    engine = { session, playing: true, rawStep: () => 15.8 }
  const launcher = new Launcher({ p, engine, emit() {}, notify() {} })
  const take = session.begin(track, 6, 4, 0, false)
  const gate = { track: track.id, pitch: 57, velocity: 0.8 }
  session.strike(gate, 15.8)
  launcher.finish()
  session.release(gate, 16.1)
  assert.equal(take.clip.bars, 1)
  assert.equal(take.clip.notes[0].start, 15)
  assert.equal(take.clip.notes[0].length, 1)
  putClip(track, session.finish(16.1).clip)
  assert.deepEqual(roundTrip(p), p)
})
