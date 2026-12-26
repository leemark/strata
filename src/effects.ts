import type { ClipSet } from './session/clips.ts'
import { editedTone } from './pad-layers.ts'
import { hz, audible, hasSolo } from './model.ts'
import type { Layer, Project, Track } from './model.ts'

// Older patches have just the three mix controls. Resolve all other values
// without modifying the saved patch or changing its dotted-eighth delay.
export type Effects = {
  fx: boolean
  delay: number
  reverb: number
  chorus: number
  delayOn?: boolean
  reverbOn?: boolean
  sync?: boolean
  division?: number
  milliseconds?: number
  feedback?: number
  echoTone?: number
  pingPong?: boolean
  roomSize?: number
  roomTone?: number
  preDelay?: number
}
export const dry: Effects = { fx: true, delay: 0, reverb: 0, chorus: 0 }
export const divisions = [
  { label: '1/16', beats: 0.25 },
  { label: '1/8 T', beats: 1 / 3 },
  { label: '1/8', beats: 0.5 },
  { label: '1/8 D', beats: 0.75 },
  { label: '1/4', beats: 1 },
  { label: '1/4 D', beats: 1.5 },
  { label: '1/2', beats: 2 },
]
export const rooms = [0.5, 1.2, 2.4, 3.6, 5.5, 8]
const defaults = {
  delayOn: true,
  reverbOn: true,
  sync: true,
  division: 3,
  milliseconds: 375,
  feedback: 30,
  echoTone: 3350,
  pingPong: false,
  roomSize: 3,
  roomTone: 18000,
  preDelay: 0,
}
export function resolveEffects(fx: Effects = dry): Required<Effects> {
  return { ...defaults, ...fx, feedback: fx.feedback ?? Math.round(18 + fx.delay * 0.43) }
}
export function echoSeconds(fx: Required<Effects>, bpm: number) {
  return fx.sync ? (divisions[fx.division].beats * 60) / bpm : fx.milliseconds / 1000
}
export const effectButtons = ['sync', 'pingPong', 'delayOn', 'reverbOn'] as const
export const effectControls = [
  'delay',
  'division',
  'milliseconds',
  'feedback',
  'echoTone',
  'reverb',
  'roomSize',
  'preDelay',
  'roomTone',
] as const
export type FxControl = (typeof effectControls)[number]
const pc = (v: number) => Math.round(v) + '%'
const ms = (v: number) => Math.round(v) + ' ms'
export const fxControls: Record<
  FxControl,
  {
    label: string
    name: string
    min: number
    max: number
    step: number
    initial: number
    format: (n: number) => string
    log?: boolean
  }
