import { audible, clamp, hasSolo, midiHz, stepTime, swayed } from '../model.ts'
import type { Layer, Note, Project, LayerId, SynthPatch, Track, Wave } from '../model.ts'

type Ctx = BaseAudioContext
type Param = AudioParam
const floor = 0.00001
function set(p: Param, value: number, now: number, instant = false, time = 0.012) {
  if (instant) p.setValueAtTime(value, now)
  else p.setTargetAtTime(value, now, time)
}
function gain(ctx: Ctx, value = 1) {
  const node = ctx.createGain()
  node.gain.value = value
  return node
}
function analyser(ctx: Ctx, size = 1024) {
  const a = ctx.createAnalyser()
  a.fftSize = size
  a.smoothingTimeConstant = 0.72
  return a
}
function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return seed / 2147483648
  }
}
// A decorrelated stereo room response with early reflections and a dark tail.
function impulse(ctx: Ctx) {
  const n = Math.ceil(ctx.sampleRate * 3.6)
  const buffer = ctx.createBuffer(2, n, ctx.sampleRate)
  const noise = rng(9635)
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
  return buffer
}
function whiteNoise(ctx: Ctx) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 2), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  const random = rng(5731)
  for (let i = 0; i < data.length; i++) data[i] = random()
  return buffer
}

export interface Voice {
  pitch: number
  start: number
  end: number
  release: (at: number, seconds?: number) => void
  update?: (patch: SynthPatch, bend: number) => void
}
const amplitudes: Record<Wave, number> = { sine: 0.25, triangle: 0.29, sawtooth: 0.223, square: 0.153 }
function synthVoice(
  ctx: Ctx,
  patch: SynthPatch,
  output: AudioNode,
  mod: AudioNode,
  bend: number,
  pitch: number,
  velocity: number,
  start: number,
  duration?: number
): Voice {
  const env = gain(ctx, 0)
  const amplitude = gain(ctx, amplitudes[patch.wave] * velocity)
  env.connect(amplitude).connect(output)
  const osc = [ctx.createOscillator(), ctx.createOscillator()]
  const aEnd = start + patch.attack
  const sustain = patch.sustain / 100
  const dEnd = aEnd + patch.decay
  const envelope = env.gain
  envelope.setValueAtTime(0, start)
  envelope.linearRampToValueAtTime(1, aEnd)
  envelope.linearRampToValueAtTime(sustain, dEnd)
  let stopAt = Infinity
  let release = patch.release
  let wave = patch.wave
  let stopped = false
  osc.forEach((o, i) => {
    o.type = wave
    o.frequency.value = Math.min(ctx.sampleRate * 0.49, midiHz(pitch + patch.tune))
    o.detune.value = (i ? 1 : -1) * patch.detune * 0.5 + bend * 200
    // Keeping a strong centered oscillator avoids disappearing notes on slow beats.
    o.connect(gain(ctx, i ? 0.34 : 0.66)).connect(env)
    mod.connect(o.detune)
    o.start(start)
  })
  const voice: Voice = {
    pitch,
    start,
    end: Infinity,
    release(at, seconds = release) {
      const from = Math.max(at, start)
      if (stopped || from + seconds >= stopAt) return
      // Native cancelAndHoldAtTime keeps the exact envelope value even when a
      // staccato note is released before the end of its attack.
      if (from <= start) {
        envelope.cancelScheduledValues(start)
        envelope.setValueAtTime(0, start)
      } else if (typeof envelope.cancelAndHoldAtTime === 'function') {
        envelope.cancelAndHoldAtTime(from)
      } else {
        const current =
          from < aEnd
            ? (from - start) / patch.attack
            : from < dEnd
              ? 1 + ((sustain - 1) * (from - aEnd)) / patch.decay
              : sustain
        envelope.cancelScheduledValues(from)
        envelope.linearRampToValueAtTime(current, from)
      }
      envelope.setTargetAtTime(0, from, Math.max(0.002, seconds / 5))
      stopAt = from + Math.max(0.016, seconds)
      envelope.setValueAtTime(0, stopAt)
      voice.end = from
      for (const o of osc) o.stop(stopAt + 0.005)
    },
    update(next, bend) {
      if (stopped) return
      const t = ctx.currentTime
      release = next.release
      if (wave !== next.wave) {
        wave = next.wave
        set(amplitude.gain, amplitudes[wave] * velocity, t)
      }
      osc.forEach((o, i) => {
        if (o.type !== wave) o.type = wave
        set(o.frequency, Math.min(ctx.sampleRate * 0.49, midiHz(pitch + next.tune)), t)
        set(o.detune, (i ? 1 : -1) * next.detune * 0.5 + bend * 200, t)
      })
    },
  }
  osc[0].onended = () => {
    stopped = true
    osc.forEach(o => {
      try {
        mod.disconnect(o.detune)
      } catch {
        /* already disconnected */
      }
    })
    amplitude.disconnect()
  }
  if (duration !== undefined) voice.release(start + duration)
  return voice
}

