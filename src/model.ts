import { padPresets } from './pad-presets.ts'
import type { TextureSettings } from './textures.ts'
import type { Effects } from './effects.ts'
// All note times are expressed in sixteenth notes. Audio time is derived from the
// project tempo so edits, recording, MIDI files and offline bounces share one grid.
export type Wave = 'sine' | 'triangle' | 'sawtooth' | 'square'
export type Filter = 'lowpass' | 'highpass' | 'bandpass'
export type Tone = Effects &
  TextureSettings & {
    wave: Wave
    tune: number
    detune: number
    filter: Filter
    cutoff: number
    resonance: number
    attack: number
    decay: number
    sustain: number
    release: number
    poly: boolean
  }
// A stays in the original location. B is a single, self-contained voice
// patch so sharing a project never requires the sender's preset library.
export type SoundLabel = { id: string; name: string }
export type PadLayer = {
  a: SoundLabel
  b: SoundLabel & { patch: Tone }
  mix: number
  enabled: boolean
}
export type SynthPatch = Tone & { layer?: PadLayer }
export type PatchKey = keyof Pick<
  SynthPatch,
  | 'tune'
  | 'detune'
  | 'cutoff'
  | 'resonance'
  | 'attack'
  | 'decay'
  | 'sustain'
  | 'release'
  | 'reverb'
  | 'delay'
  | 'chorus'
>
export type Preset = {
  id: string
  name: string
  category: string
  description?: string
  patch: SynthPatch
}
export type Note = {
  id: string
  pitch: number
  start: number
  length: number
  velocity: number
}
export type ClipAudio = { id: `file-${string}`; size: number; duration: number; peaks: number[] }
export type Clip = {
  id: string
  name: string
  scene: number
  bars: number
  notes: Note[]
  audio?: ClipAudio
}
export const SCENE_COUNT = 8
export type Strip = {
  volume: number
  pan: number
  muted: boolean
  solo: boolean
}
export type Track = Strip & {
  id: string
  name: string
  color: string
  kind: 'synth' | 'drums'
  preset: string
  patch: SynthPatch
  notes: Note[]
  clips?: Clip[]
}
export const SCENES = [
  { id: 'rain', name: 'Soft Rain', color: '#728996' },
  { id: 'ocean', name: 'Ocean Tide', color: '#518c8c' },
  { id: 'forest', name: 'Morning Forest', color: '#73835c' },
  { id: 'fire', name: 'Campfire', color: '#cc6238' },
  { id: 'wind', name: 'Alpine Wind', color: '#7c84a2' },
  { id: 'night', name: 'Night Chorus', color: '#74698b' },
] as const
export type SceneId = (typeof SCENES)[number]['id']
export type LayerId = SceneId | `file-${string}`
export type Sample = {
  name: string
  duration: number
  size: number
  start: number
  end: number
  fade: number
  reverse: boolean
  peaks: number[]
}
export type Layer = Strip & {
  effects?: Effects
  id: LayerId
  sample?: Sample
  enabled: boolean
  tone: number
  rate: number
}
export type Project = {
  version: 1
  id: string
  name: string
  bpm: number
  bars: number
  swing: number
  loop: boolean
  metronome: boolean
  master: number
  effects?: Effects
  tracks: Track[]
  layers: Layer[]
  sceneNames?: string[]
}
export const TRACK_COLORS = [
  '#f7652a',
  '#527c89',
  '#a37caa',
  '#be8a3b',
  '#718c61',
  '#cd676d',
  '#656da6',
  '#519894',
]
export const MAX_TRACKS = TRACK_COLORS.length
export const MAX_BARS = 32
export const MAX_NOTES = 4096
export const MIN_PITCH = 0
export const MAX_PITCH = 127
export const uid = () =>
  crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(v, lo))
export const modulo = (n: number, m: number) => ((n % m) + m) % m
export const pitchNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const noteName = (n: number) => pitchNames[modulo(n, 12)] + (Math.floor(n / 12) - 1)
export const black = (n: number) => [1, 3, 6, 8, 10].includes(modulo(n, 12))
export const midiHz = (n: number) => 440 * 2 ** ((n - 69) / 12)
export const db = (v: number) =>
  v <= 0 ? '−∞ dB' : (20 * Math.log10(v)).toFixed(1).replace('-', '−') + ' dB'
export const steps = (p: Project) => p.bars * 16
export const stepTime = (p: Project) => 15 / p.bpm
export const seconds = (p: Project) => steps(p) * stepTime(p)
export const swayed = (step: number, swing: number) => step + (step % 2 === 1 ? swing / 100 : 0)
export const pad2 = (value: number) => String(value).padStart(2, '0')
export const formatClock = (s: number) =>
  pad2(Math.floor(s / 60)) + ':' + pad2(Math.floor(s % 60)) + '.' + pad2(Math.floor((s * 100) % 100))
