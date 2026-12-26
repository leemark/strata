import { setEffects } from './effects.ts'
import type { Effects, EffectChannel } from './effects.ts'
import { Launcher } from './session/launcher.ts'
import { cloneClip, initializeClips } from './session/clips.ts'
import { MidiHub } from './midi/router.ts'
import { Performance } from './play/performance.ts'
import { hasTemporary } from './audio/samples.ts'
import { produce } from 'immer'
import { useSyncExternalStore } from 'react'
import { Engine } from './audio/engine.ts'
import type { Captured } from './audio/engine.ts'
import {
  clamp,
  createTrack,
  factory,
  firstLight,
  MAX_NOTES,
  MAX_TRACKS,
  modulo,
  note,
  settingsEqual,
  steps,
  TRACK_COLORS,
  uid,
} from './model.ts'
import type { Layer, Preset, Project, LayerId, SynthPatch, Track } from './model.ts'
import { adjacentPad, editedTone, makeLayer, pairedPatch, suggestedPad } from './pad-layers.ts'
import type { Slot, pairs } from './pad-layers.ts'
import { loadPatches, loadProject, saveProject, STORAGE } from './files.ts'
import type { PatchLibrary } from './files.ts'

export type View = 'Synth' | 'Pads' | 'Session' | 'Soundscapes' | 'Sequencer' | 'Mixer'
export type DialogName =
  | 'sample'
  | 'export'
  | 'presets'
  | 'shortcuts'
  | 'projects'
  | 'rename'
  | 'new'
  | 'save-patch'
  | 'settings'
  | 'midi'
  | 'session-help'
  | 'clip-name'
  | 'scene-name'
  | 'rename-track'
  | 'add-track'
  | 'visual'
  | 'confirm'
export type Visualization = 'Terrain' | 'Scope' | 'Spectrum'
export type Confirmation = { title: string; message: string; action: string; onConfirm: () => void }
type Prefs = {
  labels: 'Keys' | 'Notes' | 'Off'
  octave: number
  visual: Visualization
  motion: boolean
  computer: boolean
}
type Edit = (p: Project) => void
type History = { data: Project; selected: string }
type Toast = { message: string; action?: string; click?: () => void }

function preferences(): Prefs {
  let data: Partial<Prefs> = {}
  try {
    data = JSON.parse(localStorage.getItem(STORAGE.prefs) || '{}') ?? {}
  } catch {
    /* defaults below */
  }
  return {
    labels: data.labels === 'Notes' || data.labels === 'Off' ? data.labels : 'Keys',
    octave: Number.isInteger(data.octave) ? clamp(data.octave!, -2, 2) : 0,
    visual: data.visual === 'Scope' || data.visual === 'Spectrum' ? data.visual : 'Terrain',
    motion:
      typeof data.motion === 'boolean'
        ? data.motion
        : !matchMedia('(prefers-reduced-motion: reduce)').matches,
    computer: data.computer !== false,
  }
}
export class Studio {
  p: Project
  selected: string
  view: View = 'Synth'
  engine: Engine
  prefs = preferences()
  library: PatchLibrary = loadPatches()
  dialog: DialogName | null = null
  presetCategory = 'All'
  layerSetup = false
  editingB?: string
  confirm?: Confirmation
  toast?: Toast
  dirty = false
  storageIssue = false
  midi: MidiHub
  play: Performance
  launcher: Launcher
  fxId?: string | null
  private taps: number[] = []
  private revision = 0
  private subscriptions = new Set<() => void>()
  private past: History[] = []
  private future: History[] = []
  private group?: string
  private timestamp = 0
  private saveTimer?: number
  private toastTimer?: number

  constructor() {
    let initial: Project | undefined
    try {
      initial = loadProject()
    } catch {
      this.storageIssue = true
    }
    this.p = initial ?? firstLight()
    this.selected = this.p.tracks[0].id
    this.engine = new Engine(this.p)
    this.launcher = new Launcher(this)
    this.play = new Performance(this)
    this.midi = new MidiHub(this)
    this.engine.hooks = {
      released: () => this.play.active.clear(),
      take: (take, discard) => this.launcher.commit(take, discard),
      head: () => this.launcher.input?.firstBeat(),
      started: () => this.launcher.syncInput(),
      stopped: () => this.launcher.stopPending(),
      changed: this.emit,
      error: m => this.notify(m),
      capture: events => this.capture(events),
    }
    if (!initial && !this.storageIssue) this.save()
  }