function drumVoice(
  ctx: Ctx,
  noise: AudioBuffer,
  patch: SynthPatch,
  output: AudioNode,
  pitch: number,
  velocity: number,
  start: number
): Voice {
  const level = gain(ctx, velocity)
  level.connect(output)
  const ratio = 2 ** (patch.tune / 12)
  const timbre = patch.attack / 0.28
  let last: AudioScheduledSourceNode | undefined
  let end = start
  const connect = (
    s: AudioScheduledSourceNode,
    node: AudioNode,
    vol: number,
    at: number,
    length: number
  ) => {
    const a = gain(ctx, 0)
    node.connect(a).connect(level)
    a.gain.setValueAtTime(0, at)
    a.gain.linearRampToValueAtTime(vol, at + 0.001)
    a.gain.exponentialRampToValueAtTime(floor, at + length)
    s.start(at)
    s.stop(at + length + 0.005)
    if (at + length > end) {
      end = at + length
      last = s
    }
  }
  const tone = (
    from: number,
    to: number,
    bend: number,
    length: number,
    vol: number,
    wave: Wave = 'sine'
  ) => {
    const o = ctx.createOscillator()
    o.type = wave
    o.frequency.setValueAtTime(from * ratio, start)
    o.frequency.exponentialRampToValueAtTime(to * ratio, start + bend)
    connect(o, o, vol, start, length)
  }
  const hiss = (
    type: BiquadFilterType,
    freq: number,
    length: number,
    vol: number,
    offset = 0,
    q = 0.7
  ) => {
    const source = ctx.createBufferSource()
    source.buffer = noise
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = Math.min(18500, freq * ratio)
    f.Q.value = q
    source.connect(f)
    connect(source, f, vol, start + offset, length)
  }
  switch (pitch) {
    case 36:
      tone(158, 47, 0.082, 0.76, 0.86)
      tone(75, 44, 0.15, 0.5, 0.22, 'triangle')
      hiss('lowpass', 3000, 0.022, 0.19)
      break
    case 38:
      tone(230, 162, 0.05, 0.28, 0.35, 'triangle')
      hiss('highpass', 1000, 0.36, 0.54)
      hiss('bandpass', 2200, 0.22, 0.37, 0, 1)
      break
    case 39:
      for (const t of [0, 0.012, 0.024]) hiss('bandpass', 1160 + t * 1800, 0.06, 0.62, t, 1.3)
      hiss('bandpass', 1360, 0.42, 0.46, 0.036, 1.25)
      break
    case 42:
    case 46:
      hiss('highpass', 7350, pitch === 42 ? 0.11 : 0.64, 0.4)
      hiss('bandpass', 9200, pitch === 42 ? 0.07 : 0.34, 0.22, 0, 1.4)
      break
    case 37:
      tone(880, 704, 0.018, 0.094, 0.23, 'triangle')
      tone(442, 395, 0.024, 0.16, 0.32)
      hiss('bandpass', 1540, 0.12, 0.43, 0, 0.9)
      break
    case 45:
      tone(186, 95, 0.12, 0.74, 0.71)
      hiss('lowpass', 980, 0.18, 0.27)
      break
    default:
      hiss('highpass', 5200, 1.85, 0.38)
      hiss('bandpass', 8000, 1.32, 0.24, 0.008, 2)
  }
  if (last) (last as AudioScheduledSourceNode).onended = () => level.disconnect()
  const voice: Voice = {
    pitch,
    start,
    end: start + Math.min(0.16, (end - start) * timbre),
    release(at) {
      if (at >= end) return
      level.gain.cancelScheduledValues(at)
      level.gain.setTargetAtTime(0, at, 0.004)
      voice.end = at
    },
  }
  return voice
}