> = {
  delay: { name: 'Mix', label: 'Delay mix', min: 0, max: 100, step: 1, initial: 0, format: pc },
  feedback: {
    name: 'Feedback',
    label: 'Delay feedback',
    min: 0,
    max: 85,
    step: 1,
    initial: 30,
    format: pc,
  },
  division: {
    name: 'Time',
    label: 'Delay division',
    min: 0,
    max: divisions.length - 1,
    step: 1,
    initial: 3,
    format: v => divisions[v].label,
  },
  milliseconds: {
    name: 'Time',
    label: 'Delay time',
    min: 10,
    max: 2000,
    step: 1,
    initial: 375,
    log: true,
    format: ms,
  },
  echoTone: {
    name: 'Tone',
    label: 'Delay tone',
    min: 400,
    max: 18000,
    step: 1,
    initial: 3350,
    format: hz,
    log: true,
  },
  reverb: { name: 'Mix', label: 'Reverb mix', min: 0, max: 100, step: 1, initial: 0, format: pc },
  roomSize: {
    name: 'Decay',
    label: 'Reverb decay',
    min: 0,
    max: rooms.length - 1,
    step: 1,
    initial: 3,
    format: v => rooms[v].toFixed(1) + ' s',
  },
  preDelay: {
    name: 'Pre-delay',
    label: 'Reverb pre-delay',
    min: 0,
    max: 200,
    step: 1,
    initial: 0,
    format: ms,
  },
  roomTone: {
    name: 'Tone',
    label: 'Reverb tone',
    min: 400,
    max: 18000,
    step: 1,
    initial: 18000,
    format: hz,
    log: true,
  },
}
export const effectPresets: Record<string, Partial<Effects>> = {
  'Small room': { delay: 0, reverb: 29, roomSize: 0, preDelay: 7, roomTone: 9800 },
  'Tape slap': {
    delay: 42,
    sync: false,
    milliseconds: 105,
    feedback: 15,
    echoTone: 2500,
    reverb: 14,
    roomSize: 1,
    roomTone: 6700,
  },
  'Wide echoes': {
    delay: 52,
    division: 3,
    feedback: 48,
    echoTone: 5200,
    pingPong: true,
    reverb: 18,
    roomSize: 1,
    preDelay: 12,
  },
  'Glass hall': {
    delay: 12,
    division: 4,
    feedback: 24,
    reverb: 64,
    roomSize: 4,
    preDelay: 27,
    roomTone: 12700,
  },
  'Night drift': {
    delay: 38,
    division: 5,
    feedback: 61,
    echoTone: 2800,
    pingPong: true,
    reverb: 73,
    roomSize: 5,
    preDelay: 45,
    roomTone: 4400,
  },
}
export function fxPreset(name: string): Effects {
  return { ...dry, ...defaults, ...effectPresets[name] }
}
export type EffectChannel = Track | Layer | Project
export const settingsFor = (strip: EffectChannel, editingB?: string): Effects =>
  'patch' in strip ? editedTone(strip, editingB) : (strip.effects ?? dry)
export function setEffects(strip: EffectChannel, changes: Partial<Effects>, editingB?: string) {
  // Preserve a legacy patch's original repeat count when its level is edited.
  const before = settingsFor(strip, editingB)
  if (changes.delay !== undefined && changes.feedback === undefined && before.feedback === undefined)
    changes = { ...changes, feedback: resolveEffects(before).feedback }
  if ('patch' in strip) Object.assign(before, changes)
  else strip.effects = { ...settingsFor(strip), ...changes }
}
export function controlChange(key: FxControl, value: number) {
  const enable =
    key === 'delay' && value > 0
      ? { fx: true, delayOn: true }
      : key === 'reverb' && value > 0
        ? { fx: true, reverbOn: true }
        : {}
  return { ...enable, [key]: value }
}
export function effectTail(fx: Effects = dry, bpm: number) {
  const settings = resolveEffects(fx)
  if (!settings.fx) return 0
  const echoes =
    settings.delayOn && settings.delay > 0
      ? echoSeconds(settings, bpm) *
        (settings.feedback ? Math.ceil(Math.log(0.003) / Math.log(settings.feedback / 100)) : 1)
      : 0
  const room =
    settings.reverbOn && settings.reverb > 0 ? rooms[settings.roomSize] + settings.preDelay / 1000 : 0
  return Math.min(20, echoes + room)
}

// Use the same source selection and duration in the export dialog and offline
// renderer. A muted track's long feedback setting must not pad another take.
export function renderMix(p: Project, clips?: ClipSet) {
  const solo = hasSolo(p)
  const tracks = p.tracks.filter(
    t => audible(t, solo) && t.volume > 0 && (clips ? clips.has(t.id) : t.notes.length)
  )
  const layers = p.layers.filter(l => l.enabled && audible(l, solo) && l.volume > 0)
  const channelTail = Math.max(
    0,
    ...tracks.map(t => {
      const fx = effectTail(t.patch, p.bpm)
      if (clips?.get(t.id)?.clip.audio) return fx
      if (t.kind === 'drums') return 2 + fx
      const a = t.patch.release + fx
      const layer = t.patch.layer
      if (!layer?.enabled || layer.mix === 0) return a
      const b = layer.b.patch.release + effectTail(layer.b.patch, p.bpm)
      return layer.mix === 100 ? b : Math.max(a, b)
    }),
    ...layers.map(l => 2.8 + effectTail(l.effects, p.bpm))
  )
  const tail = Math.min(24, channelTail + effectTail(p.effects, p.bpm))
  return { tracks, layers, tail }
}
