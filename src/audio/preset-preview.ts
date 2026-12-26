import { createTrack, clamp } from '../model.ts'
import type { Preset, Track } from '../model.ts'
import { Channel } from './graph.ts'
import type { Graph } from './graph.ts'
import { RoomBank } from './effects.ts'

// Listen through the master fader and limiter without touching any project
// channel, transport state, recorded notes or the project's effects tails.
export function previewPreset(
  graph: Graph,
  preset: Preset,
  kind: Track['kind'],
  bpm: number,
  finished: () => void
) {
  const { ctx } = graph
  const output = ctx.createGain()
  output.connect(graph.master)
  const rooms = new RoomBank(output)
  const track = createTrack(0, kind, preset)
  const patch = preset.patch
  const channel = new Channel(ctx, track, output, rooms, graph.noise, false)
  channel.apply(track, bpm, false, true)
  const drums = kind === 'drums'
  const second = patch.layer?.enabled ? patch.layer.b.patch : undefined
  const chord =
    !drums &&
    (second?.poly || (patch.poly && (preset.category === 'Pad' || patch.texture || patch.attack >= 0.1)))
  const pitches = drums ? [36] : chord ? [48, 55, 64] : [60]
  const hold = drums
    ? 0.2
    : patch.layer
      ? 6
      : chord
        ? Math.max(2.5, patch.attack + 1.7)
        : patch.attack + 0.75
  const start = ctx.currentTime + 0.01
  for (const pitch of pitches) channel.trigger(pitch, chord ? 0.61 : 0.75, start, hold)
  const tail = drums ? 0.85 : clamp(Math.max(patch.release, second?.release ?? 0) * 0.45, 0.65, 2.5)
  output.gain.setTargetAtTime(0, start + hold + tail, 0.085)

  function dispose() {
    output.disconnect()
    channel.dispose()
    rooms.dispose()
  }
  const timer = window.setTimeout(
    () => {
      dispose()
      finished()
    },
    (hold + tail + 0.55) * 1000
  )
  return {
    update(sound: Track, tempo: number) {
      channel.apply({ ...track, patch: sound.patch }, tempo, false)
    },
    stop() {
      window.clearTimeout(timer)
      const t = ctx.currentTime
      output.gain.cancelScheduledValues(t)
      output.gain.setTargetAtTime(0, t, 0.007)
      window.setTimeout(dispose, 65)
    },
  }
}
