import { clamp, modulo, PRESETS, recipe } from './model.ts'
import type { PadLayer, Preset, SoundLabel, SynthPatch, Tone, Track } from './model.ts'

export type Slot = 'a' | 'b'
export const padBank = PRESETS.filter(p => p.category === 'Pad').sort(
  (a, b) => Number(!!b.patch.texture) - Number(!!a.patch.texture)
)

export const pairs = [
  { a: recipe('velvet-tape'), b: recipe('cathedral'), mix: 42 },
  { a: recipe('low-orbit'), b: recipe('ice-floes'), mix: 55 },
  { a: recipe('slow-cinema'), b: recipe('pearl-dust'), mix: 35 },
]
export const padBlend = {
  label: 'Pad blend',
  min: 0,
  max: 100,
  step: 1,
  initial: 50,
  format: (value: number) => 'A ' + (100 - value) + '% · B ' + value + '%',
}

// Maintain equal power across the fade, including true silence at both ends.
export function layerGains(layer?: PadLayer): [number, number] {
  if (!layer?.enabled || layer.mix <= 0) return [1, 0]
  if (layer.mix >= 100) return [0, 1]
  const angle = (layer.mix * Math.PI) / 200
  return [Math.cos(angle), Math.sin(angle)]
}

export function editedTone(track: Track, editingB?: string): Tone {
  const layer = track.patch.layer
  return layer?.enabled && editingB === track.id ? layer.b.patch : track.patch
}
export function suggestedPad(id: string) {
  const match = pairs.find(pair => pair.a.id === id || pair.b.id === id) ?? pairs[0]
  return match.b.id === id ? match.a : match.b
}
export function adjacentPad(id: string, other: string, step: number) {
  const bank = padBank.filter(p => p.id !== other)
  const current = bank.findIndex(p => p.id === id)
  return bank[modulo((current < 0 && step < 0 ? 0 : current) + step, bank.length)]
}
const label = ({ id, name }: SoundLabel) => ({ id, name })
export function makeLayer(a: SoundLabel, b: Preset, mix = 50): PadLayer {
  if (b.patch.layer) throw new Error('Choose a single sound for layer B.')
  return {
    a: label(a),
    b: { ...label(b), patch: { ...b.patch } },
    enabled: true,
    mix: clamp(Math.round(mix), 0, 100),
  }
}
export function pairedPatch({ a, b, mix }: (typeof pairs)[number]): SynthPatch {
  return { ...a.patch, layer: makeLayer(a, b, mix) }
}
