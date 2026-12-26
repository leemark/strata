import { textureParams, textureValue } from '../textures.ts'
import { editedTone, padBlend } from '../pad-layers.ts'
import type { TextureControl } from '../textures.ts'
import { controlChange, effectControls, fxControls, resolveEffects, settingsFor } from '../effects.ts'
import type { FxControl } from '../effects.ts'
import { clamp, db, modulo, PARAMS, SCENES } from '../model.ts'
import type { PatchKey, Track, SceneId } from '../model.ts'
import { fromUnit, toUnit } from '../values.ts'
import type { Normalized } from '../values.ts'
import type { Studio } from '../studio.ts'
import type { Profile } from './profiles.ts'
import { relativeDelta } from './profiles.ts'

const switches = {
  undo: 'Undo',
  redo: 'Redo',
  showSynth: 'Show synth',
  showMixer: 'Show mixer',
  showRoll: 'Show sequencer',
  showPads: 'Show pads',
  showSession: 'Show Session',
  stopClips: 'Stop all clips',
  showScapes: 'Show soundscapes',
  chords: 'Chord mode',
  drums: 'Drum mode',
  play: 'Play / pause',
  stop: 'Stop',
  record: 'Record',
  metronome: 'Metronome',
  loop: 'Loop',
  arp: 'Arpeggiator',
  hold: 'Hold',
  mute: 'Mute',
  solo: 'Solo',
  fx: 'Effects',
  showEffects: 'Open channel effects',
  rackPower: 'Bypass channel effects',
  rackDelay: 'Delay on / off',
  rackReverb: 'Reverb on / off',
  rackSync: 'Delay sync',
  rackStereo: 'Ping-pong echo',
  previous: 'Previous preset',
  next: 'Next preset',
  nextPadB: 'Next pad B',
  previousPadB: 'Previous pad B',
  padLayer: 'Toggle pad layer',
  trackLeft: 'Previous track',
  trackRight: 'Next track',
  octaveUp: 'Octave up',
  octaveDown: 'Octave down',
  steps: 'Step mode',
  notes: 'Note mode',
  layout: 'Notes / chords',
  pageLeft: 'Previous page',
  pageRight: 'Next page',
  tap: 'Tap tempo',
}
const continuous = {
  padBlend: padBlend.label,
  master: 'Master volume',
  volume: 'Track volume',
  pan: 'Track pan',
  tempo: 'Tempo',
  swing: 'Swing',
}
type ButtonField = 'mute' | 'solo' | 'toggle'
type StripId = `${'track' | 'sample'}${number}` | SceneId
type ButtonTarget = `${StripId}-${ButtonField}`
type LaunchTarget = `clip-${number}-${number}` | `scene-${number}` | `stop-${number}`
const launchAction = (value: string): value is LaunchTarget =>
  /^(clip-[1-8]-[1-8]|(scene|stop)-[1-8])$/.test(value)
export type Action = keyof typeof switches | ButtonTarget | LaunchTarget
type RackTarget = `rack-${FxControl}`
type MixTarget = `${StripId | 'output'}-${'delay' | 'reverb'}`
type Level = 'volume' | 'pan'
export type Target =
  PatchKey | TextureControl | Action | keyof typeof continuous | StripTarget | RackTarget | MixTarget
export function rackEncoder(s: Studio, index: number): RackTarget {
  const channel = s.fxChannel ?? s.track
  const time = resolveEffects(settingsFor(channel, s.editingB)).sync ? 'division' : 'milliseconds'
  const keys: FxControl[] = [
    'delay',
    time,
    'feedback',
    'echoTone',
    'reverb',
    'roomSize',
    'preDelay',
    'roomTone',
  ]
  return ('rack-' + keys[index]) as RackTarget
}
type StripTarget = `${StripId}-${Level}`

