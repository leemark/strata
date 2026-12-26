import type { Studio } from '../studio.ts'
import type { Take } from './clock.ts'
import { nextBoundary } from './clock.ts'
import {
  clipAt,
  hasScene,
  nextEmpty,
  putClip,
  cloneClip,
  slicePattern,
  repeatNotes,
  sceneName,
  defaultClipName,
  renderClips,
} from './clips.ts'
import { MAX_BARS, stepTime, uid } from '../model.ts'
import type { Clip, Track } from '../model.ts'
import { ClipInput } from '../audio/input.ts'
import { newFileId, decodeFile, peaksOf, storeSample, validateSize } from '../audio/samples.ts'
import { writeWav } from '../files.ts'

export const lengths = [1, 2, 4, 8, 16]
export const launches = [
  { value: 16, label: '1 bar' },
  { value: 8, label: '½ bar' },
  { value: 4, label: '1 beat' },
  { value: 1, label: '1/16' },
]
const storage = 'strata:launcher:v1'
type Options = { bars: number; quantum: number; countIn: boolean }
function preferences(): Options {
  let data: Partial<Options> = {}
  try {
    data = JSON.parse(localStorage.getItem(storage) || '{}') ?? {}
  } catch {
    /* private mode */
  }
  return {
    bars: lengths.includes(data.bars!) ? data.bars! : 2,
    quantum: launches.some(q => q.value === data.quantum) ? data.quantum! : 16,
    countIn: data.countIn !== false,
  }
}
const problem = (error: unknown) =>
  error instanceof Error ? error.message : 'That loop couldn’t be loaded.'

