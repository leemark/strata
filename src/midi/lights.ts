import type { Studio } from '../studio.ts'
import type { GridProfile, Light } from './profiles.ts'
import { ledValue, padNumber, launchkeyNotes } from './profiles.ts'
import { padGrid } from '../play/layout.ts'
import type { Track } from '../model.ts'

type LightProfile = GridProfile | 'launchkey'
const drums = padGrid({ root: 0, scale: 'Major', octave: 3, snap: false }, 'Drums', true)
type Link = { output: MIDIOutput; profile: LightProfile; last: Map<number, number> }
// Output is opt-in for each physical grid, scoped to this open browser tab.
// Only standard note/CC LED messages are used. No SysEx or device settings.
export class PadLights {
  links = new Map<string, Link>()
  private timer?: number
  private s: Studio
  constructor(s: Studio) {
    this.s = s
  }
  get(input: string) {
    return this.links.get(input)?.output.id ?? ''
  }
  set(input: string, output: MIDIOutput | undefined, profile: LightProfile) {
    this.remove(input)
    if (!output) return
    for (const [id, link] of this.links) if (link.output.id === output.id) this.remove(id)
    this.links.set(input, { output, profile, last: new Map() })
    this.refresh()
    if (this.links.size && !this.timer) this.timer = window.setInterval(this.refresh, 42)
    this.s.emit()
  }
  remove(input: string) {
    const link = this.links.get(input)
    if (link) {
      this.links.delete(input)
      try {
        if (link.output.state !== 'disconnected')
          for (const code of link.last.keys())
            link.output.send([
              code >> 8,
              code & 127,
              code >> 8 === 144 && link.profile !== 'launchkey' ? ledValue(link.profile, 'off') : 0,
            ])
      } catch {
        /* Cable removed. */
      }
    }
    if (!this.links.size && this.timer) {
      clearInterval(this.timer)
      this.timer = undefined
    }
  }
  clear() {
    for (const id of [...this.links.keys()]) this.remove(id)
  }
  private send(link: Link, status: number, number: number, value: number) {
    const code = (status << 8) + number
    if (link.last.get(code) === value) return
    link.output.send([status, number, value])
    link.last.set(code, value)
  }
  private draw(input: string, link: Link, track: Track) {
    const { profile } = link
    const { play, engine, p } = this.s
    const prefs = this.s.midi.device(input)
    const keyboard = profile === 'launchkey'
    const drumBank = keyboard && prefs?.padAction === 'Drums'
    const cells = drumBank ? drums : play.cells(track)
    const pressed = new Set(
      [...play.active.values()].filter(a => a.track === track.id).map(a => a.index)
    )
    const mode = drumBank ? 'Drums' : play.modeFor(track)
    const cursor = engine.playing ? Math.floor(engine.position()) : -1
    const sounding = engine.sounding(track.id)
    const steps = mode === 'Steps' ? new Set(track.notes.map(n => n.start * 128 + n.pitch)) : undefined
    const masks = prefs?.assignments
    for (const cell of cells) {
      if (keyboard && cell.index >= 16) break
      const number = keyboard
        ? prefs?.straight
          ? 36 + cell.index
          : launchkeyNotes[cell.index]
        : padNumber(profile, cell.index)
      let state: Light = cell.root ? 'root' : 'note'
      if (cell.step !== undefined) {
        state = steps?.has(cell.step * 128 + cell.pitches[0]) ? 'step' : cell.root ? 'beat' : 'off'
        if (cell.step === cursor) state = state === 'step' ? 'playing' : 'cursor'
      } else if (mode === 'Drums') state = cell.row % 2 === 1 ? 'dim' : cell.root ? 'root' : 'note'
      else if (mode === 'Chords' && cell.row % 4 !== 0 && !cell.root) state = 'dim'
      if (masks?.some(m => m.kind === 'note' && m.number === number)) state = 'beat'
      if (
        pressed.has(cell.index) ||
        (mode === 'Notes' && sounding.has(cell.pitches[0])) ||
        (mode === 'Drums' && cell.row === 0 && sounding.has(cell.pitches[0]))
      )
        state = 'playing'
      this.send(link, keyboard ? 159 : 144, number, ledValue(keyboard ? 'launchpad' : profile, state))
    }
    if (profile === 'push2') {
      for (const [cc, lit] of [
        [85, engine.playing],
        [86, engine.recording],
        [9, p.metronome],
        [60, track.muted],
        [61, track.solo],
        [50, mode !== 'Steps'],
        [51, mode === 'Steps'],
      ] as const) {
        this.send(link, 176, cc, lit ? (cc === 85 ? 126 : 127) : 0)
      }
      for (let i = 0; i < 8; i++)
        this.send(link, 176, 20 + i, p.tracks[i]?.id === track.id ? 122 : p.tracks[i] ? 124 : 0)
    }
  }
  private refresh = () => {
    for (const [id, link] of this.links) {
      const prefs = this.s.midi.device(id)
      const keys = link.profile === 'launchkey'
      const track =
        keys && prefs?.padAction === 'Drums'
          ? this.s.p.tracks.find(t => t.kind === 'drums')
          : this.s.midi.assignedTrack(id, (keys ? prefs?.padChannel : prefs?.channel) || 1)
      if (!track || link.output.state === 'disconnected') {
        this.remove(id)
        continue
      }
      try {
        this.draw(id, link, track)
      } catch {
        this.remove(id)
        this.s.notify('Could not send pad lights. Check the output port.')
      }
    }
  }
}