  subscribe = (listener: () => void) => {
    this.subscriptions.add(listener)
    return () => {
      this.subscriptions.delete(listener)
    }
  }
  snapshot = () => this.revision
  emit = () => {
    this.revision++
    this.subscriptions.forEach(fn => fn())
  }
  get track() {
    return this.p.tracks.find(t => t.id === this.selected) ?? this.p.tracks[0]
  }
  get bank() {
    return this.bankFor(this.track)
  }
  private bankFor(track: Track) {
    return track.kind === 'drums' ? factory('drums') : [...factory('synth'), ...this.library.custom]
  }
  get current(): Preset {
    return (
      this.bank.find(x => x.id === this.track.preset) ?? {
        id: this.track.preset,
        name: 'Custom patch',
        category: 'Custom',
        patch: this.track.patch,
      }
    )
  }
  get modified() {
    return !settingsEqual(this.track.patch, this.current.patch)
  }
  get tone() {
    return editedTone(this.track, this.editingB)
  }
  get initialTone() {
    const layer = this.track.patch.layer
    if (layer?.enabled && this.editingB === this.selected) {
      const saved = this.current.patch.layer?.b
      return (
        (saved?.id === layer.b.id ? saved.patch : this.bank.find(p => p.id === layer.b.id)?.patch) ??
        layer.b.patch
      )
    }
    return this.current.patch
  }
  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }
  tapTempo() {
    const now = performance.now()
    if (now - (this.taps.at(-1) ?? 0) > 1750) this.taps = []
    this.taps.push(now)
    if (this.taps.length > 6) this.taps.shift()
    if (this.taps.length > 1) {
      const tempo = clamp(Math.round((60000 * (this.taps.length - 1)) / (now - this.taps[0])), 40, 240)
      this.edit(p => {
        p.bpm = tempo
      }, 'tempo')
    }
    return this.p.bpm
  }

  pref(prefs: Partial<Prefs>) {
    if (prefs.octave !== undefined || prefs.computer === false) this.engine.releaseAll()
    this.prefs = { ...this.prefs, ...prefs }
    try {
      localStorage.setItem(STORAGE.prefs, JSON.stringify(this.prefs))
    } catch {
      /* session-only settings */
    }
    this.emit()
  }
  notify(message: string, action?: string, click?: () => void) {
    window.clearTimeout(this.toastTimer)
    this.toast = { message, action, click }
    this.toastTimer = window.setTimeout(
      () => {
        this.toast = undefined
        this.emit()
      },
      action ? 4900 : 3000
    )
    this.emit()
  }
  show(dialog: DialogName | null, presetCategory = 'All') {
    if (dialog !== 'presets' || this.engine.previewingLayers) this.engine.stopPresetPreview()
    this.presetCategory = presetCategory
    if (dialog !== 'export') this.launcher.exportRow = undefined
    if (dialog !== 'midi') this.midi.resetCheck()
    this.dialog = dialog
    if (dialog && this.midi.learning) this.midi.endLearn()
    if (dialog && dialog !== 'midi') this.engine.releaseAll()
    this.emit()
  }
  ask(config: Confirmation) {
    this.confirm = config
    this.show('confirm')
  }
  get fxChannel(): EffectChannel | undefined {
    if (this.fxId === null) return this.p
    return (
      this.p.tracks.find(t => t.id === this.fxId) ??
      this.p.layers.find(l => l.id === this.fxId && l.enabled)
    )
  }
  inspectFx(id: string | null | undefined) {
    this.fxId = id
    if (id && this.p.tracks.some(t => t.id === id) && !this.launcher.busy) this.select(id)
    this.emit()
  }
  effects(channel: EffectChannel, values: Partial<Effects>, group?: string) {
    const id = channel.id
    this.edit(
      p => {
        const strip =
          'tracks' in channel
            ? p
            : 'patch' in channel
              ? p.tracks.find(t => t.id === id)
              : p.layers.find(l => l.id === id)
        if (strip) setEffects(strip, values, this.editingB)
      },
      group ? 'effects-' + id + '-' + group : undefined
    )
  }
  private prepareSession() {
    if (!this.p.sceneNames)
      this.replace({ data: produce(this.p, initializeClips), selected: this.selected })
  }
  switchTo(view: View) {
    if (view !== this.view) {
      this.layerSetup = false
      if (this.engine.previewingLayers) this.engine.stopPresetPreview()
    }
    if (view === 'Session') this.prepareSession()
    if (view !== 'Session' && view !== 'Mixer') this.fxId = undefined
    if (view !== this.view && !(this.launcher.clipSurface && (view === 'Session' || view === 'Mixer')))
      this.launcher.clearRoles()
    if (view !== 'Pads') this.play.leaveSteps()
    this.view = view
    this.emit()
  }
  private snapshotProject(): History {
    return { data: this.p, selected: this.selected }
  }
  private replace(entry: History) {
    this.p =
      (this.view === 'Session' || this.engine.session.enabled) && !entry.data.sceneNames
        ? produce(entry.data, initializeClips)
        : entry.data
    this.selected = this.p.tracks.some(t => t.id === entry.selected)
      ? entry.selected
      : this.p.tracks[0].id
    if (!this.p.tracks.some(t => t.id === this.editingB && t.patch.layer?.enabled))
      this.editingB = undefined
    this.engine.setProject(this.p)
    if (this.fxId !== undefined && !this.fxChannel) this.fxId = undefined
    if (this.launcher.take?.mic && this.engine.rawStep() < this.launcher.take.start)
      this.launcher.syncInput()
    this.dirty = true
    this.emit()
    window.clearTimeout(this.saveTimer)
    this.saveTimer = window.setTimeout(() => this.save(), 320)
  }
  edit(operation: Edit, group?: string) {
    const data = produce(this.p, draft => {
      operation(draft)
    })
    if (data === this.p) return
    const now = performance.now()
    if (!group || group !== this.group || now - this.timestamp > 680) {
      this.past.push(this.snapshotProject())
      if (this.past.length > 100) this.past.shift()
    }
    this.timestamp = now
    this.group = group
    this.future = []
    this.replace({ data, selected: this.selected })
  }
  finishEdit() {
    this.group = undefined
  }
  undo() {
    if (this.launcher.busy) {
      this.launcher.cancel()
      this.notify('Cancelled recording')
      return
    }
    const before = this.past.pop()
    if (!before) return
    this.future.push(this.snapshotProject())
    this.group = undefined
    this.replace(before)
  }
  redo() {
    if (this.launcher.busy) return
    const after = this.future.pop()
    if (!after) return
    this.past.push(this.snapshotProject())
    this.group = undefined
    this.replace(after)
  }
  save(manual = false) {
    window.clearTimeout(this.saveTimer)
    try {
      if (hasTemporary(this.p)) throw new Error('Recording could not be saved')
      saveProject(this.p)
      this.dirty = false
      this.storageIssue = false
      if (manual) this.notify('Saved in this browser')
      else this.emit()
      return true
    } catch {
      this.storageIssue = true
      if (manual) this.notify('Storage unavailable. Export a project file to keep your work.')
      else this.emit()
      return false
    }
  }
  open(p: Project) {
    if (this.launcher.busy) this.engine.stop()
    if (this.dirty && !this.save()) {
      this.ask({
        title: 'Leave unsaved project?',
        message:
          'Browser storage is full or unavailable. Export your project file first to keep the latest edits.',
        action: 'Leave project',
        onConfirm: () => this.load(p),
      })
      return
    }
    this.load(p)
  }
  private load(p: Project) {
    this.engine.stop()
    this.p = p
    this.selected = p.tracks[0].id
    this.layerSetup = false
    this.editingB = undefined
    this.future = []
    this.past = []
    this.group = undefined
    this.play.reset()
    this.launcher.reset()
    this.fxId = undefined
    if (this.view === 'Session' && !p.sceneNames) this.p = produce(p, initializeClips)
    this.midi.silence()
    this.engine.reset(this.p)
    this.save()
    this.show(null)
    this.notify('Opened ' + p.name)
  }
  trackEdit(change: (track: Track) => void, group?: string, id = this.track.id) {
    this.edit(
      p => {
        const t = p.tracks.find(x => x.id === id)
        if (t) change(t)
      },
      group ? group + ':' + id : undefined
    )
  }
  patch(values: Partial<SynthPatch>, group?: string) {
    this.trackEdit(t => Object.assign(editedTone(t, this.editingB), values), group)
  }
  toggleLayer(id: LayerId) {
    const layer = this.p.layers.find(l => l.id === id)
    if (!layer) return
    this.layerEdit(id, { enabled: !layer.enabled, muted: false, solo: false })
    if (!layer.enabled && !this.engine.playing) this.engine.audition(true)
  }
  layerEdit(id: LayerId, values: Partial<Layer>, group?: string) {
    this.edit(
      p => {
        const l = p.layers.find(x => x.id === id)
        if (l) Object.assign(l, values)
      },
      group ? group + ':' + id : undefined
    )
  }
  select(id: string) {
    if (this.selected === id) return
    this.layerSetup = false
    if (this.engine.previewingLayers) this.engine.stopPresetPreview()
    this.midi.changeTrack(this.selected)
    if (this.fxId === this.selected) this.fxId = id
    this.selected = id
    this.emit()
  }
  addTrack(kind: Track['kind'], preset?: Preset, focus = true, source: 'notes' | 'audio' = 'notes') {
    if (this.p.tracks.length >= MAX_TRACKS) return this.notify('This project has all eight tracks.')
    const t = createTrack(this.p.tracks.length, kind, preset)
    t.color = TRACK_COLORS.find(c => this.p.tracks.every(track => track.color !== c)) ?? t.color
    let index = 1
    const prefix = source === 'audio' ? 'Audio' : kind === 'drums' ? 'Drums' : 'Synth'
    while (this.p.tracks.some(tr => tr.name === prefix + ' ' + index)) index++
    t.name = prefix + ' ' + index
    if (source === 'audio') {
      t.patch.fx = true
      t.patch.reverb = 0
      t.patch.delay = 0
      t.patch.chorus = 0
    }
    this.edit(p => p.tracks.push(t))
    if (focus) {
      this.select(t.id)
      if (source === 'audio') this.launcher.mic = true
      this.show(null)
    }
    this.notify('Added ' + t.name)
  }
  duplicateTrack() {
    if (this.p.tracks.length >= MAX_TRACKS) return
    const t = structuredClone(this.track)
    t.id = uid()
    t.name = t.name.slice(0, 26) + ' copy'
    t.color = TRACK_COLORS.find(c => this.p.tracks.every(track => track.color !== c)) ?? t.color
    t.notes.forEach(n => {
      n.id = uid()
    })
    if (t.clips) t.clips = t.clips.map(c => cloneClip(c))
    t.solo = false
    this.edit(p => p.tracks.push(t))
    this.select(t.id)
  }
  deleteTrack() {
    if (this.p.tracks.length === 1) return
    const id = this.track.id
    const name = this.track.name
    this.engine.releaseAll()
    this.edit(p => {
      p.tracks = p.tracks.filter(t => t.id !== id)
    })
    this.notify('Removed ' + name, 'Undo', () => this.undo())
  }
  choosePreset(preset: Preset) {
    this.layerSetup = false
    this.editingB = undefined
    this.trackEdit(t => {
      t.patch = { ...preset.patch }
      t.preset = preset.id
    })
  }
  showLayers(open: boolean) {
    this.layerSetup = open
    this.emit()
  }
  focusSound(slot: Slot, track = this.track) {
    this.editingB = slot === 'b' && track.patch.layer?.enabled ? track.id : undefined
    this.finishEdit()
    this.emit()
  }
  usePair(pair: (typeof pairs)[number]) {
    const preset = { ...pair.a, patch: pairedPatch(pair) }
    this.layerSetup = false
    if (this.track.kind === 'drums') return this.addTrack('synth', preset)
    this.choosePreset(preset)
  }
  setSound(slot: Slot, preset: Preset, track = this.track) {
    if (track.kind !== 'synth' || preset.patch.layer || preset.category === 'Drums') return
    const primary = track.patch.layer?.a ??
      this.bankFor(track).find(x => x.id === track.preset) ?? { id: track.preset, name: 'Custom patch' }
    if (track.id === this.selected) this.layerSetup = slot === 'a' && !track.patch.layer
    this.trackEdit(
      t => {
        const layer = t.patch.layer
        if (slot === 'b') {
          t.patch.layer = makeLayer(primary, preset, layer?.mix)
        } else {
          t.preset = preset.id
          t.patch = { ...preset.patch }
          if (layer) {
            layer.a = { id: preset.id, name: preset.name }
            t.patch.layer = layer
          }
        }
      },
      undefined,
      track.id
    )
  }
  togglePadLayer(track = this.track) {
    if (track.kind !== 'synth') return
    if (!track.patch.layer) return this.setSound('b', suggestedPad(track.preset), track)
    this.trackEdit(
      t => {
        if (t.patch.layer) t.patch.layer.enabled = !t.patch.layer.enabled
      },
      undefined,
      track.id
    )
  }
  removePadLayer() {
    this.layerSetup = false
    this.trackEdit(t => {
      if (!t.patch.layer) return
      t.preset = t.patch.layer.a.id
      delete t.patch.layer
    })
    this.notify('Removed sound B', 'Undo', () => this.undo())
  }
  navigatePreset(delta: number, track = this.track, slot: Slot = 'a') {
    const layer = track.patch.layer
    if (layer) {
      const other = slot === 'a' ? layer.b : layer.a
      this.setSound(slot, adjacentPad(layer[slot].id, other.id, delta), track)
      return
    }
    if (slot === 'b') return
    const bank = this.bankFor(track)
    const index = bank.findIndex(p => p.id === track.preset)
    const chosen = bank[modulo(index + delta, bank.length)]
    this.trackEdit(
      t => {
        t.patch = { ...chosen.patch }
        t.preset = chosen.id
      },
      undefined,
      track.id
    )
  }
  private saveLibrary() {
    this.library = { ...this.library }
    try {
      localStorage.setItem(STORAGE.patches, JSON.stringify(this.library))
    } catch {
      this.notify('Preset library is available for this session only.')
    }
    this.emit()
  }
  favorite(id: string) {
    const { favorites } = this.library
    this.library.favorites = favorites.includes(id)
      ? favorites.filter(x => x !== id)
      : [...favorites, id]
    this.saveLibrary()
  }
  savePreset(name: string) {
    if (this.library.custom.length >= 256) {
      this.notify('The preset library is full.')
      return
    }
    const custom: Preset = { id: uid(), name, category: 'Custom', patch: { ...this.track.patch } }
    this.library.custom = [...this.library.custom, custom]
    this.saveLibrary()
    this.choosePreset(custom)
    this.show(null)
    this.notify('Saved ' + name)
  }
  removePreset(id: string) {
    this.library.custom = this.library.custom.filter(p => p.id !== id)
    this.library.favorites = this.library.favorites.filter(p => p !== id)
    this.saveLibrary()
  }
  resize(bars: number, repeat = false) {
    const old = this.p.bars
    if (old === bars) return
    const end = bars * 16
    this.engine.setRecording(false)
    this.edit(p => {
      for (const t of p.tracks) {
        if (repeat && old < bars) {
          const base = t.notes.slice()
          for (let i = old * 16; i < end; i += old * 16)
            for (const n of base) {
              if (n.start + i < end && t.notes.length < MAX_NOTES)
                t.notes.push({ ...n, id: uid(), start: n.start + i })
            }
        }
        t.notes = t.notes.filter(n => n.start < end)
        for (const n of t.notes) n.length = Math.min(n.length, end - n.start)
      }
      p.bars = bars
    })
  }
  private capture(events: Captured[]) {
    this.edit(p => {
      for (const e of events) {
        const track = p.tracks.find(t => t.id === e.track)
        if (!track || e.start >= steps(p)) continue
        const old = track.notes.findIndex(n => n.pitch === e.pitch && n.start === e.start)
        const event = note(e.pitch, e.start, Math.min(e.length, steps(p) - e.start), e.velocity)
        if (old >= 0) track.notes[old] = event
        else if (track.notes.length < MAX_NOTES) track.notes.push(event)
      }
    }, 'record')
  }
}

export const studio = new Studio()
export function useStudio() {
  useSyncExternalStore(studio.subscribe, studio.snapshot)
  return studio
}