export const macros: Record<Track['kind'], Target[]> = {
  synth: ['cutoff', 'resonance', 'attack', 'release', 'reverb', 'delay', 'chorus', 'volume'],
  drums: ['cutoff', 'resonance', 'tune', 'pan', 'reverb', 'delay', 'chorus', 'volume'],
}
export function performanceControls(track: Track): Target[] {
  const defaults = macros[track.kind]
  return track.patch.layer?.enabled ? defaults.map(t => (t === 'chorus' ? 'padBlend' : t)) : defaults
}
const pushButtons: Record<number, Target> = {
  3: 'tap',
  9: 'metronome',
  14: 'tempo',
  15: 'swing',
  29: 'stop',
  31: 'layout',
  44: 'previous',
  45: 'next',
  46: 'trackLeft',
  47: 'trackRight',
  50: 'notes',
  51: 'showSession',
  54: 'octaveDown',
  55: 'octaveUp',
  60: 'mute',
  61: 'solo',
  62: 'pageLeft',
  63: 'pageRight',
  79: 'master',
  85: 'play',
  86: 'record',
  119: 'undo',
  110: 'showSynth',
  112: 'showMixer',
  113: 'showRoll',
  58: 'showPads',
}
const classicButtons: Record<number, Target> = {
  104: 'octaveUp',
  105: 'octaveDown',
  106: 'previous',
  107: 'next',
  108: 'showSession',
  109: 'notes',
  110: 'chords',
  111: 'showMixer',
}
const mk2Buttons: Record<number, Target> = {
  91: 'octaveUp',
  92: 'octaveDown',
  93: 'previous',
  94: 'next',
  95: 'showSession',
  96: 'notes',
  ...classicButtons,
}
const launchkeyButtons: Record<number, Target> = {
  102: 'trackRight',
  103: 'trackLeft',
  112: 'previous',
  113: 'next',
  114: 'stop',
  115: 'play',
  116: 'loop',
  117: 'record',
}
const general: Record<number, Target> = {
  7: 'volume',
  10: 'pan',
  71: 'resonance',
  72: 'release',
  73: 'attack',
  74: 'cutoff',
  91: 'reverb',
  93: 'chorus',
  94: 'delay',
}
export function standard(
  profile: Profile,
  kind: Track['kind'],
  cc: number,
  ch: number,
  track?: Track,
  shifted = false
): Target | undefined {
  if (profile === 'push2') {
    if (shifted && kind === 'synth') {
      if (cc === 31) return 'padLayer'
      if (track?.patch.layer && (cc === 44 || cc === 45)) return cc === 44 ? 'previousPadB' : 'nextPadB'
    }
    if (cc >= 71 && cc <= 78)
      return (track && !shifted ? performanceControls(track) : macros[kind])[cc - 71]
    return pushButtons[cc]
  }
  if (profile === 'classic') return classicButtons[cc]
  if (profile === 'launchpad' || profile === 'rack') return mk2Buttons[cc]
  if (profile === 'launchkey') {
    if (cc === 7) return 'master'
    if (cc >= 21 && cc <= 28) return (track ? performanceControls(track) : macros[kind])[cc - 21]
    if (cc >= 41 && cc <= 48) return ('track' + (cc - 40) + '-volume') as Target
    if (launchkeyButtons[cc]) return launchkeyButtons[cc]
    // Standalone MK3 transport buttons share cutoff CC numbers on channel 16.
    if (ch === 16 && cc >= 74 && cc <= 77) return undefined
  }
  return general[cc]
}
const stripButton = (t: Target): t is ButtonTarget => /-(mute|solo|toggle)$/.test(t)
export const isAction = (t: Target): t is Action =>
  Object.hasOwn(switches, t) || stripButton(t) || launchAction(t)
