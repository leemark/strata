import type { Studio } from '../studio.ts'
import { clamp, MAX_NOTES, note, steps } from '../model.ts'
import type { Track } from '../model.ts'
import { cellAt, chordScale, defaultPlay, padGrid, readPlay, snap } from './layout.ts'
import type { GridMode, PlaySettings, Cell } from './layout.ts'

type Strike = { index: number; track: string; source?: string; voices: string[]; pitches: number[] }
const storage = 'strata:grid:v1'

export class Performance {
  private studio: Studio
  private melodic: 'Notes' | 'Chords' = 'Notes'
  private programming = false
  private previousSynth?: string
  private savedPage = 0
  private cache = new Map<string, Cell[]>()
  settings: PlaySettings = { ...defaultPlay }
  active = new Map<string, Strike>()
  follow = true
  constructor(studio: Studio) {
    this.studio = studio
    try {
      const loaded = JSON.parse(localStorage.getItem(storage) || '{}')
      this.settings = readPlay(loaded)
      if (loaded?.mode === 'Chords') this.melodic = 'Chords'
      if (loaded?.follow === false) this.follow = false
    } catch {
      /* Defaults also cover private browsing. */
    }
  }
  private store() {
    try {
      localStorage.setItem(
        storage,
        JSON.stringify({ ...this.settings, mode: this.melodic, follow: this.follow })
      )
    } catch {
      /* This session remains playable. */
    }
    this.cache.clear()
    this.studio.emit()
  }
  configure(change: Partial<PlaySettings>) {
    this.settings = readPlay({ ...this.settings, ...change })
    this.store()
  }
  get mode(): GridMode {
    return this.modeFor(this.studio.track)
  }
  modeFor(track: Track): GridMode {
    if (this.programming && this.studio.view === 'Pads' && track.id === this.studio.selected)
      return 'Steps'
    return track.kind === 'drums' ? 'Drums' : this.melodic
  }
  get scale() {
    return this.mode === 'Chords' ? chordScale(this.settings.scale) : this.settings.scale
  }
  setMode(mode: GridMode) {
    const s = this.studio
    if (mode === 'Steps') {
      this.programming = true
      if (s.view !== 'Pads') s.switchTo('Pads')
      this.savedPage = Math.floor(s.engine.position() / 8)
      this.store()
      return
    }
    this.programming = false
    const kind = mode === 'Drums' ? 'drums' : 'synth'
    if (s.track.kind !== kind) {
      if (s.track.kind === 'synth') this.previousSynth = s.selected
      const next =
        s.p.tracks.find(t => t.kind === kind && t.id === this.previousSynth) ??
        s.p.tracks.find(t => t.kind === kind)
      if (next) s.select(next.id)
      else s.addTrack(kind)
      if (s.track.kind !== kind) return
    }
    if (mode !== 'Drums') this.melodic = mode
    this.store()
  }
  leaveSteps() {
    this.programming = false
  }
  get pages() {
    return steps(this.studio.p) / 8
  }
  get page() {
    const e = this.studio.engine
    return clamp(
      this.follow && e.playing ? Math.floor(e.position() / 8) : this.savedPage,
      0,
      this.pages - 1
    )
  }
  pageBy(n: number) {
    this.savedPage = clamp(this.page + n, 0, this.pages - 1)
    if (this.studio.engine.playing) this.follow = false
    this.store()
  }
  setFollow(value: boolean) {
    this.savedPage = this.page
    this.follow = value
    this.store()
  }
  cells(track = this.studio.track): Cell[] {
    const mode = this.modeFor(track)
    const page = mode === 'Steps' ? this.page : 0
    const id = [mode, track.kind, page].join('-')
    let grid = this.cache.get(id)
    if (!grid) {
      grid = padGrid(this.settings, mode, track.kind === 'drums', page)
      this.cache.set(id, grid)
    }
    return grid
  }
  inputPitch(track: Track, n: number) {
    if (track.kind === 'drums' || !this.settings.snap) return n
    const scale =
      this.modeFor(track) === 'Chords' ? chordScale(this.settings.scale) : this.settings.scale
    return snap(n, { ...this.settings, scale })
  }
  private toggleStep(track: Track, cell: Cell, velocity: number) {
    const s = this.studio
    const start = cell.step!
    const pitch = cell.pitches[0]
    const active = track.notes.some(n => n.start === start && n.pitch === pitch)
    if (!active && track.notes.length >= MAX_NOTES) {
      s.notify('This track has reached its note limit.')
      return
    }
    s.trackEdit(
      t => {
        if (active) t.notes = t.notes.filter(n => n.start !== start || n.pitch !== pitch)
        else t.notes.push(note(pitch, start, 1, clamp(velocity, 0.01, 1)))
      },
      undefined,
      track.id
    )
    if (!active && !s.engine.playing) s.engine.testNote(track.id, pitch, velocity)
  }
  down(
    key: string,
    track: Track,
    index: number,
    velocity = 0.86,
    source?: string,
    launchkeyDrum = false
  ) {
    if (index < 0 || index >= 64) return
    const s = this.studio
    const cell = launchkeyDrum ? cellAt(this.settings, 'Drums', index, true) : this.cells(track)[index]
    if (this.active.has(key)) this.up(key, true)
    const strike: Strike = { index, track: track.id, source, voices: [], pitches: cell.pitches }
    this.active.set(key, strike)
    if (cell.step !== undefined && !launchkeyDrum) {
      this.toggleStep(track, cell, velocity)
      return cell.detail
    }
    cell.pitches.forEach((pitch, i) => {
      const voice = key + '#' + i
      strike.voices.push(voice)
      s.engine.noteOn(voice, track.id, pitch, clamp(velocity * cell.gain, 0.01, 1), source)
    })
    return cell.label
  }
  up(key: string, force = false) {
    const strike = this.active.get(key)
    if (!strike) return
    this.active.delete(key)
    for (const k of strike.voices) this.studio.engine.noteOff(k, force)
  }
  clearSource(source?: string) {
    for (const [key, strike] of this.active) if (strike.source === source) this.up(key, true)
  }
  reset() {
    this.active.clear()
    this.savedPage = 0
    this.programming = false
  }
}
