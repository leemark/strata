import { DRUMS, MAX_PITCH, MIN_PITCH, clamp, modulo, stepTime, steps, swayed } from '../model.ts'
import type { Project, LayerId } from '../model.ts'
import { Graph, noteDuration } from './graph.ts'
import type { Voice } from './graph.ts'
import { decodeFile, loopBuffer, originalFile } from './samples.ts'
import { writeWav } from '../files.ts'

type Held = {
  controller?: string
  track: string
  pitch: number
  velocity: number
  down: boolean
  voice?: Voice
  begin?: number
}
export type Captured = { track: string; pitch: number; velocity: number; start: number; length: number }
export type Arp = 'Off' | 'Up' | 'Down' | 'Up / Down' | 'Random'
export type EngineHooks = {
  changed: () => void
  error: (text: string) => void
  capture: (events: Captured[]) => void
  released?: () => void
}
const lookAhead = 0.105
const defaultHooks: EngineHooks = { changed: () => {}, error: () => {}, capture: () => {} }

export class Engine {
  ctx?: AudioContext
  graph?: Graph
  project: Project
  hooks: EngineHooks = defaultHooks
  playing = false
  recording = false
  preview = false
  waiting = false
  loading = new Set<LayerId>()
  buffers = new Map<LayerId, AudioBuffer>()
  downloads = new Map<LayerId, Promise<AudioBuffer>>()
  held = new Map<string, Held>()
  hold = false
  private pedals = new Set<string>()
  private wheels = new Map<string, { bend: number; modulation: number }>()
  getWheel(track: string) {
    return this.wheels.get(track) ?? { bend: 0, modulation: 0 }
  }
  arp: Arp = 'Off'
  arpRate = 2
  private cursor = 0
  private anchorTime = 0
  private anchorStep = 0
  private nextStep = 0
  private nextArp = 0
  private arpIndex = 0
  private generation = 0
  private previewGeneration = 0
  private timer?: number
  private scheduled = new Map<string, number>()
  private activity = new Map<string, Voice[]>()
  constructor(project: Project) {
    this.project = project
  }

