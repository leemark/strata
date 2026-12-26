import { MAX_NOTES, clamp, modulo, note, uid } from '../model.ts'
import type { Project, Track, Clip, Note } from '../model.ts'
import { clipAt, defaultClipName } from './clips.ts'
import type { ClipSet } from './clips.ts'

// All positions here are absolute sixteenths on the engine clock. Neither a
// short arrangement nor a tempo edit may reset a long clip's phase.
export type Run = { scene: number; start: number }
export type Cue = { scene: number | null; start: number }
export type Gate = { track: string; pitch: number; velocity: number }
export type Take = {
  track: string
  scene: number
  start: number
  end: number
  clip: Clip
  prior?: Clip
  input?: string
  mic: boolean
  countIn: boolean
  changes: number
  limit: boolean
}
export type SlotState = 'playing' | 'queued' | 'stopping' | 'armed' | 'recording' | 'filled' | 'empty'
export function nextBoundary(position: number, quantum: number) {
  return Math.max(0, Math.ceil((position + 0.00001) / quantum) * quantum)
}

export class SessionClock {
  active = new Map<string, Run>()
  queued = new Map<string, Cue>()
  origin?: number
  take?: Take
  private gates = new Map<Gate, Note>()
  get enabled() {
    return this.origin !== undefined
  }
  get rolling() {
    return this.active.size > 0 || this.queued.size > 0 || !!this.take
  }
  reset() {
    this.origin = undefined
    this.queued.clear()
    this.active.clear()
    this.gates.clear()
    this.take = undefined
  }
  prune(project: Project) {
    for (const state of [this.active, this.queued]) {
      for (const [id, run] of state) {
        const t = project.tracks.find(t => t.id === id)
        if (
          !t ||
          (run.scene !== null &&
            !clipAt(t, run.scene) &&
            !(this.take?.track === id && this.take.scene === run.scene))
        )
          state.delete(id)
      }
    }
  }
  cue(track: string, scene: number | null, start: number) {
    if (this.origin === undefined || start < this.origin) this.origin = start
    if (scene === null && !this.active.has(track)) this.queued.delete(track)
    else this.queued.set(track, { scene, start })
  }
  scene(project: Project, row: number, start: number) {
    for (const t of project.tracks)
      if (t.id !== this.take?.track) this.cue(t.id, clipAt(t, row) ? row : null, start)
  }
  runAt(track: string, step: number) {
    const cue = this.queued.get(track)
    if (cue && cue.start <= step)
      return cue.scene === null ? undefined : { scene: cue.scene, start: cue.start }
    return this.active.get(track)
  }
  // The audio lookahead can cross a boundary before the screen does. Resolve
  // each scheduled step against the pending grid without moving the UI early.
  source(track: Track, step: number) {
    if (this.origin === undefined || step < this.origin) return undefined
    const run = this.runAt(track.id, step)
    if (!run) return null
    const take = this.take
    const clip =
      take && take.track === track.id && take.scene === run.scene && step >= take.end
        ? take.clip
        : clipAt(track, run.scene)
    if (!clip) return null
    return { clip, step: modulo(step - run.start, clip.bars * 16), start: run.start }
  }
  status(track: Track, row: number, position: number): SlotState {
    const id = track.id
    const pending = this.queued.get(id)
    if (this.take?.track === id && this.take.scene === row)
      return position < this.take.start ? 'armed' : 'recording'
    if (pending?.scene === row) return 'queued'
    if (this.active.get(id)?.scene === row) return pending ? 'stopping' : 'playing'
    return clipAt(track, row) ? 'filled' : 'empty'
  }
  begin(
    track: Track,
    scene: number,
    bars: number,
    start: number,
    countIn: boolean,
    input?: string,
    mic = false
  ) {
    const prior = clipAt(track, scene)
    const clip: Clip = prior
      ? { ...prior, notes: prior.notes.slice() }
      : { id: uid(), name: defaultClipName(track, scene), scene, bars, notes: [] }
    const take: Take = {
      track: track.id,
      scene,
      start,
      end: start + clip.bars * 16,
      clip,
      prior,
      input,
      mic,
      countIn,
      changes: 0,
      limit: false,
    }
    this.gates.clear()
    this.take = take
    this.cue(track.id, scene, start)
    return take
  }
  // During count-in, accept the last half-step as a slightly early downbeat.
  strike(gate: Gate, at: number, duration?: number) {
    const take = this.take
    if (!take || take.mic || gate.track !== take.track || at < take.start - 0.5 || at >= take.end) return
    const total = take.end - take.start
    const start = clamp(Math.round(at - take.start), 0, total - 1)
    const notes = take.clip.notes
    const old = notes.findIndex(n => n.pitch === gate.pitch && n.start === start)
    if (old < 0 && notes.length >= MAX_NOTES) {
      take.limit = true
      return
    }
    const n = note(gate.pitch, start, clamp(duration ?? total - start, 1, total - start), gate.velocity)
    if (old >= 0) notes[old] = n
    else notes.push(n)
    take.changes++
    if (duration === undefined) this.gates.set(gate, n)
  }
  release(gate: Gate, at: number) {
    const n = this.gates.get(gate),
      take = this.take
    if (n && take) {
      n.length = clamp(
        Math.round(Math.min(at, take.end) - take.start) - n.start,
        1,
        take.end - take.start - n.start
      )
      this.gates.delete(gate)
    }
  }
  finish(at: number, discard = false) {
    const take = this.take
    if (!take) return
    for (const gate of this.gates.keys()) this.release(gate, at)
    this.take = undefined
    if (this.queued.get(take.track)?.scene === take.scene) this.queued.delete(take.track)
    if (
      (discard || (!take.changes && !take.mic)) &&
      !take.prior &&
      this.active.get(take.track)?.scene === take.scene
    )
      this.active.delete(take.track)
    return take
  }
  advance(position: number) {
    let changed = false
    for (const [id, cue] of this.queued) {
      if (cue.start > position) continue
      this.queued.delete(id)
      if (cue.scene === null) this.active.delete(id)
      else this.active.set(id, { scene: cue.scene, start: cue.start })
      changed = true
    }
    return changed
  }
  snapshot(p: Project, row?: number): ClipSet {
    const result: ClipSet = new Map()
    const starts = Array.from(this.active.values(), v => v.start)
    const reference = row === undefined && starts.length ? Math.max(...starts) : 0
    for (const t of p.tracks) {
      const run = row === undefined ? this.active.get(t.id) : { scene: row, start: 0 }
      if (!run) continue
      const clip = clipAt(t, run.scene)
      if (clip) result.set(t.id, { clip, offset: run.start - reference })
    }
    return result
  }
}
