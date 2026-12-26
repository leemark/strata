import { harmonics, textureValue } from '../textures.ts'
import type { Texture, TextureSettings } from '../textures.ts'

// Each audio context needs its own band-limited tables. Use the same spectrum
// and phases for live notes, preset auditions and offline exports.
const tables = new WeakMap<BaseAudioContext, Map<Texture, PeriodicWave>>()
export function textureWave(ctx: BaseAudioContext, texture: Texture) {
  let cache = tables.get(ctx)
  if (!cache) {
    cache = new Map()
    tables.set(ctx, cache)
  }
  const existing = cache.get(texture)
  if (existing) return existing
  const partials = harmonics[texture]
  const real = new Float32Array(partials.length + 1)
  const imag = new Float32Array(real.length)
  // Equal RMS between textures. Spread partials in phase to limit peaks and
  // start the fundamental in quadrature with the two regular oscillators.
  const norm = Math.hypot(...partials)
  partials.forEach((value, i) => {
    const phase = (Math.PI * i * (i + 1)) / partials.length
    real[i + 1] = (value * Math.cos(phase)) / norm
    imag[i + 1] = (value * Math.sin(phase)) / norm
  })
  const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: true })
  cache.set(texture, wave)
  return wave
}

// A shared, free-running LFO keeps every note of the chord breathing together.
// Filter detune is in cents, so a sweep is proportional at any cutoff.
export class TextureMotion {
  private lfo: OscillatorNode
  private sweep: GainNode
  drift: GainNode
  constructor(filter: BiquadFilterNode) {
    const ctx = filter.context
    this.lfo = ctx.createOscillator()
    this.sweep = ctx.createGain()
    this.drift = ctx.createGain()
    this.lfo.connect(this.sweep).connect(filter.detune)
    this.lfo.connect(this.drift)
    this.lfo.start()
  }
  apply(patch: TextureSettings, init: boolean) {
    const t = this.lfo.context.currentTime
    const depth = patch.texture ? textureValue(patch, 'motion') / 100 : 0
    const set = (param: AudioParam, value: number) =>
      init ? param.setValueAtTime(value, t) : param.setTargetAtTime(value, t, 0.025)
    set(this.lfo.frequency, textureValue(patch, 'rate'))
    set(this.sweep.gain, depth * 1350)
    set(this.drift.gain, depth * -5)
  }
  dispose() {
    this.lfo.stop()
    this.sweep.disconnect()
    this.drift.disconnect()
  }
}