export const hasSolo = (p: Project) =>
  p.tracks.some(t => t.solo) || p.layers.some(l => l.enabled && l.solo)
export const audible = (strip: Strip, solo: boolean) => !strip.muted && (!solo || strip.solo)
export const niceFilename = (name: string) =>
  name
    .trim()
    .replace(/[^a-zA-Z0-9_\- .\u00c0-\uffef]/g, '')
    .replace(/\s+/g, '-') || 'Strata'
export const DRUMS = [
  { pitch: 36, name: 'Kick' },
  { pitch: 38, name: 'Snare' },
  { pitch: 42, name: 'Closed hat' },
  { pitch: 46, name: 'Open hat' },
  { pitch: 39, name: 'Clap' },
  { pitch: 37, name: 'Rim' },
  { pitch: 45, name: 'Tom' },
  { pitch: 49, name: 'Crash' },
]
export const NOTES_BY_KEY: Record<string, number> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
  Quote: 17,
}
export const DRUM_KEYS = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK']
export const keyLabel = (code: string) =>
  code === 'Semicolon' ? ';' : code === 'Quote' ? "'" : code.replace('Key', '')

type Definition = {
  min: number
  max: number
  step: number
  log?: boolean
  label: string
  format: (v: number) => string
}
const pc = (n: number) => Math.round(n) + '%'
export const hz = (n: number) =>
  n < 1000 ? Math.round(n) + ' Hz' : (n / 1000).toFixed(n < 10000 ? 2 : 1) + ' kHz'
const time = (n: number) => (n < 0.1 ? Math.round(n * 1000) + ' ms' : n.toFixed(2) + ' s')
export const PARAMS: Record<PatchKey, Definition> = {
  tune: { label: 'Tune', min: -24, max: 24, step: 1, format: n => (n > 0 ? '+' : '') + n + ' st' },
  detune: { label: 'Detune', min: 0, max: 50, step: 1, format: n => n + ' ct' },
  cutoff: { label: 'Cutoff', min: 40, max: 20000, step: 1, log: true, format: hz },
  resonance: { label: 'Resonance', min: 0, max: 100, step: 1, format: pc },
  attack: { label: 'Attack', min: 0.002, max: 5, step: 0.001, log: true, format: time },
  decay: { label: 'Decay', min: 0.02, max: 5, step: 0.001, log: true, format: time },
  sustain: { label: 'Sustain', min: 0, max: 100, step: 1, format: pc },
  release: { label: 'Release', min: 0.025, max: 9, step: 0.001, log: true, format: time },
  reverb: { label: 'Reverb', min: 0, max: 100, step: 1, format: pc },
  delay: { label: 'Delay', min: 0, max: 100, step: 1, format: pc },
  chorus: { label: 'Chorus', min: 0, max: 100, step: 1, format: pc },
}

