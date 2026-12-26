import { DRUMS, clamp, modulo, noteName, pitchNames, MAX_PITCH, MIN_PITCH } from '../model.ts'
export const scales = {
  Major: [0, 2, 4, 5, 7, 9, 11],
  Minor: [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10],
  Lydian: [0, 2, 4, 6, 7, 9, 11],
  Phrygian: [0, 1, 3, 5, 7, 8, 10],
  'Harmonic minor': [0, 2, 3, 5, 7, 8, 11],
  'Major pentatonic': [0, 2, 4, 7, 9],
  'Minor pentatonic': [0, 3, 5, 7, 10],
  Blues: [0, 3, 5, 6, 7, 10],
  Chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
}
export type Scale = keyof typeof scales
export type GridMode = 'Notes' | 'Chords' | 'Drums' | 'Steps'
export interface PlaySettings {
  root: number
  scale: Scale
  octave: number
  snap: boolean
}
export const defaultPlay: PlaySettings = { root: 0, scale: 'Major', octave: 3, snap: false }
export function readPlay(raw: Partial<PlaySettings> | null): PlaySettings {
  return {
    root: Number.isInteger(raw?.root) ? clamp(raw!.root!, 0, 11) : 0,
    scale: raw?.scale && Object.hasOwn(scales, raw.scale) ? raw.scale : 'Major',
    octave: Number.isInteger(raw?.octave) ? clamp(raw!.octave!, 0, 4) : 3,
    snap: raw?.snap === true,
  }
}
export function chordScale(scale: Scale): Scale {
  return scales[scale].length === 7
    ? scale
    : scale === 'Minor pentatonic' || scale === 'Blues'
      ? 'Minor'
      : 'Major'
}
export const scaleNames = Object.keys(scales) as Scale[]
export const chordScales = scaleNames.filter(name => scales[name].length === 7)
export function inScale(pitch: number, p: PlaySettings) {
  return scales[p.scale].includes(modulo(pitch - p.root, 12))
}
export function snap(pitch: number, p: PlaySettings) {
  if (!p.snap || inScale(pitch, p)) return pitch
  // Ties resolve down. A boundary pitch never wraps across the octave range.
  for (let i = 1; i < 12; i++) {
    if (pitch - i >= MIN_PITCH && inScale(pitch - i, p)) return pitch - i
    if (pitch + i <= MAX_PITCH && inScale(pitch + i, p)) return pitch + i
  }
  return pitch
}
export function degree(p: PlaySettings, n: number, scale: Scale = p.scale) {
  const pitches = scales[scale]
  return (
    (p.octave + 1) * 12 +
    p.root +
    Math.floor(n / pitches.length) * 12 +
    pitches[modulo(n, pitches.length)]
  )
}
const chordNames: Record<string, string> = {
  '0,4,7': '',
  '0,3,7': 'm',
  '0,3,6': 'dim',
  '0,4,8': '+',
  '0,2,7': 'sus2',
  '0,5,7': 'sus4',
  '0,7': '5',
  '0,4,7,11': 'maj7',
  '0,3,7,10': 'm7',
  '0,4,7,10': '7',
  '0,3,6,10': 'ø7',
  '0,3,6,9': 'dim7',
  '0,3,7,11': 'mMaj7',
  '0,4,8,11': '+maj7',
}
export function chordLabel(pitches: number[], root?: number) {
  if (pitches.length < 2) return ''
  const notes = [
    ...new Set(
      pitches
        .slice()
        .sort((a, b) => a - b)
        .map(p => modulo(p, 12))
    ),
  ]
  if (notes.length < 2) return ''
  for (const pitch of root === undefined ? notes : [root % 12]) {
    const intervals = notes
      .map(p => modulo(p - pitch, 12))
      .sort((a, b) => a - b)
      .join(',')
    const kind = chordNames[intervals]
    if (kind !== undefined)
      return pitchNames[pitch] + kind + (notes[0] === pitch ? '' : '/' + pitchNames[notes[0]])
  }
  return ''
}
export interface Cell {
  index: number
  pitches: number[]
  label: string
  detail: string
  root: boolean
  gain: number
  step?: number
  row: number
}
export const chordRows = ['Triad', '1st inversion', '2nd inversion', 'Seventh']
export function cellAt(
  p: PlaySettings,
  mode: GridMode,
  index: number,
  drumTrack = false,
  page = 0
): Cell {
  const row = Math.floor(index / 8),
    col = index % 8
  let pitches: number[], label: string, detail: string, step: number | undefined
  let root = false,
    gain = 1
  if (mode === 'Steps') {
    const pitch = drumTrack ? DRUMS[row].pitch : degree(p, row)
    pitches = [pitch]
    step = page * 8 + col
    label = drumTrack ? DRUMS[row].name : noteName(pitch)
    detail = label + ' · step ' + (step + 1)
    root = col % 4 === 0
  } else if (mode === 'Drums') {
    const drum = DRUMS[col]
    pitches = [drum.pitch]
    label = drum.name
    gain = 1 - row * 0.105
    detail = label + ' · ' + Math.round(gain * 100) + '% velocity'
    root = col === 0 || col === 1
  } else if (mode === 'Chords') {
    const offset = col + (row >= 4 ? 7 : 0)
    const variation = row % 4
    const scale = chordScale(p.scale)
    pitches = [0, 2, 4].map(d => degree(p, offset + d, scale))
    const tonic = pitches[0]
    if (variation === 3) pitches.push(degree(p, offset + 6, scale))
    else for (let i = 0; i < variation; i++) pitches.push(pitches.shift()! + 12)
    label = chordLabel(pitches, tonic)
    root = col % 7 === 0
    detail = chordRows[variation] + ' · ' + pitches.map(noteName).join(' ')
    gain = 0.79
  } else {
    const stride = p.scale === 'Chromatic' ? 5 : scales[p.scale].length === 5 ? 2 : 3
    const pitch = degree(p, row * stride + col)
    pitches = [pitch]
    label = noteName(pitch)
    detail = label
    root = modulo(pitch - p.root, 12) === 0
  }
  return { index, pitches, label, detail, step, root, gain, row }
}
export function padGrid(p: PlaySettings, mode: GridMode, drums = false, page = 0) {
  return Array.from({ length: 64 }, (_, i) => cellAt(p, mode, i, drums, page))
}
