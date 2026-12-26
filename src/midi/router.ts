import { DRUMS, MAX_PITCH, MAX_TRACKS, MIN_PITCH, noteName } from '../model.ts'
import type { Track } from '../model.ts'
import type { Studio } from '../studio.ts'
import { toUnit } from '../values.ts'
import { initialDevice, savedDevices, storageKey } from './config.ts'
import type { DevicePrefs, Assignment } from './config.ts'
import type { Profile } from './profiles.ts'
import {
  detectProfile,
  gridProfile,
  identifyPads,
  isEncoder,
  isSecondaryPort,
  launchkeyCell,
  launchkeyLights,
  padCell,
  sessionCell,
  sceneButton,
  profiles,
  velocity,
  portRole,
} from './profiles.ts'
import type { Target } from './targets.ts'
import {
  isAction,
  isTarget,
  moveControl,
  standard,
  rackEncoder,
  switchControl,
  targetValue,
  titleFor,
} from './targets.ts'
import { PadLights } from './lights.ts'

export type Signal = {
  raw: string
  input: string
  channel: number
  description: string
  amount: number
  at: number
  ignored: boolean
}
type SourceState = { id: string; channel: number; pressed: Set<string>; pressure: Map<number, number> }
const sourceId = (id: string, ch: number) => JSON.stringify([id, ch])
const nameOf = (port: MIDIPort) => port.name?.trim() || 'MIDI device'
const numberedDrums: Record<number, number> = {
  35: 36,
  40: 38,
  41: 45,
  43: 45,
  44: 42,
  47: 45,
  48: 45,
  50: 45,
  51: 49,
  52: 49,
  55: 49,
  57: 49,
}
const remembered = 'strata:reconnect:v1'
export class MidiHub {
  access?: MIDIAccess
  enabled = false
  busy = false
  status = ''
  remember = false
  lights: PadLights
  page: 'devices' | 'controls' | 'guide' = 'devices'
  signal?: Signal
  checking?: { id: string; first?: number; channel?: number }
  checked = ''
  selected = ''
  learning: false | 'pick' | Target = false
  learned = ''
  private s: Studio
  private ports = new Map<string, MIDIInput>()
  private preferences = savedDevices()
  private sources = new Map<string, SourceState>()
  private bends = new Map<string, string>()
  private mods = new Map<string, string>()
  private pickup = new Map<string, number>()
  private opened = new Set<string>()
  errors = new Map<string, string>()
  private autoAttached = false
  private queued = false
  constructor(studio: Studio) {
    this.s = studio
    this.lights = new PadLights(studio)
    try {
      this.remember = localStorage.getItem(remembered) === 'yes'
    } catch {
      /* Optional */
    }
  }
  get available() {
    return !!navigator.requestMIDIAccess && window.isSecureContext !== false
  }
  get inputs() {
    return this.access && this.enabled
      ? [...this.access.inputs.values()].filter(input => input.state !== 'disconnected')
      : []
  }
  get outputs() {
    return this.access?.outputs
      ? [...this.access.outputs.values()].filter(output => output.state !== 'disconnected')
      : []
  }
  get active() {
    return this.inputs.filter(input => this.device(input.id)?.enabled && !this.errors.has(input.id))
  }
  get selectedInput() {
    return this.inputs.find(input => input.id === this.selected) ?? this.active[0] ?? this.inputs[0]
  }
  get ready() {
    return this.enabled && this.active.length > 0
  }
  get label() {
    return this.enabled ? (this.ready ? 'MIDI connected' : 'MIDI waiting') : 'MIDI'
  }
  get suspended() {
    return this.autoAttached && this.s.engine.ctx?.state !== 'running'
  }
  device(id: string) {
    return this.preferences.get(id)
  }
  profile(input: MIDIInput): Profile {
    const explicit = this.device(input.id)?.profile
    return explicit && explicit !== 'auto' ? explicit : detectProfile(nameOf(input))
  }
  resetCheck() {
    this.checking = undefined
    this.checked = ''
  }
  checkPads(id: string) {
    this.resetCheck()
    this.releaseDevice(id)
    this.checking = { id }
    this.s.emit()
  }
  private checkHit(input: MIDIInput, n: number, channel: number) {
    const check = this.checking
    if (!check || check.id !== input.id) return
    if (check.first === undefined) {
      check.first = n
      check.channel = channel
    } else {
      this.checking = undefined
      const match =
        check.channel === channel
          ? identifyPads(check.first, n, detectProfile(nameOf(input)))
          : undefined
      if (!match) {
        this.checked =
          'Notes ' +
          check.first +
          ' and ' +
          n +
          ' don’t match a known layout. Check the controller mode and try again.'
      } else {
        const patch: Partial<DevicePrefs> = { ...match }
        const p = this.device(input.id)!
        if (match.profile === 'launchkey') patch.padChannel = channel
        else if (p.channel && p.channel !== channel) patch.channel = channel
        if (p.profile === 'auto' && this.profile(input) === match.profile) delete patch.profile
        this.checked = profiles[match.profile] + ' · channel ' + channel + ' · ready'
        this.setDevice(input.id, patch)
      }
    }
    this.s.emit()
  }
  choose(id: string) {
    this.resetCheck()
    this.selected = id
    this.s.emit()
  }
  // Browsers may expose two USB interfaces for a single Push. Prefer an
  // explicitly matching port and never send a light message on connection.
  outputCandidates(input: MIDIInput) {
    const p = this.profile(input)
    if (p === 'launchkey' && launchkeyLights(nameOf(input))) {
      return this.outputs.filter(
        o => launchkeyLights(nameOf(o)) && isSecondaryPort(nameOf(o), 'launchkey')
      )
    }
    if (!gridProfile(p)) return []
    return this.outputs
      .filter(o => {
        const type = detectProfile(nameOf(o))
        if (type === 'keyboard') return o.name === input.name
        if (p === 'push2') return type === 'push2'
        if (p === 'linear') return o.name === input.name
        return type === 'classic' || type === 'launchpad'
      })
      .sort(
        (a, b) =>
          Number(portRole(nameOf(b)) === portRole(nameOf(input))) -
          Number(portRole(nameOf(a)) === portRole(nameOf(input)))
      )
  }
  setOutput(input: MIDIInput, id: string) {
    const p = this.profile(input)
    if (!gridProfile(p) && p !== 'launchkey') return
    const output = this.outputCandidates(input).find(o => o.id === id)
    this.lights.set(input.id, output, p)
    this.s.emit()
  }
  private persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...this.preferences].slice(-64)))
    } catch {
      this.s.notify('MIDI preferences are available for this session only.')
    }
    this.s.emit()
  }
  setRemember(on: boolean) {
    this.remember = on
    try {
      localStorage.setItem(remembered, on ? 'yes' : 'no')
    } catch {
      this.remember = false
    }
    this.s.emit()
  }
  async reconnect() {
    if (!this.remember || !this.available || !navigator.permissions?.query) return
    try {
      const perm = await navigator.permissions.query({
        name: 'midi' as PermissionName,
        sysex: false,
      } as PermissionDescriptor)
      // No permission prompt at startup. A user gesture must still unlock audio.
      if (this.remember && perm.state === 'granted' && !this.enabled && !this.busy)
        await this.connect(true)
    } catch {
      /* No silent permission check in this browser. */
    }
  }
  wake = () => {
    if (this.suspended && this.s.engine.unlock()) {
      this.autoAttached = false
      this.s.emit()
    }
  }
  mount() {
    void this.reconnect()
    const cleanup = () => {
      this.lights.clear()
      this.silence()
      this.s.emit()
    }
    window.addEventListener('pagehide', cleanup)
    window.addEventListener('pointerdown', this.wake, true)
    window.addEventListener('keydown', this.wake, true)
    return () => {
      window.removeEventListener('pagehide', cleanup)
      window.removeEventListener('pointerdown', this.wake, true)
      window.removeEventListener('keydown', this.wake, true)
      this.lights.clear()
    }
  }
  async connect(auto = false) {
    if (this.busy || this.enabled) return
    this.status = ''
    if (!this.available) {
      this.status =
        'Web MIDI needs a compatible browser on HTTPS or localhost. Try Chrome or Edge on a computer.'
      this.s.emit()
      return
    }
    this.busy = true
    this.s.emit()
    try {
      if (!auto) this.s.engine.unlock()
      const access = await navigator.requestMIDIAccess({ sysex: false })
      this.access = access
      this.enabled = true
      this.autoAttached = auto
      access.onstatechange = this.sync
      this.sync()
    } catch {
      this.enabled = false
      this.status =
        'MIDI access was denied or unavailable. Allow MIDI in site permissions, then try again.'
    } finally {
      this.busy = false
      this.s.emit()
    }
  }
  disconnect() {
    this.resetCheck()
    this.endLearn()
    this.enabled = false
    this.autoAttached = false
    if (this.access) this.access.onstatechange = null
    for (const input of this.ports.values()) this.detach(input)
    this.silence()
    this.lights.clear()
    this.access = undefined
    this.status = ''
    this.signal = undefined
    this.page = 'devices'
    this.setRemember(false)
  }
  private detach(port: MIDIInput) {
    if (this.checking?.id === port.id) this.resetCheck()
    this.releaseDevice(port.id)
    this.lights.remove(port.id)
    this.opened.delete(port.id)
    this.ports.delete(port.id)
    this.errors.delete(port.id)
    port.onmidimessage = null
    if (port.state !== 'disconnected' && port.close) void port.close().catch(() => {})
  }
  private sync = (ev?: MIDIConnectionEvent) => {
    if (!this.enabled) return
    if (ev?.port?.state === 'disconnected' && ev.port.type === 'output') {
      for (const [id, link] of this.lights.links)
        if (link.output.id === ev.port.id) this.lights.remove(id)
    }
    const current = this.inputs
    for (const [id, port] of this.ports) {
      if (!current.includes(port) || !this.device(id)?.enabled) this.detach(port)
    }
    for (const input of current) {
      if (!this.preferences.has(input.id)) this.preferences.set(input.id, initialDevice(nameOf(input)))
      if (!this.device(input.id)?.enabled || this.ports.get(input.id) === input) continue
      this.ports.set(input.id, input)
      input.onmidimessage = this.receive
      if (input.open && !this.opened.has(input.id)) {
        this.opened.add(input.id)
        void input.open().catch(() => {
          if (this.ports.get(input.id) === input) {
            this.errors.set(
              input.id,
              'Cannot open this port. Close other music apps or select a different port, then re-enable this input.'
            )
            this.s.emit()
          }
        })
      }
    }
    if (!this.selectedInput || this.selectedInput.id !== this.selected)
      this.selected = this.selectedInput?.id ?? ''
    if (!this.ready) this.learning = false
    this.s.emit()
  }
  setDevice(id: string, patch: Partial<DevicePrefs>) {
    const p = this.device(id)
    if (!p) return
    if (
      patch.enabled !== undefined ||
      patch.profile !== undefined ||
      patch.channel !== undefined ||
      patch.target !== undefined ||
      patch.padChannel !== undefined ||
      patch.padAction !== undefined
    ) {
      this.releaseDevice(id)
      if (patch.enabled === false || patch.profile !== undefined) this.lights.remove(id)
    }
    if (patch.padAction === 'Notes') this.lights.remove(id)
    if (patch.aftertouch === false || patch.straight !== undefined || patch.transpose !== undefined)
      this.releaseDevice(id)
    Object.assign(p, patch)
    this.pickup.clear()
    this.sync()
    this.persist()
  }
  updateBinding(id: string, item: Assignment, relative?: boolean) {
    const p = this.device(id)
    if (!p) return
    this.setDevice(id, {
      assignments:
        relative === undefined
          ? p.assignments.filter(m => m !== item)
          : p.assignments.map(m => (m === item ? { ...m, relative } : m)),
    })
  }
  assignedTrack(id: string, ch = 1): Track | undefined {
    const p = this.device(id)
    if (!p?.enabled) return
    const s = this.s
    if (p.target === -1) {
      if (ch === 10) return s.p.tracks.find(t => t.kind === 'drums')
      return s.p.tracks[ch - 1]
    }
    if (p.target > 0) return s.p.tracks[p.target - 1]
    return s.track
  }
  private release(id: string) {
    const e = this.s.engine
    this.s.play.clearSource(id)
    e.releaseMidi(id)
    e.setPedal(id, false)
    this.sources.delete(id)
    for (const track of new Set([...this.bends.keys(), ...this.mods.keys()])) {
      const bend = this.bends.get(track) === id
      const mod = this.mods.get(track) === id
      if (!bend && !mod) continue
      if (bend) this.bends.delete(track)
      if (mod) this.mods.delete(track)
      const w = e.getWheel(track)
      e.wheel(track, bend ? 0 : w.bend, mod ? 0 : w.modulation)
    }
  }
  private releaseDevice(dev: string) {
    for (const [id, state] of this.sources) if (state.id === dev) this.release(id)
    this.pickup.clear()
  }
  // Fixed routes keep ringing when a performer switches the selected strip.
  changeTrack(previous: string) {
    this.s.play.clearSource()
    this.s.engine.releaseLocal()
    for (const [key, state] of this.sources) if (this.device(state.id)?.target === 0) this.release(key)
    const e = this.s.engine
    const wheel = e.getWheel(previous)
    e.wheel(
      previous,
      this.bends.has(previous) ? wheel.bend : 0,
      this.mods.has(previous) ? wheel.modulation : 0,
      false
    )
  }
  silence() {
    for (const id of [...this.sources.keys()]) this.release(id)
    this.pickup.clear()
  }
  panic() {
    this.silence()
    this.s.engine.stop()
    this.s.engine.reset(this.s.p)
    this.s.notify('All sounds stopped')
  }
  beginLearn(target: Target | 'pick' = 'pick') {
    if (!this.ready) {
      this.page = 'devices'
      this.s.show('midi')
      return
    }
    this.s.show(null)
    this.learnt(target)
  }
  private learnt(target: Target | 'pick') {
    this.learned = ''
    this.learning = target
    this.s.emit()
  }
  endLearn() {
    this.learned = ''
    this.learning = false
    this.s.emit()
  }
  selectTarget(target: string) {
    if (isTarget(target)) this.learnt(target)
  }
  private learn(
    p: DevicePrefs,
    input: MIDIInput,
    channel: number,
    kind: 'note' | 'cc',
    number: number,
    profile: Profile
  ) {
    const target = this.learning
    if (!target || target === 'pick') return false
    if (kind === 'note' && !isAction(target)) return false
    const relative = kind === 'cc' && isEncoder(profile, number) && !isAction(target)
    const existing = p.assignments.find(
      m => m.channel === channel && m.kind === kind && m.number === number
    )
    p.assignments = p.assignments.filter(m => m !== existing && m.target !== target)
    p.assignments.push({ kind, channel, number, target, relative })
    if (p.assignments.length > 128) p.assignments.shift()
    this.learning = 'pick'
    this.selected = input.id
    this.learned = (kind === 'cc' ? 'CC ' + number : noteName(number)) + ' → ' + titleFor(target, this.s)
    this.pickup.clear()
    this.persist()
    return true
  }

  // Keep note events immediate. Collapse dense control and pressure streams
  // into one UI refresh per frame while AudioParams continue to update.
  private refresh() {
    if (this.queued) return
    this.queued = true
    requestAnimationFrame(() => {
      this.queued = false
      this.s.emit()
    })
  }
  private rotate(id: string, track: Track, bend?: number, modulation?: number) {
    const e = this.s.engine
    const w = e.getWheel(track.id)
    if (bend !== undefined) this.bends.set(track.id, id)
    if (modulation !== undefined) this.mods.set(track.id, id)
    e.wheel(track.id, bend ?? w.bend, modulation ?? w.modulation, false)
    this.refresh()
  }
  private control(
    target: Target,
    track: Track,
    v: number,
    relative: boolean,
    p: DevicePrefs,
    key: string,
    input: string
  ) {
    const s = this.s
    const label = titleFor(target, s)
    if (isAction(target)) {
      if (v > 0) switchControl(s, target, track, input)
      return label
    }
    const value = targetValue(s, target, track)
    if (!value) return label + ' unavailable'
    if (!relative && p.pickup) {
      const unit = toUnit(value.value, value.info) * 127
      const last = this.pickup.get(key)
      this.pickup.set(key, v)
      if (
        Math.abs(v - unit) > 2 &&
        (last === undefined || (Math.abs(last - unit) > 2 && (last - unit) * (v - unit) > 0))
      )
        return 'Pick up ' + label + ' at ' + Math.round(unit)
    }
    const next = moveControl(value, v, relative, target)
    return label + ' · ' + value.format(next)
  }
  private receive = (ev: MIDIMessageEvent) => {
    if (!ev.data || !this.enabled) return
    const input = ev.target as MIDIInput
    const p = this.device(input.id)
    if (!p?.enabled || this.ports.get(input.id) !== input) return
    const [status, n, v = 0] = ev.data
    const cmd = status & 240
    if (![128, 144, 160, 176, 208, 224].includes(cmd) || ev.data.length < (cmd === 208 ? 2 : 3)) return
    const channel = 1 + (status & 15)
    const profile = this.profile(input)
    const pad =
      profile === 'launchkey' && channel === p.padChannel && p.padAction !== 'Notes'
        ? launchkeyCell(n, p.straight)
        : -1
    const keyboardPad = pad >= 0 && (cmd === 144 || cmd === 128 || cmd === 160)
    const info = (description: string, amount = v, ignored = false) => {
      const raw =
        cmd === 176
          ? 'CC ' + n
          : cmd === 224
            ? 'Bend'
            : cmd === 208 || cmd === 160
              ? 'Pressure'
              : 'Note ' + n
      this.signal = {
        input: input.id,
        channel,
        description,
        amount,
        ignored,
        raw,
        at: performance.now(),
      }
    }
    if (this.checking?.id === input.id && this.s.dialog === 'midi') {
      if (cmd === 144 && v) {
        info('Pad check · note ' + n)
        this.checkHit(input, n, channel)
      }
      return
    }
    if (p.channel !== 0 && p.channel !== channel && !keyboardPad) {
      if (cmd === 144 && v) info('Filtered · channel ' + channel, v, true)
      return
    }
    const s = this.s,
      e = s.engine
    const id = sourceId(input.id, channel)
    let state = this.sources.get(id)
    if (!state) {
      state = { id: input.id, channel, pressed: new Set(), pressure: new Map() }
      this.sources.set(id, state)
    }
    const key = 'midi-' + id + '-' + n
    const assigned = this.assignedTrack(input.id, channel)
    const grid = gridProfile(profile)
    const matrix = grid && s.launcher.grid(input.id)
    const drumPad = keyboardPad && p.padAction === 'Drums'
    const taking = grid && !matrix && s.launcher.take?.input === input.id
    let track = taking
      ? s.p.tracks.find(t => t.id === s.launcher.take?.track)
      : drumPad
        ? s.p.tracks.find(t => t.kind === 'drums')
        : assigned
    // If the player deliberately hits a drum pad in a blank session, create
    // the kit without moving the Launchkey's keys off the current synth.
    if (
      !track &&
      drumPad &&
      cmd === 144 &&
      v &&
      !this.suspended &&
      !this.learning &&
      !s.dialog &&
      s.p.tracks.length < MAX_TRACKS &&
      !p.assignments.some(m => m.channel === channel && m.kind === 'note' && m.number === n)
    ) {
      s.addTrack('drums', undefined, false)
      track = s.p.tracks.find(t => t.kind === 'drums')
    }
    const release = cmd === 128 || (cmd === 144 && v === 0)
    if (release) {
      s.play.up(key)
      e.noteOff(key)
      state.pressed.delete('note' + n)
      if (state.pressure.delete(n) && track && p.aftertouch)
        this.rotate(id, track, undefined, Math.max(0, ...state.pressure.values()))
      return
    }
    if (cmd === 176 && n >= 120) {
      if (n === 120 || n === 121 || n === 123) this.release(id)
      return
    }
    if (matrix && (cmd === 160 || cmd === 208)) return
    const kind = cmd === 176 ? 'cc' : 'note'
    const mapping = p.assignments.find(m => m.channel === channel && m.kind === kind && m.number === n)
    if (
      grid &&
      s.launcher.clipSurface &&
      !this.learning &&
      !mapping &&
      !this.suspended &&
      (cmd === 144 || cmd === 176)
    ) {
      const side = p.defaults ? sceneButton(profile, cmd, n) : undefined
      const cell = matrix && cmd === 144 ? sessionCell(profile, n) : undefined
      if (side !== undefined || cell) {
        const action = kind + n
        if (!v) {
          state.pressed.delete(action)
          return
        }
        if (state.pressed.has(action) || s.dialog) return
        state.pressed.add(action)
        const modified =
          profile === 'push2'
            ? state.pressed.has('cc49')
            : state.pressed.has('cc108') || state.pressed.has('cc95')
        if (side !== undefined) {
          if (modified) {
            s.launcher.stopAll()
            info('Stop all clips')
          } else if (
            s.launcher.take?.scene === side &&
            (!s.launcher.take.input || s.launcher.take.input === input.id)
          ) {
            s.launcher.finish()
            info('Finish loop')
          } else {
            s.launcher.launchScene(side)
            info('Launch scene ' + (side + 1))
          }
        } else if (cell) {
          const column = s.p.tracks[cell.column]
          if (!column) {
            info('No track in column ' + (cell.column + 1), v, true)
            return
          }
          if (profile === 'push2' && state.pressed.has('cc48')) {
            s.launcher.select(column, cell.row)
            info('Selected ' + column.name + ' · Scene ' + (cell.row + 1))
          } else if (modified) {
            s.launcher.stopTrack(column)
            info('Stop · ' + column.name)
          } else {
            s.launcher.trigger(column, cell.row, input.id)
            info(column.name + ' · Scene ' + (cell.row + 1))
          }
        }
        return
      }
    }
    if (
      grid &&
      s.launcher.clipSurface &&
      cmd === 176 &&
      p.defaults &&
      !mapping &&
      v &&
      !s.dialog &&
      !this.learning &&
      !this.suspended
    ) {
      const push = profile === 'push2'
      const shifted = state.pressed.has(push ? 'cc49' : 'cc108') || (!push && state.pressed.has('cc95'))
      if ((push && n === 90) || (!push && shifted && [106, 107, 93, 94].includes(n))) {
        s.launcher.changeLength((push ? shifted : n === 106 || n === 93) ? -1 : 1)
        info('Loop length · ' + s.launcher.settings.bars)
        return
      }
      if (push && n === 87) {
        s.launcher.newRecording(input.id)
        info('New clip')
        return
      }
      if (push && n === 88 && !s.launcher.busy) {
        s.launcher.copy(s.track, s.launcher.row)
        info('Duplicate clip')
        return
      }
      if (push && n === 86 && shifted) {
        s.launcher.toggleCountIn()
        info('Count-in')
        return
      }
    }
    if (!track) {
      info(drumPad ? 'Add a drum track for the pads' : 'No track on channel ' + channel, v, true)
      return
    }
    if (this.suspended) {
      info('Click Enable audio to play', v, true)
      return
    }
    if (cmd === 224) {
      const bend = ((v << 7) + n - 8192) / 8192
      this.rotate(id, track, bend)
      info('Bend ' + Math.round(100 * bend) + '%')
      return
    }
    if (cmd === 208 || cmd === 160) {
      const pressure = cmd === 208 ? n : v
      if (p.aftertouch && track.kind === 'synth') {
        if (cmd === 160) {
          if (pressure) state.pressure.set(n, pressure / 127)
          else state.pressure.delete(n)
        }
        this.rotate(
          id,
          track,
          undefined,
          cmd === 208 ? pressure / 127 : Math.max(0, ...state.pressure.values())
        )
      }
      // Leave the last strike visible when a pad sends continuous pressure.
      if (p.aftertouch && pressure && performance.now() - (this.signal?.at || 0) > 220)
        info('Pressure ' + pressure, pressure)
      return
    }
    if (cmd === 176 && n === 64) {
      e.setPedal(id, v >= 64)
      info(v >= 64 ? 'Sustain on' : 'Sustain off')
      return
    }
    if (kind === 'note' && gridProfile(profile) && padCell(profile, n) === undefined) {
      if (profile === 'push2' && n <= 10) return
      // Allow explicit button learning on side keys without playing them as notes.
      if (
        !(this.learning && this.learning !== 'pick' && isAction(this.learning)) &&
        !p.assignments.some(
          m => m.kind === 'note' && m.channel === channel && m.number === n && isAction(m.target)
        )
      ) {
        info('Outside grid · check layout', v, true)
        return
      }
    }
    const actionKey = kind + n
    const already = state.pressed.has(actionKey)
    if (v) state.pressed.add(actionKey)
    else state.pressed.delete(actionKey)
    if (v && this.learn(p, input, channel, kind, n, profile)) {
      info(this.learned)
      return
    }
    if (matrix && this.learning && kind === 'note') return
    if (cmd === 176 && n === 1 && !mapping) {
      this.rotate(id, track, undefined, v / 127)
      info('Modulation ' + Math.round((v / 127) * 100) + '%')
      return
    }
    let target =
      mapping?.target ??
      (p.defaults && cmd === 176
        ? standard(profile, track.kind, n, channel, track, state.pressed.has('cc49'))
        : undefined)
    if (!mapping && profile === 'push2' && target === 'undo' && state.pressed.has('cc49'))
      target = 'redo'
    if (!mapping && p.defaults && cmd === 176 && s.fxChannel) {
      if (profile === 'push2' && n >= 71 && n <= 78) target = rackEncoder(s, n - 71)
      if (profile === 'launchkey' && n >= 21 && n <= 28) target = rackEncoder(s, n - 21)
    }
    if (!mapping && profile === 'push2' && state.pressed.has('cc49')) {
      if (target === 'showSynth') target = 'showEffects'
      if (target === 'showSession') target = 'steps'
      if (target === 'stop') target = 'stopClips'
    }
    if (
      !mapping &&
      grid &&
      profile !== 'push2' &&
      target === 'notes' &&
      (state.pressed.has('cc108') || state.pressed.has('cc95'))
    )
      target = 'steps'
    if (target) {
      if (isAction(target) && (v === 0 || already || (s.dialog !== null && s.dialog !== 'visual')))
        return
      if (this.learning) return
      if (target === 'showSession' && grid) {
        s.switchTo('Session')
        s.launcher.gridMode(input.id, true)
        info('Session · launch clips')
        return
      }
      if (target === 'notes' && grid && s.launcher.clipSurface) {
        s.launcher.gridMode(input.id, false)
        info('Session · play notes')
        return
      }
      if (target === 'record' && grid && s.launcher.inSession) {
        s.launcher.toggleRecord(input.id)
        info('Session · record')
        return
      }
      const description = this.control(
        target,
        track,
        v,
        mapping?.relative ?? isEncoder(profile, n),
        p,
        id + actionKey + '-' + track.id,
        input.id
      )
      info(description)
      return
    }
    if (cmd === 176) {
      if (profile === 'push2' && s.launcher.clipSurface && n >= 102 && n <= 109 && p.defaults) {
        const t = s.p.tracks[n - 102]
        if (t && v && !already && !s.dialog && !this.learning) s.launcher.stopTrack(t)
        return
      }
      if (
        profile === 'push2' &&
        p.defaults &&
        n >= 20 &&
        n <= 27 &&
        v > 0 &&
        s.p.tracks[n - 20] &&
        !s.dialog &&
        !this.learning
      ) {
        s.select(s.p.tracks[n - 20].id)
        info('Track · ' + s.track.name)
      } else info('CC ' + n + ' · ' + v)
      return
    }
    const amount = velocity(v, p.curve)
    const index = keyboardPad ? pad : gridProfile(profile) ? padCell(profile, n) : undefined
    if (index !== undefined) {
      if (s.play.modeFor(track) === 'Steps' && (s.dialog || this.learning) && !drumPad) {
        info('Step editing paused', v, true)
        return
      }
      const drumRow = keyboardPad && p.padAction === 'Drums' && track.kind === 'drums'
      const label = s.play.down(key, track, index, amount, id, drumRow)
      info((label ?? 'Pad') + ' · ' + track.name)
      return
    }
    const pitch =
      track.kind === 'drums' ? (numberedDrums[n] ?? n) : s.play.inputPitch(track, n + p.transpose)
    if (
      pitch < MIN_PITCH ||
      pitch > MAX_PITCH ||
      (track.kind === 'drums' && !DRUMS.some(d => d.pitch === pitch))
    ) {
      info('Unmapped ' + noteName(n), v, true)
      return
    }
    e.noteOn(key, track.id, pitch, amount, id)
    info(
      (track.kind === 'drums' ? DRUMS.find(d => d.pitch === pitch)!.name : noteName(pitch)) +
        ' · ' +
        track.name
    )
  }
}