// One synth or drum strip. Tone shaping, chorus and tempo delay are per strip.
// A single convolution return is shared by all the strips.
export class Channel {
  ctx: Ctx
  input: BiquadFilterNode
  pan: StereoPannerNode
  fader: GainNode
  monitor?: AnalyserNode
  voices = new Set<Voice>()
  patch: SynthPatch
  kind: Track['kind']
  noise: AudioBuffer
  bend = 0
  vibrato: OscillatorNode
  depth: GainNode
  chorus: OscillatorNode
  wet: GainNode
  echo: DelayNode
  feedback: GainNode
  echoLevel: GainNode
  room: GainNode
  constructor(
    ctx: Ctx,
    track: Track,
    bus: AudioNode,
    room: AudioNode,
    noise: AudioBuffer,
    withMeters: boolean
  ) {
    this.ctx = ctx
    this.kind = track.kind
    this.noise = noise
    this.patch = track.patch
    this.input = ctx.createBiquadFilter()
    this.fader = gain(ctx)
    this.pan = ctx.createStereoPanner()
    this.input.connect(this.pan)
    this.pan.connect(this.fader).connect(bus)
    if (withMeters) {
      this.monitor = analyser(ctx)
      this.fader.connect(this.monitor)
    }
    this.room = gain(ctx)
    this.fader.connect(this.room).connect(room)

    this.vibrato = ctx.createOscillator()
    this.vibrato.frequency.value = 5.15
    this.depth = gain(ctx, 0)
    this.vibrato.connect(this.depth)
    this.vibrato.start()
    this.chorus = ctx.createOscillator()
    this.chorus.frequency.value = 0.39
    this.wet = gain(ctx)
    const channels = [-1, 1]
    for (const dir of channels) {
      const lag = ctx.createDelay(0.08)
      lag.delayTime.value = 0.016 + dir * 0.002
      const pos = ctx.createStereoPanner()
      pos.pan.value = dir * 0.89
      this.chorus.connect(gain(ctx, 0.0032 * dir)).connect(lag.delayTime)
      this.input.connect(lag).connect(pos).connect(this.wet)
    }
    this.wet.connect(this.pan)
    this.chorus.start()
    this.echo = ctx.createDelay(2)
    this.echoLevel = gain(ctx)
    this.feedback = gain(ctx)
    const damping = ctx.createBiquadFilter()
    damping.frequency.value = 3350
    this.input.connect(this.echo).connect(damping).connect(this.feedback).connect(this.echo)
    damping.connect(this.echoLevel).connect(this.pan)
  }