export const INITIAL_PATCH: SynthPatch = {
  wave: 'triangle',
  tune: 0,
  detune: 12,
  poly: true,
  filter: 'lowpass',
  cutoff: 2450,
  resonance: 22,
  attack: 0.28,
  decay: 0.65,
  sustain: 74,
  release: 2.4,
  reverb: 48,
  delay: 24,
  chorus: 36,
  fx: true,
}
function preset(
  id: string,
  name: string,
  category: string,
  values: Partial<SynthPatch>,
  description?: string
): Preset {
  return { id, name, category, description, patch: { ...INITIAL_PATCH, ...values } }
}
export const PRESETS: Preset[] = [
  preset('solar', 'Solar Drift', 'Pad', {}, 'Warm triangle'),
  preset('glass', 'Glass Harbor', 'Keys', {
    wave: 'sine',
    detune: 5,
    cutoff: 7600,
    attack: 0.006,
    decay: 1.6,
    sustain: 22,
    release: 1.35,
    delay: 36,
    chorus: 16,
  }),
  preset(
    'horizon',
    'Pale Horizon',
    'Pad',
    {
      wave: 'sawtooth',
      detune: 17,
      cutoff: 960,
      resonance: 16,
      attack: 0.58,
      decay: 1.2,
      sustain: 76,
      release: 3.65,
      reverb: 62,
      delay: 12,
      chorus: 58,
    },
    'Mellow saw'
  ),
  preset('bloom', 'Soft Bloom', 'Pluck', {
    wave: 'triangle',
    detune: 6,
    cutoff: 4100,
    attack: 0.008,
    decay: 0.43,
    sustain: 8,
    release: 0.56,
    reverb: 37,
    delay: 44,
    chorus: 21,
  }),
  preset('hollow', 'Hollow Reed', 'Lead', {
    wave: 'square',
    detune: 4,
    cutoff: 1170,
    resonance: 15,
    attack: 0.05,
    decay: 0.6,
    sustain: 69,
    release: 0.38,
    reverb: 31,
    delay: 31,
    chorus: 14,
  }),
  preset('sub', 'Sub Current', 'Bass', {
    wave: 'sine',
    detune: 2,
    cutoff: 550,
    resonance: 10,
    attack: 0.012,
    decay: 0.33,
    sustain: 77,
    release: 0.23,
    reverb: 4,
    delay: 0,
    chorus: 2,
    poly: false,
  }),
  preset('analog', 'Amber Keys', 'Keys', {
    wave: 'sawtooth',
    detune: 9,
    cutoff: 1200,
    resonance: 8,
    attack: 0.015,
    decay: 0.69,
    sustain: 31,
    release: 0.68,
    reverb: 23,
    delay: 9,
    chorus: 38,
  }),
  preset(
    'mist',
    'Violet Mist',
    'Pad',
    {
      wave: 'sine',
      detune: 23,
      cutoff: 5700,
      resonance: 18,
      attack: 1.2,
      decay: 2.8,
      sustain: 86,
      release: 6.2,
      reverb: 78,
      delay: 46,
      chorus: 62,
    },
    'Slow sine swell'
  ),
  preset('prism', 'Prism Rain', 'Pluck', {
    wave: 'square',
    detune: 10,
    cutoff: 1800,
    resonance: 30,
    attack: 0.004,
    decay: 0.22,
    sustain: 5,
    release: 0.26,
    reverb: 45,
    delay: 56,
    chorus: 35,
  }),
  preset('brass', 'Copper Wire', 'Lead', {
    wave: 'sawtooth',
    detune: 13,
    cutoff: 3400,
    resonance: 27,
    attack: 0.055,
    decay: 0.24,
    sustain: 82,
    release: 0.32,
    reverb: 25,
    delay: 21,
    chorus: 27,
    poly: false,
  }),
  preset('rubber', 'Rubber Pulse', 'Bass', {
    wave: 'square',
    detune: 3,
    cutoff: 360,
    resonance: 38,
    attack: 0.003,
    decay: 0.25,
    sustain: 48,
    release: 0.19,
    reverb: 4,
    delay: 4,
    chorus: 10,
    poly: false,
  }),
  preset(
    'cloud',
    'Cloud Atlas',
    'Pad',
    {
      wave: 'triangle',
      detune: 22,
      filter: 'highpass',
      cutoff: 220,
      resonance: 9,
      attack: 0.82,
      decay: 1.6,
      sustain: 82,
      release: 5.1,
      reverb: 68,
      delay: 22,
      chorus: 64,
    },
    'Airy chorus'
  ),
  preset('felt', 'Felt Piano', 'Keys', {
    wave: 'triangle',
    detune: 3,
    cutoff: 1360,
    resonance: 11,
    attack: 0.012,
    decay: 1.9,
    sustain: 17,
    release: 0.72,
    reverb: 24,
    delay: 0,
    chorus: 12,
  }),
  preset('tape', 'Tape Flute', 'Lead', {
    wave: 'triangle',
    detune: 19,
    filter: 'bandpass',
    cutoff: 970,
    resonance: 5,
    attack: 0.115,
    decay: 0.68,
    sustain: 73,
    release: 0.63,
    reverb: 34,
    delay: 44,
    chorus: 41,
  }),
  preset('carbon', 'Carbon Bass', 'Bass', {
    wave: 'sawtooth',
    detune: 7,
    cutoff: 430,
    resonance: 9,
    attack: 0.006,
    decay: 0.46,
    sustain: 61,
    release: 0.24,
    reverb: 0,
    delay: 0,
    chorus: 11,
    poly: false,
  }),
  preset('droplet', 'Dewpoint', 'Pluck', {
    wave: 'sine',
    detune: 2,
    cutoff: 6300,
    resonance: 14,
    attack: 0.003,
    decay: 0.29,
    sustain: 2,
    release: 0.27,
    reverb: 62,
    delay: 58,
    chorus: 16,
  }),
  ...padPresets(INITIAL_PATCH),
]
export const KITS: Preset[] = [
  preset('kit1', 'Dune Kit', 'Drums', {
    cutoff: 14500,
    resonance: 0,
    detune: 0,
    reverb: 11,
    delay: 0,
    chorus: 0,
  }),
  preset('kit2', 'Lo-fi Kit', 'Drums', {
    cutoff: 3400,
    resonance: 14,
    tune: -3,
    detune: 0,
    reverb: 20,
    delay: 6,
    chorus: 8,
  }),
  preset('kit3', 'Circuit Kit', 'Drums', {
    cutoff: 17200,
    resonance: 12,
    tune: 3,
    detune: 0,
    reverb: 26,
    delay: 12,
    chorus: 5,
  }),
]
export const factory = (kind: Track['kind']) => (kind === 'drums' ? KITS : PRESETS)
export const recipe = (id: string) => [...PRESETS, ...KITS].find(x => x.id === id) ?? PRESETS[0]
export function toneEqual(p: Tone, b: Tone) {
  return (Object.keys({ ...p, ...b }) as (keyof SynthPatch)[]).every(k => k === 'layer' || p[k] === b[k])
}
export function settingsEqual(p: SynthPatch, b: SynthPatch) {
  const x = p.layer,
    y = b.layer
  return (
    toneEqual(p, b) &&
    (x === y ||
      !!(
        x &&
        y &&
        x.mix === y.mix &&
        x.enabled === y.enabled &&
        x.a.id === y.a.id &&
        x.a.name === y.a.name &&
        x.b.id === y.b.id &&
        x.b.name === y.b.name &&
        toneEqual(x.b.patch, y.b.patch)
      ))
  )
}
export function createTrack(
  index: number,
  kind: Track['kind'] = 'synth',
  preset = factory(kind)[0],
  name?: string
): Track {
  return {
    id: uid(),
    kind,
    name: name ?? (kind === 'drums' ? 'Drums' : 'Synth') + ' ' + (index + 1),
    color: TRACK_COLORS[index % TRACK_COLORS.length],
    patch: { ...preset.patch },
    preset: preset.id,
    volume: 0.78,
    pan: 0,
    muted: false,
    solo: false,
    notes: [],
  }
}
export function newLayer(id: LayerId): Layer {
  return { id, enabled: false, volume: 0.48, pan: 0, muted: false, solo: false, tone: 16000, rate: 1 }
}
export function note(pitch: number, start: number, length = 1, velocity = 0.78): Note {
  return { id: uid(), pitch, start, length, velocity }
}
export function newProject(name = 'Untitled Project'): Project {
  return {
    version: 1,
    id: uid(),
    name,
    bpm: 90,
    bars: 4,
    swing: 0,
    loop: true,
    metronome: false,
    master: 0.78,
    tracks: [createTrack(0)],
    layers: SCENES.map(s => newLayer(s.id)),
  }
}

