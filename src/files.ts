import { harmonics, textureControls, textureParams } from './textures.ts'
import type { Texture } from './textures.ts'
import { effectButtons, effectControls, fxControls } from './effects.ts'
import type { Effects } from './effects.ts'
import { MAX_FILES, MAX_SAMPLE_BYTES, MAX_SAMPLE_SECONDS, validateSize } from './audio/samples.ts'
import {
  clamp,
  MAX_BARS,
  MAX_NOTES,
  MAX_PITCH,
  MAX_TRACKS,
  MIN_PITCH,
  PARAMS,
  SCENES,
  SCENE_COUNT,
  TRACK_COLORS,
  DRUMS,
  PRESETS,
  KITS,
  newLayer,
  swayed,
  uid,
} from './model.ts'
import type {
  Clip,
  ClipAudio,
  Layer,
  Note,
  PatchKey,
  Preset,
  Project,
  Strip,
  SynthPatch,
  Track,
} from './model.ts'

export const STORAGE = {
  library: 'strata:library:v1',
  active: 'strata:current:v1',
  prefs: 'strata:prefs:v1',
  patches: 'strata:presets:v1',
  project: 'strata:p:',
}
export type ProjectInfo = {
  id: string
  name: string
  saved: number
  tracks: number
  bpm: number
  bars: number
}
export type PatchLibrary = { custom: Preset[]; favorites: string[] }
export const emptyLibrary = (): PatchLibrary => ({ custom: [], favorites: [] })

