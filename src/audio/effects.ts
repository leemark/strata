import { echoSeconds, resolveEffects, rooms } from '../effects.ts'
import type { Effects } from '../effects.ts'

function gain(ctx: BaseAudioContext, value = 1) {
  const node = ctx.createGain()
  node.gain.value = value
  return node
}
function adjust(ctx: BaseAudioContext, init: boolean) {
  return (param: AudioParam, value: number, time = 0.014) => {
    if (init) param.setValueAtTime(value, ctx.currentTime)
    else param.setTargetAtTime(value, ctx.currentTime, time)
  }
}

// Each duration uses one decorrelated stereo response per summing bus, shared
// between tracks. Delay, pre-delay, damping and send levels remain independent.
// Isolated preset previews need fresh convolution state but can reuse the
// same read-only impulse as the track and master buses.
const impulses = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>()
function impulse(ctx: BaseAudioContext, duration: number) {
  let cache = impulses.get(ctx)
  if (!cache) {
    cache = new Map()
    impulses.set(ctx, cache)
  }
  const existing = cache.get(duration)
  if (existing) return existing
  const n = Math.ceil(ctx.sampleRate * duration)
  const buffer = ctx.createBuffer(2, n, ctx.sampleRate)
  let seed = 9635
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return seed / 2147483648
  }
  for (let ch = 0; ch < 2; ch++) {
    const d = buffer.getChannelData(ch)
    let last = 0
    for (let i = 0; i < n; i++) {
      const t = i / ctx.sampleRate
      last = last * 0.52 + noise() * 0.48
      d[i] = last * Math.min(1, t * 36) * Math.pow(1 - i / n, 3.7)
    }
    for (const ms of [21, 33, 52, 72, 105])
      d[Math.round((ms + ch * 2) * 0.001 * ctx.sampleRate)] += 1.4 * noise()
  }
  cache.set(duration, buffer)
  return buffer
}

export class RoomBank {
  private destination: AudioNode
  private nodes = new Map<number, ConvolverNode>()
  constructor(destination: AudioNode) {
    this.destination = destination
  }
  get(index: number) {
    const found = this.nodes.get(index)
    if (found) return found
    const ctx = this.destination.context
    const convolver = ctx.createConvolver()
    convolver.buffer = impulse(ctx, rooms[index])
    convolver.connect(this.destination)
    this.nodes.set(index, convolver)
    return convolver
  }
  dispose() {
    this.nodes.forEach(node => node.disconnect())
    this.nodes.clear()
  }
}

// Some Web Audio engines introduce a render block on the return edge of
// a DelayNode feedback cycle. Measure that edge once with a silent offline
// render. The offset is in frames, so live and exported audio can differ in Hz.
let feedbackFrames = 0
export async function measureFeedbackLatency() {
  try {
    const context = new OfflineAudioContext(1, 1800, 48000)
    const impulse = context.createBufferSource()
    impulse.buffer = context.createBuffer(1, 128, context.sampleRate)
    impulse.buffer.getChannelData(0)[0] = 0.25
    const echo = context.createDelay(0.1)
    const interval = 512
    echo.delayTime.value = interval / context.sampleRate
    impulse.connect(echo).connect(gain(context, 0.5)).connect(echo)
    echo.connect(context.destination)
    impulse.start()
    const pcm = (await context.startRendering()).getChannelData(0)
    const first = pcm.findIndex(n => n > 0.05)
    const next = pcm.findIndex((n, i) => i > first + interval / 2 && n > 0.05)
    const extra = next - first - interval
    if (first >= 0 && extra >= 0 && extra <= interval) feedbackFrames = extra
  } catch {
    // Native delay times still work when offline rendering is unavailable.
  }
}

