import { modulo } from '../model.ts'
import type { ClipAudio } from '../model.ts'
import { decodeFile, originalFile } from './samples.ts'
import type { Voice } from './graph.ts'

// Play a clip against the absolute transport. A rate change keeps the phase
// intact even if tempo is adjusted while a recording is sounding.
export function playLoop(
  ctx: BaseAudioContext,
  output: AudioNode,
  buffer: AudioBuffer,
  at: number,
  seconds: number,
  offset = 0,
  stop?: number
) {
  const source = ctx.createBufferSource()
  const level = ctx.createGain()
  source.buffer = buffer
  source.loop = true
  source.playbackRate.value = buffer.duration / seconds
  source.connect(level).connect(output)
  level.gain.setValueAtTime(0, at)
  level.gain.linearRampToValueAtTime(1, at + 0.004)
  source.onended = () => level.disconnect()
  source.start(at, modulo(offset, 1) * buffer.duration)
  const voice: Voice & { rate: (length: number, time: number) => void } = {
    pitch: -1,
    start: at,
    end: Infinity,
    rate(length, time) {
      source.playbackRate.setValueAtTime(buffer.duration / length, time)
    },
    release(time) {
      if (voice.end <= time) return
      voice.end = time
      if (time <= at) {
        level.gain.cancelScheduledValues(at)
        level.gain.setValueAtTime(0, at)
        source.stop(at)
        return
      }
      const fade = Math.max(at, time - 0.006, ctx.currentTime)
      level.gain.cancelScheduledValues(fade)
      level.gain.setValueAtTime(1, fade)
      const end = Math.max(time, fade + 0.003)
      level.gain.linearRampToValueAtTime(0, end)
      source.stop(end)
    },
  }
  if (stop !== undefined) voice.release(stop)
  return voice
}

export class LoopBank {
  buffers = new Map<string, AudioBuffer>()
  private jobs = new Map<string, Promise<AudioBuffer>>()
  private epoch = 0
  clear() {
    this.buffers.clear()
    this.jobs.clear()
    this.epoch++
  }
  async load(ctx: AudioContext, audio: ClipAudio) {
    const buffer = this.buffers.get(audio.id)
    if (buffer) return buffer
    const active = this.jobs.get(audio.id)
    if (active) return active
    const epoch = this.epoch
    const job = originalFile(audio.id).then(file => decodeFile(ctx, file))
    this.jobs.set(audio.id, job)
    try {
      const decoded = await job
      if (epoch === this.epoch) this.buffers.set(audio.id, decoded)
      return decoded
    } finally {
      if (epoch === this.epoch) this.jobs.delete(audio.id)
    }
  }
}
