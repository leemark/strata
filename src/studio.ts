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
import { loadPatches, loadProject, saveProject, STORAGE } from './files.ts'
import type { PatchLibrary } from './files.ts'

export type View = 'Synth' | 'Soundscapes' | 'Sequencer' | 'Mixer'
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
class Studio {
  p: Project
  selected: string
  view: View = 'Synth'
  engine: Engine
  prefs = preferences()
  library: PatchLibrary = loadPatches()
  dialog: DialogName | null = null
  confirm?: Confirmation
  toast?: Toast
  dirty = false
  storageIssue = false
  midi?: MIDIAccess
  private pedalInputs = new Set<string>()
  private bendInput?: string
  private modInput?: string
  midiEnabled = false
  midiBusy = false
  midiStatus = ''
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
    this.engine.hooks = {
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
    return this.track.kind === 'drums' ? factory('drums') : [...factory('synth'), ...this.library.custom]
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
  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }
  get midiInputs() {
    return this.midi ? Array.from(this.midi.inputs.values()) : []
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
  show(dialog: DialogName | null) {
    this.dialog = dialog
    if (dialog) this.engine.releaseAll()
    this.emit()
  }
  ask(config: Confirmation) {
    this.confirm = config
    this.show('confirm')
  }
  switchTo(view: View) {
    this.view = view
    this.emit()
  }
  private snapshotProject(): History {
    return { data: this.p, selected: this.selected }
  }
  private replace(entry: History) {
    this.p = entry.data
    this.selected = this.p.tracks.some(t => t.id === entry.selected)
      ? entry.selected
      : this.p.tracks[0].id
    this.engine.setProject(this.p)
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
    const before = this.past.pop()
    if (!before) return
    this.future.push(this.snapshotProject())
    this.group = undefined
    this.replace(before)
  }
  redo() {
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
    this.future = []
    this.past = []
    this.group = undefined
    this.engine.reset(p)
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
    this.trackEdit(t => Object.assign(t.patch, values), group)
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
    this.engine.releaseAll()
    this.engine.wheel(this.selected, 0, 0)
    this.selected = id
    this.emit()
  }
  addTrack(kind: Track['kind'], preset?: Preset) {
    if (this.p.tracks.length >= MAX_TRACKS) return this.notify('This project has all eight tracks.')
    const t = createTrack(this.p.tracks.length, kind, preset)
    t.color = TRACK_COLORS.find(c => this.p.tracks.every(track => track.color !== c)) ?? t.color
    let index = 1
    const prefix = kind === 'drums' ? 'Drums' : 'Synth'
    while (this.p.tracks.some(tr => tr.name === prefix + ' ' + index)) index++
    t.name = prefix + ' ' + index
    this.edit(p => p.tracks.push(t))
    this.select(t.id)
    this.show(null)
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
    this.trackEdit(t => {
      t.patch = { ...preset.patch }
      t.preset = preset.id
    })
  }
  navigatePreset(delta: number) {
    const bank = this.bank
    const index = bank.findIndex(p => p.id === this.track.preset)
    this.choosePreset(bank[modulo(index + delta, bank.length)])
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

  async toggleMidi(on: boolean) {
    this.midiStatus = ''
    if (!on) {
      this.midiEnabled = false
      if (this.midi) {
        this.midi.onstatechange = null
        for (const input of this.midiInputs) input.onmidimessage = null
      }
      this.disconnectInput()
      this.emit()
      return
    }
    if (!navigator.requestMIDIAccess) {
      this.midiStatus = 'Web MIDI is unavailable here. Try a secure tab in Chrome or Edge.'
      this.emit()
      return
    }
    this.midiBusy = true
    this.emit()
    try {
      this.engine.unlock()
      this.midi = await navigator.requestMIDIAccess()
      this.midiEnabled = true
      this.midi.onstatechange = this.attachMidi
      this.attachMidi()
    } catch {
      this.midiStatus =
        'MIDI access was denied or unavailable. Check the site permissions in your browser.'
    } finally {
      this.midiBusy = false
      this.emit()
    }
  }
  private disconnectInput(id?: string) {
    this.engine.releaseMidi(id)
    if (id === undefined) this.pedalInputs.clear()
    else this.pedalInputs.delete(id)
    this.engine.setHold(this.pedalInputs.size > 0, true)
    const resetBend = this.bendInput !== undefined && (id === undefined || this.bendInput === id)
    const resetMod = this.modInput !== undefined && (id === undefined || this.modInput === id)
    if (resetBend) this.bendInput = undefined
    if (resetMod) this.modInput = undefined
    if (resetBend || resetMod)
      this.engine.wheel(
        this.selected,
        resetBend ? 0 : this.engine.bend,
        resetMod ? 0 : this.engine.modulation
      )
  }
  private attachMidi = (event?: MIDIConnectionEvent) => {
    const port = event?.port
    if (port?.type === 'input' && port.state === 'disconnected') {
      ;(port as MIDIInput).onmidimessage = null
      this.disconnectInput(port.id)
    }
    for (const input of this.midiInputs) input.onmidimessage = this.receiveMidi
    this.emit()
  }
  private receiveMidi = (e: MIDIMessageEvent) => {
    if (!e.data || !this.midiEnabled) return
    const [cmd, key, v] = e.data
    const kind = cmd & 240
    const controller = (e.target as MIDIInput).id
    const source = 'midi-' + controller + '-' + (cmd & 15) + '-' + key
    if (kind === 144 && v > 0) this.engine.noteOn(source, this.track.id, key, v / 127, controller)
    if (kind === 128 || (kind === 144 && !v)) this.engine.noteOff(source)
    if (kind === 224) {
      this.bendInput = controller
      this.engine.wheel(this.track.id, ((v << 7) + key - 8192) / 8192, this.engine.modulation)
    }
    if (kind === 176) {
      if (key === 64) {
        if (v >= 64) this.pedalInputs.add(controller)
        else this.pedalInputs.delete(controller)
        this.engine.setHold(this.pedalInputs.size > 0, true)
      }
      if (key === 1) {
        this.modInput = controller
        this.engine.wheel(this.track.id, this.engine.bend, v / 127)
      }
      if (key === 123 || key === 120) this.engine.releaseMidi(controller)
    }
  }
}

export const studio = new Studio()
export function useStudio() {
  useSyncExternalStore(studio.subscribe, studio.snapshot)
  return studio
}