export class Launcher {
  private s: Studio
  settings = preferences()
  row = 0
  exportRow?: number
  // A mic route is chosen explicitly for a column. Hardware settings and
  // permission choices never travel with the project or survive a reload.
  private routes = new Map<string, { device: string; channel: -1 | 0 | 1 }>()
  usesAudio(track: string) {
    return this.routes.has(track)
  }
  get mic() {
    return this.usesAudio(this.s.selected)
  }
  set mic(enabled: boolean) {
    const id = this.s.selected
    if (!enabled) this.routes.delete(id)
    else if (!this.routes.has(id)) this.routes.set(id, { device: '', channel: -1 })
  }
  get device() {
    return this.routes.get(this.s.selected)?.device ?? ''
  }
  set device(value: string) {
    const route = this.routes.get(this.s.selected)
    if (route) route.device = value
  }
  get channel() {
    return this.routes.get(this.s.selected)?.channel ?? -1
  }
  set channel(value: -1 | 0 | 1) {
    const route = this.routes.get(this.s.selected)
    if (route) route.channel = value
  }
  input?: ClipInput
  opening = false
  private importing = 0
  private requests = new Map<string, { row: number }>()
  get loading() {
    return this.importing > 0 || this.requests.size > 0
  }
  loadingRow(id: string) {
    return this.requests.get(id)?.row
  }
  status(t: Track, row: number, step: number) {
    return this.loadingRow(t.id) === row && clipAt(t, row) ? 'queued' : this.clock.status(t, row, step)
  }
  private generation = 0
  private roles = new Map<string, boolean>()
  constructor(studio: Studio) {
    this.s = studio
  }
  changeLength(delta: number) {
    if (this.busy) return
    const index = (lengths.indexOf(this.settings.bars) + delta + lengths.length) % lengths.length
    const bars = lengths[index]
    this.configure({ bars })
    this.s.notify('Loop length · ' + bars + (bars === 1 ? ' bar' : ' bars'))
  }
  toggleCountIn() {
    if (this.busy) return
    this.configure({ countIn: !this.settings.countIn })
    this.s.notify('Count-in ' + (this.settings.countIn ? 'on' : 'off'))
  }
  newRecording(input?: string) {
    if (this.busy) return
    const s = this.s
    const row = nextEmpty(s.track, this.row)
    if (row === undefined) return s.notify('This track has no empty slots.')
    void this.record(s.track, row, input)
  }
  get clock() {
    return this.s.engine.session
  }
  get take() {
    return this.clock.take
  }
  get busy() {
    return this.opening || !!this.take
  }
  configure(changes: Partial<Options>) {
    this.settings = { ...this.settings, ...changes }
    try {
      localStorage.setItem(storage, JSON.stringify(this.settings))
    } catch {
      /* session only */
    }
    this.s.emit()
  }
  get inSession() {
    return this.s.view === 'Session' || this.clock.enabled || this.opening
  }
  get clipSurface() {
    return this.inSession && (this.s.view === 'Session' || this.s.view === 'Mixer')
  }
  grid(input: string) {
    if (!this.clipSurface) return false
    const manual = this.roles.get(input)
    if (manual !== undefined) return manual
    return !(this.take && !this.take.mic && (!this.take.input || this.take.input === input))
  }
  gridMode(input: string, launch: boolean) {
    this.roles.set(input, launch)
    this.s.emit()
  }
  clearRoles() {
    this.roles.clear()
  }
  select(track: Track, row: number) {
    if (this.take && this.take.track !== track.id) return
    this.row = row
    this.s.select(track.id)
    this.s.emit()
  }
  reset() {
    this.row = 0
    this.routes.clear()
    this.clearRoles()
    this.stopPending()
  }
  stopPending() {
    this.generation++
    this.requests.clear()
    this.opening = false
    this.input?.close()
    this.input = undefined
  }
  private begin(at: number, ids: string[]) {
    const e = this.s.engine
    if (e.recording) e.setRecording(false)
    e.gridChanged(at, ids)
  }
  // Decoding is asynchronous. Keep the newest intention per column so a
  // slow file cannot restart a stopped track or replace a more recent cue.
  private launch(tracks: Track[], row: number) {
    const s = this.s,
      e = s.engine
    if (!tracks.length || !e.unlock()) return
    const request = { row }
    const slots = tracks.map(track => ({ id: track.id, clip: clipAt(track, row) }))
    for (const { id } of slots) this.requests.set(id, request)
    const pending = slots.flatMap(({ clip: c }) =>
      c?.audio && !e.loops.buffers.has(c.audio.id) ? [c.audio] : []
    )
    const finish = (error?: Error) => {
      const at = e.boundary(this.settings.quantum)
      const applying: string[] = []
      for (const { id, clip } of slots) {
        if (this.requests.get(id) !== request) continue
        this.requests.delete(id)
        const current = s.p.tracks.find(t => t.id === id)
        if (!current || clipAt(current, row)?.id !== clip?.id || this.take?.track === id) continue
        applying.push(id)
        if (!error) this.clock.cue(id, clip ? row : null, at)
      }
      if (applying.length && !error) this.begin(at, applying)
      else if (applying.length && error) s.notify(problem(error))
      else s.emit()
    }
    if (!pending.length) return finish()
    s.emit()
    void Promise.all(pending.map(a => e.loops.load(e.ctx!, a))).then(
      () => finish(),
      error => finish(error)
    )
  }
  trigger(track: Track, row: number, input?: string) {
    const s = this.s,
      clock = this.clock
    const clip = clipAt(track, row)
    if (this.opening) return s.notify('Waiting for audio input. Cancel the request to change slots.')
    if (this.take?.track === track.id) {
      if (row === this.take.scene) this.finish()
      else s.notify('Finish recording this track before launching another clip on it.')
      return
    }
    if (!clip) {
      if (this.take) return s.notify('One track can record at a time.')
      void this.record(track, row, input)
      return
    }
    this.select(track, row)
    const loading = this.loadingRow(track.id)
    if (this.requests.delete(track.id) && loading === row) {
      s.emit()
      return
    }
    const pending = clock.queued.get(track.id)
    const current = clock.active.get(track.id)
    if (pending && (pending.scene === row || current?.scene === row)) {
      clock.queued.delete(track.id)
      this.cancelIfIdle(pending.start, track.id)
      return
    }
    if (current?.scene === row) return this.stopTrack(track)
    this.launch([track], row)
  }
  launchScene(row: number) {
    const s = this.s
    if (!hasScene(s.p, row)) return s.notify('Record a clip in this row to launch the scene.')
    if (this.opening) return s.notify('Waiting for audio input. Cancel the request to change scenes.')
    this.row = row
    this.launch(
      s.p.tracks.filter(t => t.id !== this.take?.track),
      row
    )
  }
  private cancelIfIdle(at: number, id: string) {
    const e = this.s.engine
    if (!this.clock.rolling) {
      if (this.clock.origin !== undefined && this.clock.origin > e.rawStep() && this.clock.origin > 0)
        this.clock.reset()
      else return e.stop()
    }
    e.gridChanged(at, [id])
  }
  stopTrack(t: Track) {
    const clock = this.clock,
      e = this.s.engine
    if (this.take?.track === t.id) return this.finish()
    if (this.requests.delete(t.id)) this.s.emit()
    const pending = clock.queued.get(t.id)
    if (!clock.active.has(t.id) || pending?.scene === null) {
      if (pending) {
        clock.queued.delete(t.id)
        this.cancelIfIdle(pending.start, t.id)
      }
      return
    }
    if (!e.playing) {
      clock.active.delete(t.id)
      clock.queued.delete(t.id)
      if (!clock.rolling) e.stop()
      else this.s.emit()
      return
    }
    const at = e.boundary(this.settings.quantum)
    clock.cue(t.id, null, at)
    this.begin(at, [t.id])
  }
  stopAll() {
    const { engine: e, p } = this.s
    if (this.take) e.finishTake()
    if (this.opening || this.loading) this.stopPending()
    if (!this.clock.enabled) return this.s.emit()
    if (!this.clock.active.size || !e.playing) return e.stop()
    const at = e.boundary(this.settings.quantum)
    this.clock.queued.clear()
    for (const track of p.tracks) this.clock.cue(track.id, null, at)
    this.begin(
      at,
      p.tracks.map(t => t.id)
    )
  }
  toggle() {
    const s = this.s,
      e = s.engine
    if (e.playing || e.waiting || s.view !== 'Session' || this.clock.rolling) return e.toggle()
    const row = hasScene(s.p, this.row)
      ? this.row
      : s.p.sceneNames?.findIndex((_, i) => hasScene(s.p, i))
    if (row !== undefined && row >= 0) this.launchScene(row)
    else {
      if (!e.unlock()) return
      this.clock.origin = 0
      void e.play()
    }
  }
  toggleRecord(input?: string) {
    const s = this.s
    if (this.busy) return this.finish()
    if (s.engine.recording || !this.inSession) return s.engine.setRecording(!s.engine.recording)
    const active = this.clock.active.get(s.selected)
    const selected = clipAt(s.track, this.row)
    const row =
      active && selected?.scene === active.scene && !selected.audio && !this.mic
        ? active.scene
        : nextEmpty(s.track, this.row)
    if (row === undefined) return s.notify('No empty slots. Use a clip menu to overdub or clear a slot.')
    void this.record(s.track, row, input)
  }
  async record(t: Track, row: number, input?: string) {
    const s = this.s,
      e = s.engine
    if (this.busy) return
    if (!e.unlock()) return
    const existing = clipAt(t, row)
    if (existing?.audio) return s.notify('Choose an empty slot to record another audio clip.')
    this.requests.delete(t.id)
    this.select(t, row)
    const mic = this.mic && !existing
    const bars = existing?.bars ?? this.settings.bars
    if (mic) {
      const generation = ++this.generation
      const recorder = new ClipInput(e.ctx!, () => {
        if (this.input !== recorder) return
        this.cancel()
        s.notify('Input disconnected. Choose an available microphone or interface.')
      })
      recorder.channel = this.channel
      this.opening = true
      this.input = recorder
      s.emit()
      try {
        validateSize(
          s.p,
          Math.ceil(bars * 16 * stepTime(s.p) * e.ctx!.sampleRate) * (this.channel === -1 ? 4 : 2) + 44,
          true
        )
        await recorder.open(this.device)
        if (this.generation !== generation) return
        if (!s.p.tracks.some(current => current.id === t.id && !clipAt(current, row)))
          return this.cancel()
      } catch (error) {
        if (this.generation !== generation) return
        this.stopPending()
        s.notify(
          error instanceof DOMException
            ? 'Audio input unavailable. Check your device and browser microphone permission.'
            : problem(error)
        )
        return
      }
      this.opening = false
    }
    if (!e.playing && !this.clock.enabled) this.clock.origin = e.boundary(16)
    const countIn = this.settings.countIn
    let start = e.boundary(16)
    if (!e.playing && start === 0 && countIn) start = 16
    const current = this.clock.active.get(t.id)
    if (existing && current?.scene === row)
      start = current.start + nextBoundary(e.rawStep() - current.start, existing.bars * 16)
    this.clock.begin(t, row, bars, start, countIn, input, mic)
    if (!mic) {
      if (input) this.roles.delete(input)
      else this.roles.clear()
    }
    if (e.playing) this.syncInput()
    this.begin(start, [t.id])
  }
  syncInput() {
    if (this.input && this.take?.mic) this.input.startTime = this.s.engine.timeAt(this.take.start)
  }
  finish() {
    const take = this.take,
      e = this.s.engine
    if (!take || !e.playing || e.rawStep() < take.start) return this.cancel()
    if (take.prior) {
      e.finishTake()
      return
    }
    const bars = Math.max(1, Math.ceil((e.rawStep() - take.start) / 16))
    if (bars < take.clip.bars) {
      take.clip.bars = bars
      take.end = take.start + bars * 16
      // An early strike just before the bar line may have snapped into the next bar.
      for (const n of take.clip.notes) {
        n.start = Math.min(n.start, bars * 16 - 1)
        n.length = Math.min(n.length, bars * 16 - n.start)
      }
      this.s.emit()
    }
    this.s.notify('Loop closes at the end of this bar.')
  }
  cancel() {
    const e = this.s.engine
    if (this.opening) {
      this.stopPending()
      this.s.emit()
      return
    }
    const before = this.take
    if (!before) return
    e.finishTake(true)
    if (!this.clock.rolling) e.stop()
    else this.s.emit()
  }
  commit(take: Take, discard: boolean) {
    const s = this.s,
      e = s.engine
    const track = s.p.tracks.find(t => t.id === take.track)
    const recorder = this.input
    this.input = undefined
    const failed = () => {
      if (!take.prior && this.clock.active.get(take.track)?.scene === take.scene)
        this.clock.active.delete(take.track)
    }
    try {
      if (discard || !track) {
        failed()
        return
      }
      if (recorder && take.mic) {
        const buffer = recorder.result(e.timeAt(take.end))
        const file = new Blob([writeWav(buffer)], { type: 'audio/wav' })
        this.attachAudio(take.clip, file, buffer)
      } else if (!take.changes) {
        failed()
        s.notify(
          take.prior
            ? 'No new notes. Kept your original clip.'
            : 'No notes played. The slot is still empty.'
        )
        return
      }
      const clip = take.clip
      s.trackEdit(t => putClip(t, clip), undefined, track.id)
      if (clip.audio) e.startCapturedAudio(track.id)
      if (take.limit) s.notify('Clip reached the note limit.')
      else s.notify((take.prior ? 'Overdubbed ' : 'Recorded ') + clip.name, 'Undo', () => s.undo())
    } catch (error) {
      failed()
      s.notify(problem(error))
    } finally {
      recorder?.close()
    }
  }
  private attachAudio(clip: Clip, file: Blob, buffer: AudioBuffer) {
    const s = this.s
    validateSize(s.p, file.size, true)
    const id = newFileId()
    clip.audio = { id, size: file.size, duration: buffer.duration, peaks: peaksOf(buffer) }
    s.engine.loops.buffers.set(id, buffer)
    void storeSample(id, file).then(saved => {
      if (s.p.tracks.some(t => t.clips?.some(c => c.audio?.id === id))) {
        if (!saved) s.notify('Audio is temporary. Export a project file to keep it.')
        s.save()
      }
    })
  }
  async importClip(track: Track, row: number, file: File, bars: number) {
    const s = this.s
    if (!s.engine.unlock()) return
    const generation = this.generation
    this.importing++
    s.emit()
    try {
      const buffer = await decodeFile(s.engine.ctx!, file)
      const current = s.p.tracks.find(t => t.id === track.id)
      if (
        this.generation !== generation ||
        !current ||
        clipAt(current, row) ||
        this.take?.track === current.id
      )
        return
      const name = (file.name.replace(/\.[a-zA-Z0-9]{1,8}$/, '').trim() || 'Audio loop').slice(0, 32)
      const clip: Clip = { id: uid(), name, scene: row, bars, notes: [] }
      this.attachAudio(clip, file, buffer)
      s.trackEdit(t => putClip(t, clip), undefined, track.id)
      this.select(track, row)
      s.notify('Imported ' + name + ' · ' + bars + (bars === 1 ? ' bar' : ' bars'))
    } catch (error) {
      s.notify(problem(error))
    } finally {
      this.importing--
      s.emit()
    }
  }
  clear(track: Track, row: number) {
    if (this.take?.track === track.id) return
    const clip = clipAt(track, row)
    if (!clip) return
    if (this.loadingRow(track.id) === row) this.requests.delete(track.id)
    this.s.trackEdit(
      t => {
        t.clips = t.clips?.filter(c => c.scene !== row)
      },
      undefined,
      track.id
    )
    this.s.notify('Cleared ' + clip.name, 'Undo', () => this.s.undo())
  }
  copy(track: Track, row: number) {
    const c = clipAt(track, row),
      target = nextEmpty(track, row + 1)
    if (!c || target === undefined) return this.s.notify('All slots on this track are full.')
    const copy = cloneClip(c, target)
    copy.name = c.name.slice(0, 27) + ' copy'
    this.s.trackEdit(t => putClip(t, copy), undefined, track.id)
    this.select(track, target)
    this.s.notify('Copied to ' + sceneName(this.s.p, target), 'Undo', () => this.s.undo())
  }
  fromRoll(track: Track, row: number) {
    const s = this.s
    if (clipAt(track, row) || !track.notes.length) return
    s.trackEdit(
      t => putClip(t, slicePattern(track, row, s.p.bars, 0, defaultClipName(t, row))),
      undefined,
      track.id
    )
    this.select(track, row)
  }
  toRoll(track: Track, clip: Clip) {
    const s = this.s
    if (clip.audio) return
    s.ask({
      title: 'Copy clip to sequencer?',
      message:
        'Replace the notes on ' +
        track.name +
        ' with ' +
        clip.name +
        ' repeated or trimmed to the arrangement. You can undo this edit.',
      action: 'Copy notes',
      onConfirm: () => {
        try {
          const notes = repeatNotes(clip, s.p.bars)
          s.engine.stop()
          s.trackEdit(
            t => {
              t.notes = notes
            },
            undefined,
            track.id
          )
          s.select(track.id)
          s.switchTo('Sequencer')
        } catch (error) {
          s.notify(problem(error))
        }
      },
    })
  }
  toArrangement(row?: number) {
    const s = this.s,
      set = this.clock.snapshot(s.p, row)
    if (!set.size) return
    if (Array.from(set.values()).some(c => c.clip.audio))
      return s.notify('Use WAV export to include audio loops. The sequencer edits notes only.')
    const bars = Math.min(MAX_BARS, Math.max(...Array.from(set.values(), c => c.clip.bars)))
    s.ask({
      title: 'Send to sequencer?',
      message:
        'This replaces all sequencer tracks with ' +
        bars +
        (bars === 1 ? ' bar' : ' bars') +
        ' of these loops. Your Session clips stay in place. You can undo this edit.',
      action: 'Send notes',
      onConfirm: () => {
        try {
          const project = renderClips(s.p, set, bars)
          s.engine.stop()
          s.edit(p => {
            p.bars = bars
            p.tracks = project.tracks
          })
          s.switchTo('Sequencer')
        } catch (error) {
          s.notify(problem(error))
        }
      },
    })
  }
}
