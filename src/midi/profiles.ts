// Coordinates are counted from the bottom left, across the row, then upwards.
// Only the 64 square pads participate. Scene buttons, encoder touch notes and
// side controls must never accidentally trigger an instrument.
export const profiles = {
  keyboard: 'Keyboard · raw notes',
  push2: 'Ableton Push 2',
  classic: 'Launchpad / S / Mini MK1–2',
  launchpad: 'Launchpad MK2 / X / Pro / Mini MK3',
  launchkey: 'Launchkey · keys + 16 pads',
  rack: 'Launchpad · User 1 drum layout',
  linear: 'Generic 8×8 · notes 36–99',
} as const
export type Profile = keyof typeof profiles
export type GridProfile = Exclude<Profile, 'keyboard' | 'launchkey'>
export const gridProfile = (p: Profile): p is GridProfile => p !== 'keyboard' && p !== 'launchkey'
export const isProfile = (p: unknown): p is Profile =>
  typeof p === 'string' && Object.hasOwn(profiles, p)

export const instructions: Record<Profile, string> = {
  keyboard:
    'Play the selected instrument. Drum tracks use General MIDI notes. Choose a pad layout if the grid is sending raw notes.',
  push2:
    'Use the Live port when Live is closed. Alongside Live, press User and choose the User port. Release that port in Live’s MIDI settings if it’s busy.',
  classic:
    'Use the default X–Y layout. The lower-left pad sends 112 and the top-left sends 0. The arrow buttons change octave and preset.',
  launchpad:
    'Use Session or User 2 on the RGB MK2. On X and MK3 models, use Programmer mode and the MIDI port. The lower-left pad sends 11.',
  launchkey:
    'Use the regular MIDI port. Keys play your target track. In Drum mode, pads on channel 10 play the drum track. Change the pad channel here if yours differs.',
  rack: 'For the User 1 drum layout on a Launchpad MK2. The left and right halves send two separate banks of 32 notes.',
  linear:
    'Use this for grids that start with note 36 at the lower left and count up eight notes per row.',
}
export function detectProfile(name: string): Profile {
  if (/push\s*2\b/i.test(name)) return 'push2'
  if (/launchkey|\bLK(Mini)?\s*(25|37|49|61|88|Mini)?\s*(MK\s*[234])\b/i.test(name)) return 'launchkey'
  if (/launchpad|lpad|(^|[^a-z])lp(?:x|mini|pro)(\b|mk)/i.test(name)) {
    if (/mini/i.test(name) && !/mk\s*(3|iii)|mini\s*3/i.test(name)) return 'classic'
    if (/mk\s*(2|3|ii)|pro|rgb|launchpad\s*x|lpx|mini\s*3/i.test(name)) return 'launchpad'
    return 'classic'
  }
  return 'keyboard'
}
export function padNumber(p: GridProfile, cell: number) {
  const x = cell % 8,
    y = Math.floor(cell / 8)
  switch (p) {
    case 'classic':
      return (7 - y) * 16 + x
    case 'launchpad':
      return 11 + y * 10 + x
    case 'rack':
      return 36 + (x >= 4 ? 32 : 0) + 4 * y + (x % 4)
    default:
      return 36 + cell
  }
}
const grids = new Map<GridProfile, Map<number, number>>()
export function padCell(p: GridProfile, number: number) {
  let map = grids.get(p)
  if (!map) {
    map = new Map(Array.from({ length: 64 }, (_, i) => [padNumber(p, i), i]))
    grids.set(p, map)
  }
  return map.get(number)
}
export const launchkeyNotes = [36, 37, 38, 39, 44, 45, 46, 47, 40, 41, 42, 43, 48, 49, 50, 51]
// The two rows are the bottom two rows of a Launchpad drum rack. A second
// contiguous setting supports custom templates on the same keyboard.
export function launchkeyCell(number: number, straight = false) {
  if (straight) return number >= 36 && number < 52 ? number - 36 : -1
  return launchkeyNotes.indexOf(number)
}
export function isSecondaryPort(name: string, profile: Profile) {
  if (profile === 'launchkey') return /incontrol|daw|midi(in|out)2\b|\bport\s*2\b/i.test(name)
  if (profile === 'launchpad') return /\bdaw\b/i.test(name)
  return false
}
export function portRole(name: string) {
  if (/user|midi(in|out)2\s*\(|\bport\s*2\b|:\d+:1\b/i.test(name)) return 'user'
  if (/live|midi(in|out)1\s*\(|\bport\s*1\b|:\d+:0\b/i.test(name)) return 'live'
  return 'unknown'
}
export const velocityCurves = ['Natural', 'Soft touch', 'Firm touch', 'Fixed'] as const
export type Curve = (typeof velocityCurves)[number]
export function velocity(v: number, curve: Curve) {
  if (v <= 0) return 0
  const n = Math.min(1, v / 127)
  if (curve === 'Fixed') return 100 / 127
  if (curve === 'Soft touch') return Math.sqrt(n)
  if (curve === 'Firm touch') return n ** 1.7
  return n
}
export function relativeDelta(value: number) {
  return value >= 64 ? value - 128 : value
}
export const isEncoder = (profile: Profile, cc: number) =>
  profile === 'push2' && (cc === 14 || cc === 15 || (cc >= 71 && cc <= 79))
export type Light = 'off' | 'dim' | 'note' | 'root' | 'playing' | 'step' | 'cursor' | 'beat'
const lightValues: Record<'classic' | 'push2' | 'rgb', Record<Light, number>> = {
  classic: { off: 12, dim: 13, note: 28, root: 63, playing: 60, step: 63, cursor: 60, beat: 29 },
  push2: { off: 0, dim: 124, note: 123, root: 127, playing: 126, step: 127, cursor: 126, beat: 123 },
  rgb: { off: 0, dim: 1, note: 2, root: 9, playing: 21, step: 9, cursor: 21, beat: 3 },
}
export function ledValue(profile: GridProfile, light: Light) {
  return lightValues[profile === 'classic' || profile === 'push2' ? profile : 'rgb'][light]
}

export function launchkeyLights(name: string) {
  return detectProfile(name) === 'launchkey' && /mk\s*(?:2|ii\b)/i.test(name) && !/mini/i.test(name)
}
export type LayoutResult = { profile: Profile; straight?: boolean }
// The first and last pads of the bottom row distinguish the older X-Y
// Launchpad, the decimal layout, the split rack and the two Launchkey banks.
export function identifyPads(left: number, right: number, hint: Profile): LayoutResult | undefined {
  if (left === 112 && right === 119) return { profile: 'classic' }
  if (left === 11 && right === 18) return { profile: 'launchpad' }
  if (left !== 36) return
  if (right === 71) return { profile: 'rack' }
  if (right === 47) return { profile: 'launchkey', straight: false }
  if (right === 43) {
    if (hint === 'launchkey') return { profile: 'launchkey', straight: true }
    return { profile: hint === 'push2' ? 'push2' : 'linear' }
  }
}

// The session matrix uses the visual top left as track 1, scene 1.
// Ableton's numbered lanes and Novation's side buttons use different orders.
export function sessionCell(profile: GridProfile, number: number) {
  const cell = padCell(profile, number)
  if (cell === undefined) return
  return { column: cell % 8, row: 7 - Math.floor(cell / 8) }
}
export function sideButton(profile: GridProfile, row: number, portName = '') {
  if (profile === 'push2') return { status: 176, number: 43 - row }
  if (profile === 'classic') return { status: 144, number: 8 + row * 16 }
  if (profile === 'rack') return { status: 144, number: 100 + row }
  if (profile === 'launchpad') {
    const mk2 = /mk\s*(?:2\b|ii\b)/i.test(portName) && !/mini/i.test(portName)
    return { status: mk2 ? 144 : 176, number: 89 - row * 10 }
  }
}
export function sceneButton(profile: GridProfile, cmd: number, n: number) {
  for (let row = 0; row < 8; row++) {
    const key = sideButton(profile, row)
    if (key && key.number === n && (cmd === key.status || (profile === 'launchpad' && cmd === 144)))
      return row
  }
}