function invalid(reason: string): never {
  throw new Error('Invalid project. ' + reason)
}
function obj(value: unknown): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== 'object') invalid('Expected an object.')
  return value as Record<string, unknown>
}
function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) invalid('Unexpected list or too many entries.')
  return value
}
function numberIn(value: unknown, min: number, max: number, integer = false) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && value !== Math.round(value))
  )
    invalid('Value outside the supported range.')
  return value
}
function bool(value: unknown): boolean {
  if (typeof value !== 'boolean') invalid('Missing switch setting.')
  return value
}
function name(value: unknown, length = 50) {
  if (typeof value !== 'string' || !value.trim() || value.length > length)
    invalid('Missing or invalid name.')
  return value.trim()
}
function id(value: unknown, used?: Set<string>) {
  const item = name(value, 80)
  if (!/^[a-zA-Z0-9_-]+$/.test(item) || used?.has(item)) invalid('Invalid or duplicate identifier.')
  used?.add(item)
  return item
}
function strip(data: Record<string, unknown>): Strip {
  return {
    volume: numberIn(data.volume, 0, 1.25),
    pan: numberIn(data.pan, -1, 1),
    muted: bool(data.muted),
    solo: bool(data.solo),
  }
}
function readEffects(value: unknown): Effects {
  const data = obj(value)
  const fx: Effects = {
    fx: bool(data.fx),
    reverb: numberIn(data.reverb, 0, 100),
    delay: numberIn(data.delay, 0, 100),
    chorus: numberIn(data.chorus, 0, 100),
  }
  for (const key of effectButtons) if (data[key] !== undefined) fx[key] = bool(data[key])
  for (const key of effectControls)
    if (key !== 'delay' && key !== 'reverb' && data[key] !== undefined) {
      const { min, max } = fxControls[key]
      fx[key] = numberIn(data[key], min, max, true)
    }
  return fx
}
function patch(value: unknown, allowLayer = true): SynthPatch {
  const data = obj(value)
  const { wave, filter } = data
  if (wave !== 'sine' && wave !== 'square' && wave !== 'triangle' && wave !== 'sawtooth')
    invalid('Unknown waveform.')
  if (filter !== 'lowpass' && filter !== 'highpass' && filter !== 'bandpass') invalid('Unknown filter.')
  const knobs = {} as Record<PatchKey, number>
  for (const key of Object.keys(PARAMS) as PatchKey[]) {
    const info = PARAMS[key]
    knobs[key] = numberIn(data[key], info.min, info.max)
  }
  const result: SynthPatch = { ...knobs, wave, filter, poly: bool(data.poly), ...readEffects(data) }
  if (data.texture !== undefined) {
    if (typeof data.texture !== 'string' || !Object.hasOwn(harmonics, data.texture))
      invalid('Unknown oscillator texture.')
    result.texture = data.texture as Texture
  }
  for (const key of textureControls) {
    if (data[key] === undefined) continue
    const { min, max } = textureParams[key]
    result[key] = numberIn(data[key], min, max)
  }
  if (data.layer !== undefined) {
    if (!allowLayer) invalid('Layers require two single synth sounds.')
    const pair = obj(data.layer)
    const a = obj(pair.a),
      b = obj(pair.b)
    result.layer = {
      a: { id: id(a.id), name: name(a.name, 32) },
      b: { id: id(b.id), name: name(b.name, 32), patch: patch(b.patch, false) },
      mix: numberIn(pair.mix, 0, 100, true),
      enabled: bool(pair.enabled),
    }
  }
  return result
}
function values(data: unknown): Preset {
  const p = obj(data)
  return { id: id(p.id), name: name(p.name, 32), category: 'Custom', patch: patch(p.patch) }
}
export function parseProject(text: string): Project {
  if (text.length > 5_000_000) invalid('This file is too large.')
  return parseSession(JSON.parse(text))
}
export function parseSession(raw: unknown): Project {
  const data = obj(raw)
  if (data.version !== 1) invalid('Open a Strata project file.')
  const bars = numberIn(data.bars, 1, MAX_BARS, true)
  const ids = new Set<string>(SCENES.map(s => s.id))
  const assets = new Map<string, ClipAudio>()
  const tracks = list(data.tracks, MAX_TRACKS).map((raw, i): Track => {
    const v = obj(raw)
    const kind = v.kind
    if (kind !== 'drums' && kind !== 'synth') invalid('Unknown instrument.')
    const readNotes = (value: unknown, bars: number) =>
      list(value, MAX_NOTES).map((event): Note => {
        const n = obj(event)
        const pitch = numberIn(n.pitch, MIN_PITCH, MAX_PITCH, true)
        if (kind === 'drums' && !DRUMS.some(d => d.pitch === pitch)) invalid('Unknown drum sound.')
        const start = numberIn(n.start, 0, bars * 16 - 1, true)
        return {
          id: id(n.id, ids),
          pitch,
          start,
          length: numberIn(n.length, 1, bars * 16 - start, true),
          velocity: numberIn(n.velocity, 0.01, 1),
        }
      })
    const notes = readNotes(v.notes, bars)
    const scenes = new Set<number>()
    const clips =
      v.clips === undefined
        ? undefined
        : list(v.clips, SCENE_COUNT).map((raw): Clip => {
            const c = obj(raw)
            const length = numberIn(c.bars, 1, MAX_BARS, true)
            const scene = numberIn(c.scene, 0, SCENE_COUNT - 1, true)
            if (scenes.has(scene)) invalid('Two clips share a slot.')
            scenes.add(scene)
            const notes = readNotes(c.notes, length)
            const clip: Clip = { id: id(c.id, ids), name: name(c.name, 32), scene, bars: length, notes }
            if (c.audio !== undefined) {
              if (notes.length) invalid('An audio clip cannot contain MIDI notes.')
              const audio = obj(c.audio)
              const key = id(audio.id)
              if (!key.startsWith('file-')) invalid('Unknown clip recording.')
              const size = numberIn(audio.size, 1, MAX_SAMPLE_BYTES, true)
              const duration = numberIn(audio.duration, 0.15, MAX_SAMPLE_SECONDS + 0.02)
              const peaks = list(audio.peaks, 240).map(v => numberIn(v, 0, 100))
              const stored = assets.get(key)
              if (stored) {
                if (size !== stored.size || duration !== stored.duration)
                  invalid('Conflicting clip recordings.')
                clip.audio = stored
              } else {
                id(key, ids)
                clip.audio = { id: key as ClipAudio['id'], size, duration, peaks }
                assets.set(key, clip.audio)
              }
            } else if (!notes.length) invalid('Empty MIDI clip.')
            return clip
          })
    return {
      id: id(v.id, ids),
      kind,
      ...(clips && { clips }),
      name: name(v.name, 32),
      color: TRACK_COLORS.find(c => c === v.color) ?? TRACK_COLORS[i],
      preset: id(v.preset),
      patch: patch(v.patch, kind === 'synth'),
      notes,
      ...strip(v),
    }
  })
  if (!tracks.length) invalid('At least one track is required.')
  const entries = list(data.layers, SCENES.length + MAX_FILES).map(obj)
  const layers = SCENES.map(({ id }): Layer => {
    const v = entries.find(x => x.id === id)
    if (!v) return newLayer(id)
    return {
      id,
      enabled: bool(v.enabled),
      tone: numberIn(v.tone, 100, 20000),
      rate: numberIn(v.rate, 0.5, 1.5),
      ...strip(v),
      ...(v.effects !== undefined && { effects: readEffects(v.effects) }),
    }
  })
  for (const v of entries) {
    if (SCENES.some(scene => scene.id === v.id)) continue
    const key = id(v.id, ids)
    if (!key.startsWith('file-')) invalid('Unknown recording.')
    const file = obj(v.sample)
    const duration = numberIn(file.duration, 0.15, MAX_SAMPLE_SECONDS + 0.02)
    const start = numberIn(file.start, 0, duration - 0.049)
    const end = numberIn(file.end, start + 0.049, duration + 0.001)
    const fade = numberIn(file.fade, 0, (end - start) * 0.5 + 0.0001)
    const peaks = list(file.peaks, 240).map(v => numberIn(v, 0, 100))
    layers.push({
      id: key as Layer['id'],
      enabled: bool(v.enabled),
      tone: numberIn(v.tone, 100, 20000),
      rate: numberIn(v.rate, 0.5, 1.5),
      ...strip(v),
      ...(v.effects !== undefined && { effects: readEffects(v.effects) }),
      sample: {
        name: name(file.name, 40),
        size: numberIn(file.size, 1, MAX_SAMPLE_BYTES, true),
        start,
        end,
        fade,
        duration,
        peaks,
        reverse: bool(file.reverse),
      },
    })
  }
  const project: Project = {
    version: 1,
    id: id(data.id),
    name: name(data.name),
    tracks,
    layers,
    bars,
    bpm: numberIn(data.bpm, 40, 240, true),
    swing: numberIn(data.swing, 0, 65),
    master: numberIn(data.master, 0, 1.25),
    loop: bool(data.loop),
    metronome: bool(data.metronome),
  }
  if (data.effects !== undefined) project.effects = readEffects(data.effects)
  if (data.sceneNames !== undefined) {
    project.sceneNames = list(data.sceneNames, SCENE_COUNT).map(v => name(v, 32))
    if (project.sceneNames.length !== SCENE_COUNT) invalid('Expected eight scenes.')
  }
  validateSize(project)
  return project
}
export function loadPatches(): PatchLibrary {
  try {
    const data = obj(JSON.parse(localStorage.getItem(STORAGE.patches) || '{}'))
    const ids = new Set([...PRESETS, ...KITS].map(x => x.id))
    const custom = list(data.custom, 256)
      .map(values)
      .filter(p => !ids.has(p.id))
    return { custom, favorites: list(data.favorites, 512).map(s => id(s)) }
  } catch {
    return emptyLibrary()
  }
}
export function projectList(): ProjectInfo[] {
  try {
    const library = JSON.parse(localStorage.getItem(STORAGE.library) || '[]')
    return list(library, 2000)
      .map(x => {
        const p = obj(x)
        return {
          id: id(p.id),
          name: name(p.name),
          saved: numberIn(p.saved, 0, 1e15),
          tracks: numberIn(p.tracks, 1, MAX_TRACKS),
          bpm: numberIn(p.bpm, 40, 240),
          bars: numberIn(p.bars, 1, MAX_BARS),
        }
      })
      .sort((a, b) => b.saved - a.saved)
  } catch {
    return []
  }
}
export function loadProject(key?: string) {
  const stored = key || localStorage.getItem(STORAGE.active)
  if (stored) {
    const raw = localStorage.getItem(STORAGE.project + stored)
    if (raw) return parseProject(raw)
  }
}
export function saveProject(project: Project) {
  const { id, name, bars, bpm } = project
  const items = projectList().filter(x => x.id !== id)
  const current = { id, name, saved: Date.now(), tracks: project.tracks.length, bpm, bars }
  localStorage.setItem(STORAGE.project + id, JSON.stringify(project))
  localStorage.setItem(STORAGE.library, JSON.stringify([current, ...items]))
  localStorage.setItem(STORAGE.active, id)
}
export function removeProject(key: string) {
  if (localStorage.getItem(STORAGE.active) === key) return
  const items = projectList().filter(x => x.id !== key)
  localStorage.setItem(STORAGE.library, JSON.stringify(items))
  localStorage.removeItem(STORAGE.project + key)
}
export function duplicateProject(project: Project, newName?: string): Project {
  return {
    ...structuredClone(project),
    id: uid(),
    name: (newName || project.name + ' copy').slice(0, 50),
  }
}