export function isTarget(t: unknown): t is Target {
  if (typeof t !== 'string') return false
  if (launchAction(t)) return true
  if (t.startsWith('rack-')) return effectControls.includes(t.slice(5) as FxControl)
  if (/^(track[1-8]|sample[1-6]|output|rain|ocean|forest|fire|wind|night)-(delay|reverb)$/.test(t))
    return true
  if ([switches, continuous, PARAMS, textureParams].some(x => Object.hasOwn(x, t))) return true
  const match = /^([a-z]+[0-9]?)-(volume|pan|mute|solo|toggle)$/.exec(t)
  return (
    !!match &&
    !(match[1].startsWith('track') && match[2] === 'toggle') &&
    (/^(track[1-8]|sample[1-6])$/.test(match[1]) || SCENES.some(scene => scene.id === match[1]))
  )
}
function destination(s: Studio, t: Target) {
  const [code, prop] = t.split('-')
  const strip = code.startsWith('track')
    ? s.p.tracks[Number(code.slice(5)) - 1]
    : code.startsWith('sample')
      ? s.p.layers.filter(layer => layer.sample)[Number(code.slice(6)) - 1]
      : s.p.layers.find(l => l.id === code)
  return { strip, prop: prop as Level | ButtonField }
}
export function titleFor(t: Target, s?: Studio) {
  if (launchAction(t)) {
    const [kind, col, row] = t.split('-')
    if (kind === 'scene') return 'Launch scene ' + col
    const title = s?.p.tracks[Number(col) - 1]?.name ?? 'Track ' + col
    return kind === 'stop' ? 'Stop clips · ' + title : title + ' · Slot ' + row
  }
  if (t.startsWith('rack-')) return fxControls[t.slice(5) as FxControl].label
  if (isAction(t) && !stripButton(t)) return switches[t]
  if (Object.hasOwn(textureParams, t)) return 'Texture ' + textureParams[t as TextureControl].label
  if (Object.hasOwn(PARAMS, t)) return PARAMS[t as PatchKey].label
  if (Object.hasOwn(continuous, t)) return continuous[t as keyof typeof continuous]
  const [code, field] = t.split('-')
  const strip = s && destination(s, t).strip
  const name =
    code === 'output'
      ? 'Master'
      : strip && 'name' in strip
        ? strip.name
        : (strip?.sample?.name ??
          SCENES.find(x => x.id === code)?.name ??
          code.replace('track', 'Track ').replace('sample', 'Sample '))
  return field === 'toggle' ? 'Toggle ' + name : name + ' ' + field
}
export function mixerTarget(
  s: Studio,
  id: string | undefined,
  level: Level | ButtonField | 'delay' | 'reverb'
): Target {
  if (!id) return 'master'
  const track = s.p.tracks.findIndex(t => t.id === id)
  if (track >= 0) return ('track' + (track + 1) + '-' + level) as Target
  const file = s.p.layers.filter(l => l.sample).findIndex(l => l.id === id)
  return ((file >= 0 ? 'sample' + (file + 1) : id) + '-' + level) as Target
}
const levelSpec: Normalized = { min: 0, max: 1.25, step: 0.001 }
const panSpec: Normalized = { min: -1, max: 1, step: 0.01 }