// The starter session is fully editable. Each part is just ordinary piano-roll events.
export function firstLight(): Project {
  const p = newProject('First Light')
  p.bpm = 84
  p.swing = 8
  const chords = p.tracks[0]
  const bell = createTrack(1, 'synth', recipe('bloom'), 'Pluck')
  const bass = createTrack(2, 'synth', recipe('sub'), 'Bass')
  const drums = createTrack(3, 'drums', KITS[0], 'Drums')
  p.tracks = [chords, bell, bass, drums]
  chords.volume = 0.67
  bell.volume = 0.6
  bell.pan = 0.13
  bass.volume = 0.8
  drums.volume = 0.58
  const shapes = [
    [50, 57, 60, 65, 76],
    [46, 53, 57, 62, 72],
    [48, 55, 62, 64, 71],
    [43, 50, 57, 58, 65],
  ]
  shapes.forEach((shape, bar) => {
    const start = bar * 16
    shape
      .slice(1)
      .forEach((pitch, j) => chords.notes.push(note(pitch, start, 14 - (j % 2), 0.56 + 0.06 * (j % 3))))
    bass.notes.push(note(shape[0] - 12, start, 9, 0.82), note(shape[0] - 5, start + 11, 3, 0.54))
    const pulses = bar % 2 ? [1, 4, 7, 10, 14] : [0, 3, 6, 8, 11, 15]
    pulses.forEach((x, i) => {
      const pitch = [
        shape[2] + 12,
        shape[3] + 12,
        shape[1] + 12,
        shape[4],
        shape[2] + 12,
        shape[4] + 12,
      ][i]
      bell.notes.push(note(pitch, start + x, 2, i === 0 ? 0.9 : 0.52 + 0.1 * (i % 3)))
    })
    ;[0, bar % 2 ? 6 : 7, 10].forEach((x, i) =>
      drums.notes.push(note(36, start + x, 1, i === 0 ? 0.82 : 0.61))
    )
    ;[4, 12].forEach(x => drums.notes.push(note(37, start + x, 1, 0.61)))
    ;[2, 6, 10, 14].forEach((x, i) => drums.notes.push(note(42, start + x, 1, i % 2 ? 0.43 : 0.28)))
  })
  return p
}