  apply(track: Track, bpm: number, solo: boolean, init = false) {
    const t = this.ctx.currentTime,
      p = track.patch
    const old = this.patch
    this.patch = p
    set(this.fader.gain, audible(track, solo) ? track.volume : 0, t, init)
    set(this.pan.pan, track.pan, t, init)
    if (this.input.type !== p.filter) this.input.type = p.filter
    set(this.input.frequency, p.cutoff, t, init)
    set(
      this.input.Q,
      p.filter === 'bandpass' ? 0.45 + p.resonance * 0.05 : -2 + p.resonance * 0.16,
      t,
      init
    )
    set(this.wet.gain, p.fx ? p.chorus * 0.004 : 0, t, init)
    set(this.echo.delayTime, 45 / bpm, t, init, 0.08)
    set(this.echoLevel.gain, p.fx ? p.delay * 0.006 : 0, t, init)
    set(this.feedback.gain, p.fx ? 0.18 + p.delay * 0.0043 : 0, t, init)
    set(this.room.gain, p.fx ? p.reverb * 0.015 : 0, t, init)
    if (
      old.wave !== p.wave ||
      old.tune !== p.tune ||
      old.detune !== p.detune ||
      old.release !== p.release
    ) {
      this.voices.forEach(v => v.update?.(p, this.bend))
    }
  }
  modulate(bend: number, amount: number) {
    if (this.bend !== bend) {
      this.bend = bend
      this.voices.forEach(v => v.update?.(this.patch, bend))
    }
    set(this.depth.gain, amount * 55, this.ctx.currentTime)
  }
  prune(now: number) {
    for (const v of this.voices)
      if (v.end + (this.kind === 'drums' ? 2 : 9.1) < now) this.voices.delete(v)
  }
  trigger(pitch: number, velocity: number, time: number, duration?: number) {
    this.prune(time)
    if (this.kind === 'synth') {
      const playing = Array.from(this.voices).filter(v => v.end > time)
      const max = this.patch.poly ? 16 : 1
      for (let i = 0; i <= playing.length - max; i++) playing[i].release(time, 0.023)
    } else if (pitch === 42) {
      this.voices.forEach(v => {
        if (v.pitch === 46) v.release(time)
      })
    }
    const v =
      this.kind === 'drums'
        ? drumVoice(this.ctx, this.noise, this.patch, this.input, pitch, velocity, time)
        : synthVoice(
            this.ctx,
            this.patch,
            this.input,
            this.depth,
            this.bend,
            pitch,
            velocity,
            time,
            duration
          )
    this.voices.add(v)
    return v
  }
  cancel(now = this.ctx.currentTime) {
    for (const v of this.voices) v.release(now, 0.022)
    this.voices.clear()
  }
  dispose() {
    this.cancel()
    this.chorus.stop()
    this.vibrato.stop()
    this.feedback.disconnect()
    this.fader.disconnect()
    this.depth.disconnect()
  }
}

export class Ambience {
  ctx: Ctx
  source: AudioBufferSourceNode
  tone: BiquadFilterNode
  panner: StereoPannerNode
  level: GainNode
  monitor?: AnalyserNode
  constructor(
    ctx: Ctx,
    buffer: AudioBuffer,
    bus: AudioNode,
    layer: Layer,
    solo: boolean,
    start: number,
    offset: number,
    withMeters: boolean
  ) {
    this.ctx = ctx
    this.source = ctx.createBufferSource()
    this.source.buffer = buffer
    this.source.loop = true
    this.panner = ctx.createStereoPanner()
    this.tone = ctx.createBiquadFilter()
    this.tone.Q.value = -2
    this.level = gain(ctx, 0)
    this.source.connect(this.tone).connect(this.panner).connect(this.level).connect(bus)
    if (withMeters) {
      this.monitor = analyser(ctx)
      this.level.connect(this.monitor)
    }
    this.apply(layer, solo, true)
    this.source.start(start, (offset * layer.rate) % buffer.duration)
    this.source.onended = () => this.level.disconnect()
  }
  apply(layer: Layer, solo: boolean, init = false) {
    const t = this.ctx.currentTime
    set(this.level.gain, audible(layer, solo) ? layer.volume : 0, t, false, 0.026)
    set(this.tone.frequency, layer.tone, t, init)
    set(this.source.playbackRate, layer.rate, t, init, 0.06)
    set(this.panner.pan, layer.pan, t, init)
  }
  stop(at = this.ctx.currentTime, fade = 0.1) {
    this.level.gain.setTargetAtTime(0, at, fade / 5)
    this.source.stop(at + fade)
  }
}

export class Graph {
  private applied?: Project
  ctx: Ctx
  bus: GainNode
  master: GainNode
  output: DynamicsCompressorNode
  spectrum?: AnalyserNode
  meters: AnalyserNode[] = []
  channels = new Map<string, Channel>()
  ambience = new Map<LayerId, Ambience>()
  noise: AudioBuffer
  room: ConvolverNode
  live: boolean
  constructor(ctx: Ctx, project: Project, live: boolean) {
    this.ctx = ctx
    this.live = live
    this.noise = whiteNoise(ctx)
    this.bus = gain(ctx)
    this.room = ctx.createConvolver()
    this.room.buffer = impulse(ctx)
    this.room.connect(this.bus)
    this.master = gain(ctx, project.master)
    const dc = ctx.createBiquadFilter()
    dc.type = 'highpass'
    dc.frequency.value = 22
    dc.Q.value = -3
    const limit = ctx.createDynamicsCompressor()
    limit.threshold.value = -8
    limit.knee.value = 6
    limit.ratio.value = 16
    limit.attack.value = 0.002
    limit.release.value = 0.17
    this.output = limit
    this.bus.connect(dc).connect(this.master).connect(limit).connect(ctx.destination)
    if (live) {
      const split = ctx.createChannelSplitter(2)
      this.spectrum = analyser(ctx, 2048)
      limit.connect(this.spectrum)
      limit.connect(split)
      this.meters = [analyser(ctx), analyser(ctx)]
      this.meters.forEach((m, i) => split.connect(m, i))
    }
    this.update(project)
  }