type Value = {
  info: Normalized
  value: number
  write: (n: number) => void
  format: (n: number) => string
}
export function targetValue(s: Studio, t: Target, track: Track): Value | undefined {
  const group = 'midi-' + t
  if (isAction(t)) return
  if (t === 'padBlend') {
    if (track.kind !== 'synth' || !track.patch.layer?.enabled) return
    return {
      info: padBlend,
      value: track.patch.layer.mix,
      format: padBlend.format,
      write: n =>
        s.trackEdit(
          sound => {
            if (sound.patch.layer?.enabled) sound.patch.layer.mix = n
          },
          group,
          track.id
        ),
    }
  }
  const tone = editedTone(track, s.editingB)
  if (t === 'delay' || t === 'reverb') {
    const spec = fxControls[t]
    return {
      info: spec,
      value: tone[t],
      format: spec.format,
      write: n => s.effects(track, controlChange(t, n), group),
    }
  }
  if (t.startsWith('rack-') || t.endsWith('-delay') || t.endsWith('-reverb')) {
    const [which, field] = t.split('-')
    const strip =
      which === 'rack' ? (s.fxChannel ?? track) : which === 'output' ? s.p : destination(s, t).strip
    if (!strip) return
    const key = field as FxControl
    const spec = fxControls[key],
      value = resolveEffects(settingsFor(strip, s.editingB))[key]
    return {
      info: spec,
      value,
      format: spec.format,
      write: n => s.effects(strip, controlChange(key, n), group),
    }
  }
  if (Object.hasOwn(textureParams, t)) {
    if (track.kind !== 'synth' || !tone.texture) return
    const key = t as TextureControl
    return {
      info: textureParams[key],
      value: textureValue(tone, key),
      format: textureParams[key].format,
      write: n =>
        s.trackEdit(
          v => {
            editedTone(v, s.editingB)[key] = n
          },
          group,
          track.id
        ),
    }
  }
  if (Object.hasOwn(PARAMS, t)) {
    const key = t as PatchKey
    return {
      info: PARAMS[key],
      value: tone[key],
      format: PARAMS[key].format,
      write: n =>
        s.trackEdit(
          v => {
            editedTone(v, s.editingB)[key] = n
          },
          group,
          track.id
        ),
    }
  }
  if (t === 'master')
    return {
      info: levelSpec,
      value: s.p.master,
      write: n =>
        s.edit(p => {
          p.master = n
        }, group),
      format: db,
    }
  if (t === 'tempo' || t === 'swing')
    return {
      info: t === 'tempo' ? { min: 40, max: 240, step: 1 } : { min: 0, max: 65, step: 1 },
      value: t === 'tempo' ? s.p.bpm : s.p.swing,
      write: n =>
        s.edit(p => {
          if (t === 'tempo') p.bpm = n
          else p.swing = n
        }, group),
      format: n => String(n) + (t === 'tempo' ? ' BPM' : '%'),
    }
  const { strip, prop } = t === 'volume' || t === 'pan' ? { strip: track, prop: t } : destination(s, t)
  if (!strip || (prop !== 'volume' && prop !== 'pan')) return
  return {
    info: prop === 'volume' ? levelSpec : panSpec,
    value: strip[prop],
    format:
      prop === 'volume'
        ? db
        : v => (Math.abs(v) < 0.01 ? 'C' : (v < 0 ? 'L ' : 'R ') + Math.abs(Math.round(v * 100))),
    write: n => {
      if ('kind' in strip)
        s.trackEdit(
          tr => {
            tr[prop] = n
          },
          group,
          strip.id
        )
      else s.layerEdit(strip.id, { [prop]: n }, group)
    },
  }
}
export function moveControl(value: Value, raw: number, relative: boolean, target: Target) {
  const { info } = value
  let next: number
  if (relative) {
    const delta = relativeDelta(raw)
    if (delta === 0) return value.value
    const minimum = info.step
    next = fromUnit(toUnit(value.value, info) + delta / 148, info)
    if (Math.abs(next - value.value) < minimum * Math.abs(delta))
      next = clamp(value.value + minimum * delta, info.min, info.max)
  } else {
    next = fromUnit(raw / 127, info)
    if (info === panSpec && raw === 64) next = 0
    if (target === 'tempo') next = 40 + Math.round((raw / 127) * 200)
  }
  value.write(Number(next.toFixed(6)))
  return next
}
export function switchControl(s: Studio, action: Action, track: Track, input?: string) {
  const e = s.engine
  if (launchAction(action)) {
    const [kind, col, row] = action.split('-')
    if (kind !== 'stop' && !s.launcher.clipSurface) s.switchTo('Session')
    if (kind === 'scene') return s.launcher.launchScene(Number(col) - 1)
    const t = s.p.tracks[Number(col) - 1]
    if (!t) return
    if (kind === 'stop') return s.launcher.stopTrack(t)
    return s.launcher.trigger(t, Number(row) - 1, input)
  }
  if (
    ['steps', 'notes', 'layout', 'showSynth', 'showPads', 'showRoll'].includes(action) &&
    track.id !== s.selected
  )
    s.select(track.id)
  if (stripButton(action)) {
    const { strip, prop } = destination(s, action)
    if (!strip) return
    if (prop === 'toggle' && 'enabled' in strip) {
      s.toggleLayer(strip.id)
    } else if (prop === 'mute' || prop === 'solo') {
      const key = prop === 'mute' ? 'muted' : 'solo'
      if ('kind' in strip)
        s.trackEdit(
          t => {
            t[key] = !t[key]
          },
          undefined,
          strip.id
        )
      else s.layerEdit(strip.id, { [key]: !strip[key] })
    }
    return
  }
  switch (action) {
    case 'showEffects':
      if (s.view !== 'Session' && s.view !== 'Mixer') s.switchTo('Mixer')
      s.inspectFx(s.fxChannel ? undefined : track.id)
      break
    case 'rackPower':
    case 'rackDelay':
    case 'rackReverb':
    case 'rackSync':
    case 'rackStereo': {
      const strip = s.fxChannel ?? track
      const key = (
        {
          rackPower: 'fx',
          rackDelay: 'delayOn',
          rackReverb: 'reverbOn',
          rackSync: 'sync',
          rackStereo: 'pingPong',
        } as const
      )[action]
      const value = resolveEffects(settingsFor(strip, s.editingB))
      const module = key === 'delayOn' || key === 'reverbOn'
      s.effects(strip, module ? { [key]: !(value.fx && value[key]), fx: true } : { [key]: !value[key] })
      break
    }
    case 'undo':
      s.undo()
      break
    case 'redo':
      s.redo()
      break
    case 'showSynth':
      s.switchTo('Synth')
      break
    case 'showScapes':
      s.switchTo('Soundscapes')
      break
    case 'showMixer':
      s.switchTo('Mixer')
      break
    case 'showRoll':
      s.switchTo('Sequencer')
      break
    case 'showSession':
      s.switchTo('Session')
      break
    case 'stopClips':
      s.launcher.stopAll()
      break
    case 'showPads':
      s.switchTo('Pads')
      break
    case 'chords':
      s.switchTo('Pads')
      s.play.setMode('Chords')
      break
    case 'drums':
      s.switchTo('Pads')
      s.play.setMode('Drums')
      break
    case 'play':
      s.launcher.toggle()
      break
    case 'record':
      s.launcher.toggleRecord()
      break
    case 'stop':
      e.stop()
      break
    case 'metronome':
    case 'loop':
      s.edit(p => {
        p[action] = !p[action]
      })
      break
    case 'hold':
      e.setHold(!e.hold)
      break
    case 'arp':
      e.setArp(e.arp === 'Off' ? 'Up' : 'Off')
      break
    case 'mute':
    case 'solo':
      s.trackEdit(
        t => {
          if (action === 'mute') t.muted = !t.muted
          else t.solo = !t.solo
        },
        undefined,
        track.id
      )
      break
    case 'fx':
      s.trackEdit(
        t => {
          const patch = editedTone(t, s.editingB)
          patch.fx = !patch.fx
        },
        undefined,
        track.id
      )
      break
    case 'padLayer':
      s.togglePadLayer(track)
      break
    case 'previousPadB':
    case 'nextPadB':
      s.navigatePreset(action === 'nextPadB' ? 1 : -1, track, 'b')
      break
    case 'previous':
    case 'next':
      s.navigatePreset(action === 'next' ? 1 : -1, track)
      break
    case 'trackLeft':
    case 'trackRight':
      s.select(
        s.p.tracks[
          modulo(s.p.tracks.indexOf(s.track) + (action === 'trackLeft' ? -1 : 1), s.p.tracks.length)
        ].id
      )
      break
    case 'octaveUp':
    case 'octaveDown':
      s.play.configure({ octave: s.play.settings.octave + (action === 'octaveUp' ? 1 : -1) })
      break
    case 'pageLeft':
    case 'pageRight':
      s.play.pageBy(action === 'pageLeft' ? -1 : 1)
      break
    case 'steps':
      s.play.setMode('Steps')
      break
    case 'notes':
      s.switchTo('Pads')
      s.play.setMode(s.track.kind === 'drums' ? 'Drums' : 'Notes')
      break
    case 'layout':
      s.switchTo('Pads')
      s.play.setMode(
        s.track.kind === 'drums'
          ? s.play.mode === 'Drums'
            ? 'Steps'
            : 'Drums'
          : s.play.mode === 'Notes'
            ? 'Chords'
            : 'Notes'
      )
      break
    case 'tap':
      s.tapTempo()
      break
  }
}