  unlock() {
    if (!this.ctx || this.ctx.state === 'closed') {
      try {
        this.ctx = new AudioContext({ latencyHint: 'interactive' })
        this.graph = new Graph(this.ctx, this.project, true)
        this.ctx.onstatechange = this.hooks.changed
        this.hooks.changed()
      } catch {
        this.hooks.error('Audio couldn’t start. Allow audio in this browser and try again.')
        return false
      }
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => this.hooks.error('Tap Play to enable audio.'))
    }
    return true
  }
  private ensureTimer() {
    if (this.timer === undefined) this.timer = window.setInterval(this.tick, 22)
  }
  private idle() {
    if (!this.playing && (!this.held.size || this.arp === 'Off')) {
      window.clearInterval(this.timer)
      this.timer = undefined
    }
  }
  private rawStep(at = this.ctx?.currentTime ?? 0) {
    if (!this.playing) return this.cursor
    return this.anchorStep + (at - this.anchorTime) / stepTime(this.project)
  }
  position() {
    const pos = Math.max(0, this.rawStep())
    const max = steps(this.project)
    return this.project.loop ? modulo(pos, max) : Math.min(pos, max)
  }
  setProject(p: Project) {
    const old = this.project
    if (this.playing && (p.bpm !== old.bpm || p.bars !== old.bars || p.loop !== old.loop)) {
      const now = this.ctx!.currentTime
      const pos = this.position()
      this.anchorTime = now
      this.anchorStep = pos % steps(p)
      this.nextStep = Math.ceil(this.anchorStep + 0.00001)
      this.scheduled.clear()
    } else if (!this.playing && this.cursor >= steps(p)) this.cursor = 0
    for (const [key, h] of this.held) {
      if (!p.tracks.some(t => t.id === h.track)) this.held.delete(key)
    }
    this.project = p
    for (const id of this.wheels.keys()) if (!p.tracks.some(t => t.id === id)) this.wheels.delete(id)
    let needsRefresh = false
    for (const layer of old.layers) {
      if (!layer.sample) continue
      const next = p.layers.find(l => l.id === layer.id)
      if (!next || next.sample !== layer.sample) {
        this.graph?.stopLayer(layer.id)
        this.buffers.delete(layer.id)
        this.downloads.delete(layer.id)
        if (next?.enabled) needsRefresh = true
      }
    }
    this.graph?.update(p)
    if (
      (this.playing || this.preview) &&
      (needsRefresh ||
        p.layers.some(l => l.enabled && !old.layers.some(v => v.id === l.id && v.enabled)))
    )
      this.refreshLayers()
    if (!p.layers.some(l => l.enabled)) this.preview = false
  }
  reset(p: Project) {
    this.stop()
    this.project = p
    for (const id of this.buffers.keys()) if (id.startsWith('file-')) this.buffers.delete(id)
    this.downloads.clear()
    this.hold = false
    this.pedals.clear()
    this.arp = 'Off'
    this.wheels.clear()
    if (this.ctx) {
      this.graph?.dispose()
      this.graph = new Graph(this.ctx, p, true)
    }
    this.hooks.changed()
  }
  private async buffer(id: LayerId): Promise<AudioBuffer> {
    if (this.buffers.has(id)) return this.buffers.get(id)!
    const active = this.downloads.get(id)
    if (active) return active
    const sample = this.project.layers.find(l => l.id === id)?.sample
    this.loading.add(id)
    this.hooks.changed()
    const job = (async () => {
      try {
        let buffer: AudioBuffer
        if (sample) {
          const file = await originalFile(id)
          const decoded = await decodeFile(this.ctx!, file)
          buffer = loopBuffer(this.ctx!, decoded, sample)
        } else {
          const response = await fetch(
            window.STRATA_SOUNDS?.[id] ?? new URL('sounds/' + id + '.mp3', document.baseURI)
          )
          if (!response.ok) throw new Error('Audio missing')
          buffer = await this.ctx!.decodeAudioData(await response.arrayBuffer())
        }
        if (!sample || this.project.layers.find(l => l.id === id)?.sample === sample)
          this.buffers.set(id, buffer)
        return buffer
      } finally {
        if (
          !sample ||
          this.project.layers.find(l => l.id === id)?.sample === sample ||
          !this.project.layers.some(l => l.id === id)
        ) {
          this.downloads.delete(id)
          this.loading.delete(id)
        }
        this.hooks.changed()
      }
    })()
    this.downloads.set(id, job)
    return job
  }
  private async loadLayers(p: Project) {
    await Promise.all(p.layers.filter(l => l.enabled).map(l => this.buffer(l.id)))
  }
  private beginLoaded(at: number, offset = 0) {
    for (const l of this.project.layers) {
      const buffer = this.buffers.get(l.id)
      if (l.enabled && buffer) this.graph?.startLayer(this.project, l.id, buffer, at, offset)
    }
  }
  refreshLayers() {
    if (!this.playing && !this.preview) return
    const generation = ++this.previewGeneration
    for (const l of this.project.layers.filter(l => l.enabled)) {
      if (this.graph?.ambience.has(l.id)) continue
      void this.buffer(l.id)
        .then(buffer => {
          if (generation !== this.previewGeneration || (!this.preview && !this.playing)) return
          this.graph?.startLayer(
            this.project,
            l.id,
            buffer,
            this.ctx!.currentTime,
            this.position() * stepTime(this.project)
          )
        })
        .catch(() => this.hooks.error('Couldn’t load this layer. Check your connection and try again.'))
    }
  }
  audition(enable: boolean) {
    if (this.playing) return
    if (enable && !this.unlock()) return
    this.preview = enable && this.project.layers.some(l => l.enabled)
    if (this.preview) this.refreshLayers()
    else {
      this.previewGeneration++
      this.graph?.layersOff()
    }
    this.hooks.changed()
  }
  async play(record = false) {
    if (this.playing) {
      this.setRecording(record)
      return
    }
    if (!this.unlock()) return
    const generation = ++this.generation
    this.waiting = true
    this.hooks.changed()
    try {
      await this.loadLayers(this.project)
    } catch {
      if (this.generation === generation)
        this.hooks.error('A layer couldn’t load. Playing available sounds.')
    }
    if (this.generation !== generation) return
    this.waiting = false
    this.preview = false
    this.previewGeneration++
    this.graph!.layersOff()
    this.anchorStep = this.cursor >= steps(this.project) ? 0 : this.cursor
    this.anchorTime = this.ctx!.currentTime + 0.034
    this.nextStep = Math.ceil(this.anchorStep)
    this.scheduled.clear()
    this.playing = true
    this.recording = record
    this.beginLoaded(this.anchorTime, this.anchorStep * stepTime(this.project))
    this.resumeNotes(this.anchorStep, this.anchorTime)
    this.tick()
    this.ensureTimer()
    this.hooks.changed()
  }
  toggle() {
    if (this.playing || this.waiting) this.pause()
    else void this.play()
  }
  setRecording(value: boolean) {
    if (value && !this.playing) {
      void this.play(true)
      return
    }
    if (!value && this.recording) this.finishRecordings()
    this.recording = value && this.playing
    this.hooks.changed()
  }
  pause(reset = false) {
    const wasPlaying = this.playing
    this.generation++
    this.previewGeneration++
    this.waiting = false
    this.cursor = reset ? 0 : this.position()
    if (this.recording) this.finishRecordings()
    this.playing = false
    this.recording = false
    this.preview = false
    this.releaseAll()
    this.graph?.stop()
    this.scheduled.clear()
    this.activity.clear()
    if (wasPlaying) this.idle()
    this.hooks.changed()
  }
  stop() {
    this.pause(true)
  }
  private resumeNotes(position: number, at: number) {
    if (!position) return
    for (const track of this.project.tracks) {
      if (track.kind !== 'synth') continue
      const channel = this.graph?.channels.get(track.id)
      if (!channel) continue
      for (const n of track.notes) {
        const start = swayed(n.start, this.project.swing)
        if (n.start >= position) continue
        const left =
          noteDuration(n, this.project) - Math.max(0, position - start) * stepTime(this.project)
        if (left > 0.03) this.mark(track.id, channel.trigger(n.pitch, n.velocity, at, left))
      }
    }
  }
  seek(position: number) {
    const pos = clamp(position, 0, steps(this.project) - 0.001)
    if (this.recording) this.finishRecordings()
    if (this.playing && this.ctx) {
      this.releaseAll()
      this.graph?.stop()
      this.scheduled.clear()
      this.activity.clear()
      this.anchorTime = this.ctx.currentTime + 0.02
      this.anchorStep = pos
      this.nextStep = Math.ceil(pos)
      this.beginLoaded(this.anchorTime, pos * stepTime(this.project))
      this.resumeNotes(pos, this.anchorTime)
      this.tick()
    }
    this.cursor = pos
    this.hooks.changed()
  }

  private mark(track: string, v: Voice) {
    const current = this.activity.get(track) ?? []
    current.push(v)
    this.activity.set(track, current)
  }
  sounding(track: string, now = this.ctx?.currentTime ?? 0) {
    const live = (this.activity.get(track) ?? []).filter(v => v.end > now)
    this.activity.set(track, live)
    return new Set(live.filter(v => v.start <= now).map(v => v.pitch))
  }
  private tick = () => {
    if (!this.ctx || !this.graph) return
    const now = this.ctx.currentTime
    const p = this.project
    const len = steps(p)
    const dt = stepTime(p)
    if (this.playing) {
      const pos = this.rawStep(now)
      if (!p.loop && pos >= len) {
        // Release played keys but let scheduled envelopes and echoes decay.
        if (this.recording) this.finishRecordings()
        this.recording = this.playing = false
        this.releaseAll()
        this.graph.layersOff(now, 0.6)
        this.scheduled.clear()
        this.cursor = 0
        this.idle()
        this.hooks.changed()
        return
      }
      // After a suspended background tab skip missed beats instead of piling them up.
      if (this.nextStep < pos - 1) this.nextStep = Math.ceil(pos)
      for (const [key, time] of this.scheduled) if (time < now - 0.2) this.scheduled.delete(key)
      while (this.nextStep < pos + lookAhead / dt && (p.loop || this.nextStep < len)) {
        const s = modulo(this.nextStep, len)
        const at = this.anchorTime + (swayed(this.nextStep, p.swing) - this.anchorStep) * dt
        if (at > now + lookAhead) break
        const when = Math.max(now, at)
        if (p.metronome && s % 4 === 0) this.graph.click(s % 16 === 0, when)
        for (const track of p.tracks) {
          const channel = this.graph.channels.get(track.id)
          if (!channel) continue
          for (const n of track.notes) {
            if (n.start !== s) continue
            const key = n.id + '-' + Math.round(at * 1000)
            if (this.scheduled.has(key)) continue
            this.scheduled.set(key, at)
            this.mark(track.id, channel.trigger(n.pitch, n.velocity, when, noteDuration(n, p)))
          }
        }
        this.nextStep++
      }
    }
    if (this.arp !== 'Off' && this.held.size) {
      const duration = this.arpRate * dt
      const items = [...this.held.values()].sort((a, b) => a.pitch - b.pitch)
      if (this.arp === 'Down') items.reverse()
      if (this.arp === 'Up / Down' && items.length > 2) items.push(...items.slice(1, -1).reverse())
      if (this.nextArp < now - 0.1) this.nextArp = now
      while (this.nextArp < now + lookAhead) {
        const h =
          items[
            this.arp === 'Random'
              ? Math.floor(Math.random() * items.length)
              : this.arpIndex++ % items.length
          ]
        const v = this.graph.channels
          .get(h.track)
          ?.trigger(h.pitch, h.velocity, Math.max(now, this.nextArp), duration * 0.78)
        if (v) this.mark(h.track, v)
        if (this.recording) this.capture(h, this.rawStep(this.nextArp), this.arpRate)
        this.nextArp += duration
      }
    }
    for (const [key, voices] of this.activity) {
      if (voices.length > 64)
        this.activity.set(
          key,
          voices.filter(v => v.end > now)
        )
    }
  }

  noteOn(key: string, track: string, pitch: number, velocity = 0.82, controller?: string) {
    if (pitch < MIN_PITCH || pitch > MAX_PITCH || !this.unlock()) return
    const ch = this.graph?.channels.get(track)
    if (!ch) return
    const now = this.ctx!.currentTime
    const old = [...this.held].find(
      ([, v]) => v.track === track && v.pitch === pitch && v.controller === controller && !v.down
    )
    if (old) {
      this.noteOff(old[0], true)
      if (this.hold) return
    }
    if (this.held.has(key)) this.noteOff(key, true)
    const h: Held = { controller, track, pitch, velocity: clamp(velocity, 0.01, 1), down: true }
    if (ch.kind === 'drums') {
      if (!DRUMS.some(d => d.pitch === pitch)) return
      const v = ch.trigger(pitch, velocity, now)
      this.mark(track, v)
      if (this.recording) this.capture(h, this.rawStep(), 1)
      return
    }
    const wheel = this.getWheel(track)
    ch.modulate(wheel.bend, wheel.modulation)
    if (this.arp === 'Off') {
      h.voice = ch.trigger(pitch, h.velocity, now)
      this.mark(track, h.voice)
      if (this.recording) h.begin = this.rawStep()
    } else if (this.held.size === 0) {
      this.nextArp = now
      this.arpIndex = 0
    }
    this.held.set(key, h)
    if (this.arp !== 'Off') {
      this.tick()
      this.ensureTimer()
    }
  }
  private event(h: Held, begin: number, duration: number): Captured {
    const total = steps(this.project)
    const pos = Math.max(0, Math.round(begin))
    const start = this.project.loop ? modulo(pos, total) : Math.min(total - 1, pos)
    return {
      track: h.track,
      pitch: h.pitch,
      velocity: h.velocity,
      start,
      length: clamp(Math.round(duration), 1, total - start),
    }
  }
  private capture(h: Held, begin: number, duration: number) {
    this.hooks.capture([this.event(h, begin, duration)])
  }
  private finishRecordings() {
    const at = this.rawStep()
    const events: Captured[] = []
    for (const h of this.held.values())
      if (h.begin !== undefined) {
        events.push(this.event(h, h.begin, at - h.begin))
        h.begin = undefined
      }
    if (events.length) this.hooks.capture(events)
  }
  noteOff(key: string, force = false) {
    const h = this.held.get(key)
    if (!h) return
    h.down = false
    if (!force && (this.hold || (h.controller !== undefined && this.pedals.has(h.controller)))) {
      // A mouse reuses one pointer ID across keys. Transfer latched notes to
      // pitch-specific entries before the next press can reuse that ID.
      const latch = 'held-' + (h.controller ?? '') + '-' + h.track + '-' + h.pitch
      this.held.delete(key)
      if (this.held.has(latch)) this.noteOff(latch, true)
      this.held.set(latch, h)
      return
    }
    h.voice?.release(this.ctx!.currentTime)
    if (h.begin !== undefined && this.recording) this.capture(h, h.begin, this.rawStep() - h.begin)
    this.held.delete(key)
    this.idle()
  }
  // Keep the device identity through sustain and latch so a cable disconnect
  // does not cut a chord played with a different device or the typing keyboard.
  releaseMidi(controller?: string) {
    for (const [key, h] of this.held) {
      if (h.controller !== undefined && (controller === undefined || controller === h.controller))
        this.noteOff(key, true)
    }
  }
  releaseLocal() {
    for (const [key, h] of this.held) if (h.controller === undefined) this.noteOff(key, true)
    this.idle()
  }
  releaseAll() {
    for (const key of [...this.held.keys()]) this.noteOff(key, true)
    this.hooks.released?.()
    this.idle()
  }
  setPedal(controller: string, down: boolean) {
    if (down) this.pedals.add(controller)
    else {
      this.pedals.delete(controller)
      if (!this.hold)
        for (const [key, h] of this.held)
          if (!h.down && h.controller === controller) this.noteOff(key, true)
    }
  }
  setHold(value: boolean) {
    this.hold = value
    if (!this.hold)
      for (const [key, h] of this.held) {
        if (!h.down && (h.controller === undefined || !this.pedals.has(h.controller)))
          this.noteOff(key, true)
      }
    this.hooks.changed()
  }
  setArp(pattern: Arp, rate = this.arpRate) {
    if ((pattern === 'Off') !== (this.arp === 'Off')) this.releaseAll()
    this.arp = pattern
    this.arpRate = rate
    this.hooks.changed()
  }
  wheel(track: string, bend: number, modulation: number, notify = true) {
    this.wheels.set(track, { bend, modulation })
    this.graph?.channels.get(track)?.modulate(bend, modulation)
    if (notify) this.hooks.changed()
  }
  testNote(track: string, pitch: number, vel = 0.7) {
    if (!this.unlock()) return
    const v = this.graph?.channels.get(track)?.trigger(pitch, vel, this.ctx!.currentTime, 0.27)
    if (v) this.mark(track, v)
  }

  async bounce(
    project: Project,
    rate: number,
    cycles: number,
    tail: boolean,
    progress: (n: number) => void
  ) {
    if (!this.unlock()) throw new Error('Audio is unavailable.')
    progress(0.02)
    await this.loadLayers(project)
    progress(0.09)
    const dt = stepTime(project)
    const length = steps(project) * dt
    const body = length * cycles
    const ending = tail
      ? Math.min(10, Math.max(2.8, ...project.tracks.map(t => t.patch.release + (t.patch.fx ? 2 : 0))))
      : 0
    const duration = body + ending
    if (duration > 390) throw new Error('Choose fewer repeats to keep this export under 6½ minutes.')
    const frames = Math.round(duration * rate)
    const offline = new OfflineAudioContext(2, frames, rate)
    const graph = new Graph(offline, project, false)
    for (const l of project.layers)
      if (l.enabled) {
        const sound = this.buffers.get(l.id)!
        graph.startLayer(project, l.id, sound, 0)
      }
    if (tail) graph.layersOff(body, Math.min(ending, 2.8))
    for (const t of project.tracks) {
      const ch = graph.channels.get(t.id)!
      const events = t.notes.slice().sort((a, b) => a.start - b.start)
      for (let cycle = 0; cycle < cycles; cycle++) {
        for (const n of events) {
          ch.trigger(
            n.pitch,
            n.velocity,
            cycle * length + swayed(n.start, project.swing) * dt,
            noteDuration(n, project)
          )
        }
      }
    }
    progress(0.18)
    const timer = window.setInterval(() => progress(0.18 + (0.78 * offline.currentTime) / duration), 100)
    try {
      const buffer = await offline.startRendering()
      progress(0.97)
      const data = writeWav(buffer, 0, buffer.length, Math.round(rate * (tail ? 0.19 : 0.008)))
      progress(1)
      return new Blob([data], { type: 'audio/wav' })
    } finally {
      window.clearInterval(timer)
    }
  }
}