  update(project: Project) {
    const solo = hasSolo(project)
    // The immutable project shares unchanged tracks between edits. A stream
    // of MIDI CCs should schedule automation only on the affected channels.
    const old = this.applied
    const mixChanged = !old || solo !== hasSolo(old)
    this.applied = project
    if (old?.master !== project.master) set(this.master.gain, project.master, this.ctx.currentTime)
    for (const [id, channel] of this.channels)
      if (!project.tracks.some(t => t.id === id)) {
        channel.dispose()
        this.channels.delete(id)
      }
    for (const t of project.tracks) {
      const previous = this.channels.get(t.id)
      const channel = previous ?? new Channel(this.ctx, t, this.bus, this.room, this.noise, this.live)
      const was = old?.tracks.find(tr => tr.id === t.id)
      if (
        !previous ||
        mixChanged ||
        old?.bpm !== project.bpm ||
        was?.patch !== t.patch ||
        was.volume !== t.volume ||
        was.pan !== t.pan ||
        was.muted !== t.muted ||
        was.solo !== t.solo
      )
        channel.apply(t, project.bpm, solo, !previous)
      if (!previous) this.channels.set(t.id, channel)
    }
    for (const layer of project.layers) {
      const sound = this.ambience.get(layer.id)
      if (!sound) continue
      if (!layer.enabled) this.stopLayer(layer.id)
      else if (mixChanged || !old?.layers.includes(layer)) sound.apply(layer, solo)
    }
  }
  startLayer(p: Project, id: LayerId, buffer: AudioBuffer, start: number, offset = 0) {
    const layer = p.layers.find(l => l.id === id)
    if (!layer?.enabled || this.ambience.has(id)) return
    this.ambience.set(
      id,
      new Ambience(this.ctx, buffer, this.bus, layer, hasSolo(p), start, offset, this.live)
    )
  }
  stopLayer(id: LayerId, at = this.ctx.currentTime) {
    this.ambience.get(id)?.stop(at)
    this.ambience.delete(id)
  }
  layersOff(at = this.ctx.currentTime, fade = 0.1) {
    for (const sound of this.ambience.values()) sound.stop(at, fade)
    this.ambience.clear()
  }
  click(strong: boolean, at: number) {
    const o = this.ctx.createOscillator()
    const a = gain(this.ctx, 0)
    o.frequency.value = strong ? 1250 : 880
    o.connect(a).connect(this.master)
    a.gain.setValueAtTime(0.12, at)
    a.gain.exponentialRampToValueAtTime(floor, at + 0.063)
    o.start(at)
    o.stop(at + 0.073)
  }
  stop() {
    this.layersOff()
    this.channels.forEach(c => c.cancel())
  }
  dispose() {
    this.stop()
    this.channels.forEach(c => c.dispose())
    this.output.disconnect()
    this.room.disconnect()
  }
}

export function noteDuration(n: Note, p: Project) {
  const grid = swayed(n.start + n.length, p.swing) - swayed(n.start, p.swing)
  return Math.max(0.025, stepTime(p) * grid * 0.965)
}
export function peak(meter: AnalyserNode | undefined, values: Float32Array<ArrayBuffer>) {
  if (!meter) return 0
  meter.getFloatTimeDomainData(values)
  let v = 0
  for (let i = 0; i < values.length; i++) v = Math.max(v, Math.abs(values[i]))
  return clamp(v, 0, 1)
}