class Echo {
  private offset: number
  delay: DelayNode
  tone: BiquadFilterNode
  send: GainNode
  wet: GainNode
  placement: StereoPannerNode
  same: GainNode
  cross: GainNode
  constructor(ctx: BaseAudioContext, input: AudioNode, output: AudioNode) {
    this.send = gain(ctx, 0)
    this.wet = gain(ctx, 0)
    // Put the same offset on the first pass only. Shortening the shared
    // delay now aligns every repeat without moving the initial echo earlier.
    this.offset = Math.min(0.005, feedbackFrames / ctx.sampleRate)
    const firstPass = ctx.createDelay(0.01)
    firstPass.delayTime.value = this.offset
    this.placement = ctx.createStereoPanner()
    this.delay = ctx.createDelay(3.1)
    this.delay.channelCount = 2
    this.delay.channelCountMode = 'explicit'
    this.tone = ctx.createBiquadFilter()
    this.tone.Q.value = -3.1
    input
      .connect(this.send)
      .connect(this.placement)
      .connect(firstPass)
      .connect(this.delay)
      .connect(this.tone)
      .connect(this.wet)
      .connect(output)
    this.same = gain(ctx, 0)
    this.cross = gain(ctx, 0)
    this.tone.connect(this.same).connect(this.delay)
    const split = ctx.createChannelSplitter(2),
      merge = ctx.createChannelMerger(2)
    this.tone.connect(split)
    split.connect(merge, 0, 1)
    split.connect(merge, 1, 0)
    merge.connect(this.cross).connect(this.delay)
  }
  apply(fx: Required<Effects>, bpm: number, init: boolean) {
    const active = fx.fx && fx.delayOn && fx.delay > 0
    const repeats = active ? Math.min(0.85, fx.feedback / 100) : 0
    const set = adjust(this.delay.context, init)
    set(this.delay.delayTime, echoSeconds(fx, bpm) - this.offset, 0.045)
    set(this.placement.pan, fx.pingPong ? -1 : 0)
    set(this.same.gain, fx.pingPong ? 0 : repeats)
    set(this.cross.gain, fx.pingPong ? repeats : 0)
    set(this.send.gain, active ? 1 : 0)
    set(this.wet.gain, active ? fx.delay * 0.006 : 0)
    set(this.tone.frequency, Math.min(this.delay.context.sampleRate * 0.49, fx.echoTone))
  }
  dispose() {
    this.same.disconnect()
    this.cross.disconnect()
    this.delay.disconnect()
    this.wet.disconnect()
  }
}

class Reverb {
  tone: BiquadFilterNode
  predelay: DelayNode
  sends = new Map<number, GainNode>()
  bank: RoomBank
  constructor(ctx: BaseAudioContext, input: AudioNode, rooms: RoomBank) {
    this.bank = rooms
    this.predelay = ctx.createDelay(0.21)
    this.tone = ctx.createBiquadFilter()
    this.tone.Q.value = -3.1
    input.connect(this.predelay).connect(this.tone)
  }
  apply(fx: Required<Effects>, init: boolean) {
    const ctx = this.tone.context,
      set = adjust(ctx, init)
    const active = fx.fx && fx.reverbOn && fx.reverb > 0
    set(this.predelay.delayTime, fx.preDelay * 0.001, 0.03)
    set(this.tone.frequency, Math.min(ctx.sampleRate * 0.49, fx.roomTone))
    if (active && !this.sends.has(fx.roomSize)) {
      const level = gain(ctx, 0)
      this.tone.connect(level).connect(this.bank.get(fx.roomSize))
      this.sends.set(fx.roomSize, level)
    }
    for (const [index, level] of this.sends)
      set(level.gain, active && index === fx.roomSize ? fx.reverb * 0.015 : 0)
  }
  dispose() {
    for (const send of this.sends.values()) send.disconnect()
  }
}

export class SpaceEffects {
  input: GainNode
  output: GainNode
  roomSend: GainNode
  private rooms: RoomBank
  private echo?: Echo
  private reverb?: Reverb
  constructor(ctx: BaseAudioContext, rooms: RoomBank) {
    this.rooms = rooms
    this.input = gain(ctx)
    this.output = gain(ctx)
    this.roomSend = gain(ctx)
    this.input.connect(this.output)
  }
  apply(settings: Effects | undefined, bpm: number, init = false) {
    const fx = resolveEffects(settings)
    const ctx = this.input.context
    let added = false
    if (!this.echo && fx.fx && fx.delayOn && fx.delay > 0) {
      this.echo = new Echo(ctx, this.input, this.output)
      added = true
    }
    this.echo?.apply(fx, bpm, init || added)
    added = false
    if (!this.reverb && fx.fx && fx.reverbOn && fx.reverb > 0) {
      this.reverb = new Reverb(ctx, this.roomSend, this.rooms)
      added = true
    }
    this.reverb?.apply(fx, init || added)
  }
  dispose() {
    this.echo?.dispose()
    this.reverb?.dispose()
    this.input.disconnect()
    this.output.disconnect()
    this.roomSend.disconnect()
  }
}