export function download(blob: Blob, filename: string) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(blob)
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

// A format 1 MIDI file. Drum events share GM channel 10. Encode note-offs
// before new notes at the same tick to preserve repeated notes in other DAWs.
const bytes = (value: number, size: number) =>
  Array.from({ length: size }, (_, i) => (value >> (8 * (size - i - 1))) & 255)
function variableLength(value: number) {
  const output = [value & 127]
  while ((value >>= 7) > 0) output.unshift((value & 127) | 128)
  return output
}
const chars = (s: string) => Array.from(new TextEncoder().encode(s))
export function writeMidi(project: Project) {
  const quarter = 480
  const end = project.bars * 4 * quarter
  const data = [
    ...chars('MThd'),
    ...bytes(6, 4),
    0,
    1,
    ...bytes(project.tracks.length + 1, 2),
    ...bytes(quarter, 2),
  ]
  function chunk(body: number[]) {
    data.push(...chars('MTrk'), ...bytes(body.length, 4))
    for (const byte of body) data.push(byte)
  }
  chunk([
    0,
    255,
    81,
    3,
    ...bytes(Math.round(60000000 / project.bpm), 3),
    0,
    255,
    88,
    4,
    4,
    2,
    24,
    8,
    ...variableLength(end),
    255,
    47,
    0,
  ])
  project.tracks.forEach((track, i) => {
    const chan = track.kind === 'drums' ? 9 : i
    const events = track.notes
      .flatMap(n => {
        const tick = Math.round((swayed(n.start, project.swing) * quarter) / 4)
        const off = Math.max(
          tick + 1,
          Math.round((swayed(n.start + n.length, project.swing) * quarter) / 4)
        )
        return [
          { time: tick, data: [144 + chan, n.pitch, clamp(Math.round(n.velocity * 127), 1, 127)] },
          { time: off, data: [128 + chan, n.pitch, 0] },
        ]
      })
      .sort((a, b) => a.time - b.time || a.data[0] - b.data[0])
    const title = chars(track.name)
    const body = [
      0,
      255,
      3,
      ...variableLength(title.length),
      ...title,
      0,
      176 + chan,
      7,
      Math.min(127, Math.round(track.volume * 127)),
      0,
      176 + chan,
      10,
      Math.round((track.pan + 1) * 63.5),
    ]
    let at = 0
    for (const e of events) {
      body.push(...variableLength(e.time - at), ...e.data)
      at = e.time
    }
    chunk([...body, ...variableLength(end - at), 255, 47, 0])
  })
  return new Uint8Array(data)
}

// Interleaved signed 16-bit PCM with a standard 44-byte RIFF header.
export function writeWav(
  buffer: Pick<AudioBuffer, 'numberOfChannels' | 'sampleRate' | 'length' | 'getChannelData'>,
  start = 0,
  frames = buffer.length - start,
  fade = 0
) {
  const { numberOfChannels: channels, sampleRate: rate } = buffer
  const length = frames * channels * 2
  const data = new ArrayBuffer(length + 44)
  const view = new DataView(data)
  const u32 = (pos: number, n: number) => view.setUint32(pos, n, true)
  const u16 = (pos: number, n: number) => view.setUint16(pos, n, true)
  const ascii = (pos: number, s: string) => chars(s).forEach((code, i) => view.setUint8(pos + i, code))
  ascii(0, 'RIFF')
  u32(4, length + 36)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, channels)
  u32(24, rate)
  u32(28, rate * channels * 2)
  u16(32, channels * 2)
  u16(34, 16)
  ascii(36, 'data')
  u32(40, length)
  const values = Array.from({ length: channels }, (_, i) => buffer.getChannelData(i))
  let pos = 44
  for (let i = 0; i < frames; i++) {
    const gain = fade ? Math.min(1, (frames - i - 1) / fade) : 1
    for (let c = 0; c < channels; c++) {
      const v = clamp(values[c][i + start] * gain, -1, 1)
      view.setInt16(pos, Math.round(v * (v < 0 ? 32768 : 32767)), true)
      pos += 2
    }
  }
  return data
}
