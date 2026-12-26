import { useEffect, useRef } from 'react'
import type { CSSProperties, PointerEvent, KeyboardEvent } from 'react'
import { AudioLines, ChevronLeft, ChevronRight, Minus, Plus, Power } from 'lucide-react'
import { studio as s } from '../studio.ts'
import { DRUMS, noteName, PARAMS, pitchNames } from '../model.ts'
import type { PatchKey } from '../model.ts'
import { chordLabel, chordScales, scaleNames } from '../play/layout.ts'
import type { Cell, GridMode, Scale } from '../play/layout.ts'
import { performanceControls, targetValue } from '../midi/targets.ts'
import { cx, IconButton, Knob, Switch, useAnimation } from '../ui/controls.tsx'
import { Display } from './Display.tsx'
import { Control } from './Synth.tsx'

const modes: GridMode[] = ['Notes', 'Chords', 'Drums', 'Steps']
const rows = Array.from({ length: 8 }, (_, i) => i)
const shortDrum = ['Kick', 'Snare', 'CH', 'OH', 'Clap', 'Rim', 'Tom', 'Crash']
function PadModes() {
  const ref = useRef<HTMLSpanElement>(null)
  const play = s.play
  const mode = play.mode
  useAnimation(() => {
    if (!ref.current) return
    const sounding = [...s.engine.sounding(s.selected)].sort((a, b) => a - b)
    const note = sounding.length
      ? s.track.kind === 'drums'
        ? DRUMS.find(d => d.pitch === sounding[0])?.name
        : chordLabel(sounding) || sounding.slice(0, 3).map(noteName).join(' ')
      : null
    const label =
      note ?? (s.track.kind === 'drums' ? '8 sounds' : pitchNames[play.settings.root] + ' ' + play.scale)
    if (ref.current.textContent !== label) ref.current.textContent = label
    ref.current.classList.toggle('signal', !!note)
  }, 24)
  return (
    <div className="pad-top">
      <div className="pad-modes" role="group" aria-label="Pad mode">
        {modes.map(m => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => play.setMode(m)}
            data-midi-learn={m.toLowerCase()}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="pad-live">
        <AudioLines size={16} />
        <span className="mono truncate" ref={ref} />
      </div>
    </div>
  )
}
function ChordName({ name }: { name: string }) {
  const [chord, bass] = name.split('/')
  const short = chord.replace('dim', '°').replace(/maj7/i, 'M7')
  const note = chord.slice(0, chord[1] === '♯' ? 2 : 1)
  return (
    <span className="pad-chord">
      <span
        className={cx('chord-name', !bass && short.length > 3 && 'long-chord')}
        data-short={short}
        data-root={note}
        data-quality={short.slice(note.length)}
      >
        {chord}
      </span>
      {bass && <span className="chord-bass">/{bass}</span>}
    </span>
  )
}
function stepKey(cell: Cell) {
  return cell.step! * 128 + cell.pitches[0]
}
function PadGrid() {
  const play = s.play
  const mode = play.mode
  const cells = play.cells()
  const page = play.page
  const drumTrack = s.track.kind === 'drums'
  const steps = mode === 'Steps'
  const notes = steps ? new Set(s.track.notes.map(n => n.start * 128 + n.pitch)) : undefined
  const keys = useRef<(HTMLButtonElement | null)[]>([])
  const pointers = useRef(new Map<number, number>())
  const taps = useRef(new Map<string, number>())
  const board = useRef<HTMLDivElement>(null)
  useAnimation(() => {
    if (steps && page !== play.page) {
      s.emit()
      return
    }
    const pressed = new Set(
      [...play.active.values()].filter(a => a.track === s.selected).map(a => a.index)
    )
    const voices = s.engine.sounding(s.selected)
    const cursor = steps && s.engine.playing ? Math.floor(s.engine.position()) : -1
    for (const c of cells) {
      const btn = keys.current[c.index]
      if (!btn) continue
      const playing =
        pressed.has(c.index) ||
        (!steps &&
          (mode === 'Drums'
            ? c.row === 0 && voices.has(c.pitches[0])
            : mode === 'Chords'
              ? c.pitches.every(n => voices.has(n))
              : voices.has(c.pitches[0])))
      btn.classList.toggle('playing', playing)
      btn.classList.toggle('cursor', cursor === c.step)
    }
  }, 48)
  useEffect(() => {
    const touches = pointers.current
    const pending = taps.current
    const clear = () => {
      touches.forEach((_, id) => play.up('touch-pad-' + id, true))
      touches.clear()
      pending.forEach((timer, key) => {
        clearTimeout(timer)
        play.up(key, true)
      })
      pending.clear()
    }
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('blur', clear)
      clear()
    }
  }, [mode, s.selected, play])
  function press(e: PointerEvent<HTMLButtonElement>, index: number) {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, index)
    play.down(
      'touch-pad-' + e.pointerId,
      s.track,
      index,
      e.pointerType === 'pen' && e.pressure ? e.pressure : 0.86
    )
  }
  function drag(e: PointerEvent<HTMLButtonElement>) {
    if (steps || !pointers.current.has(e.pointerId)) return
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-pad]')
    if (!target || !board.current?.contains(target)) return
    const index = Number(target.dataset.pad)
    if (index === pointers.current.get(e.pointerId)) return
    const key = 'touch-pad-' + e.pointerId
    play.up(key)
    pointers.current.set(e.pointerId, index)
    play.down(key, s.track, index)
  }
  function up(e: PointerEvent<HTMLButtonElement>) {
    if (!pointers.current.delete(e.pointerId)) return
    play.up('touch-pad-' + e.pointerId, e.type === 'pointercancel')
  }
  function tap(index: number) {
    const key = 'tap-pad-' + index
    clearTimeout(taps.current.get(key))
    play.down(key, s.track, index)
    taps.current.set(
      key,
      window.setTimeout(() => {
        play.up(key)
        taps.current.delete(key)
      }, 250)
    )
  }
  function arrow(e: KeyboardEvent, index: number) {
    const action = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].indexOf(e.key)
    if (action < 0) return
    e.preventDefault()
    const next = index + [-1, 1, -8, 8][action]
    if (action < 2 && Math.floor(next / 8) !== Math.floor(index / 8)) return
    keys.current[next]?.focus()
  }
  return (
    <div className={cx('pad-shell', 'mode-' + mode)} ref={board}>
      {mode !== 'Notes' && (
        <div className="row-captions" aria-hidden="true">
          {rows.map(row => {
            const c = cells[row * 8]
            return (
              <span className="mono" key={row} style={{ gridRow: 8 - row }}>
                {steps
                  ? drumTrack
                    ? shortDrum[row]
                    : c.label
                  : mode === 'Drums'
                    ? Math.round(c.gain * 100) + '%'
                    : ['Triad', '1st', '2nd', '7th'][row % 4]}
              </span>
            )
          })}
        </div>
      )}
      <div className="pad-matrix" role="group" aria-label={mode + ' pad grid'}>
        {cells.map(c => {
          const active = steps && notes!.has(stepKey(c))
          const col = c.index % 8
          return (
            <button
              type="button"
              key={c.index}
              className={cx(
                'pad-cell',
                c.root && 'root',
                active && 'filled',
                mode === 'Chords' && c.row >= 4 && 'high-bank'
              )}
              ref={el => {
                keys.current[c.index] = el
              }}
              style={{ gridColumn: col + 1, gridRow: 8 - c.row, '--strength': c.gain } as CSSProperties}
              data-pad={c.index}
              aria-label={
                'Pad ' + (c.index + 1) + ' · ' + (mode === 'Chords' ? c.label + ' · ' : '') + c.detail
              }
              aria-pressed={steps ? active : undefined}
              title={mode === 'Chords' ? c.label + ' · ' + c.detail : c.detail}
              onPointerDown={e => press(e, c.index)}
              onPointerMove={drag}
              onPointerUp={up}
              onPointerCancel={up}
              onLostPointerCapture={up}
              onKeyDown={e => arrow(e, c.index)}
              onClick={e => {
                if (e.detail === 0) tap(c.index)
              }}
            >
              {steps ? (
                <span className="step-dot" />
              ) : mode === 'Chords' ? (
                <ChordName name={c.label} />
              ) : mode === 'Drums' ? (
                <>
                  <span className="drum-long">{c.label}</span>
                  <span className="drum-short">{shortDrum[col]}</span>
                </>
              ) : (
                c.label
              )}
            </button>
          )
        })}
        {steps &&
          rows.map(col => (
            <span
              key={'col' + col}
              className="step-caption mono"
              style={{ gridColumn: col + 1, gridRow: 9 }}
            >
              {page * 8 + col + 1}
            </span>
          ))}
      </div>
    </div>
  )
}
function Octave() {
  const { octave } = s.play.settings
  return (
    <div className="pad-octave">
      <span>Octave</span>
      <div className="step-octave">
        <IconButton
          className="physical"
          label="Pad octave down"
          data-midi-learn="octaveDown"
          disabled={octave === 0}
          onClick={() => s.play.configure({ octave: octave - 1 })}
        >
          <Minus />
        </IconButton>
        <span className="mono">{octave}</span>
        <IconButton
          className="physical"
          label="Pad octave up"
          data-midi-learn="octaveUp"
          disabled={octave === 4}
          onClick={() => s.play.configure({ octave: octave + 1 })}
        >
          <Plus />
        </IconButton>
      </div>
    </div>
  )
}
function PitchSettings() {
  const p = s.play.settings
  return (
    <div className="pad-pitch">
      <label>
        Root
        <select
          aria-label="Root note"
          value={p.root}
          onChange={e => s.play.configure({ root: Number(e.target.value) })}
        >
          {pitchNames.map((name, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Scale
        <select
          aria-label="Scale"
          value={s.play.scale}
          onChange={e => s.play.configure({ scale: e.target.value as Scale })}
        >
          {(s.play.mode === 'Chords' ? chordScales : scaleNames).map(v => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <Octave />
    </div>
  )
}
function StepNav() {
  const play = s.play
  return (
    <div className="step-nav">
      <div className="step-nav-buttons">
        <IconButton
          label="Previous steps"
          className="physical"
          data-midi-learn="pageLeft"
          disabled={play.page === 0}
          onClick={() => play.pageBy(-1)}
        >
          <ChevronLeft />
        </IconButton>
        <span className="mono">
          Bar {Math.floor(play.page / 2) + 1}
          {play.page % 2 ? 'B' : 'A'}
        </span>
        <IconButton
          label="Next steps"
          className="physical"
          data-midi-learn="pageRight"
          disabled={play.page >= play.pages - 1}
          onClick={() => play.pageBy(1)}
        >
          <ChevronRight />
        </IconButton>
      </div>
      <Switch label="Follow playback" on={play.follow} change={v => play.setFollow(v)}>
        Follow
      </Switch>
    </div>
  )
}
function PadHint() {
  const mode = s.play.mode
  if (mode === 'Steps') return <StepNav />
  if (mode === 'Chords' && !s.tone.poly && s.engine.arp === 'Off')
    return (
      <p className="pad-hint">
        This patch plays one note at a time.{' '}
        <button className="link" onClick={() => s.patch({ poly: true })}>
          Enable polyphony
        </button>
      </p>
    )
  return (
    <p className="pad-hint">
      {mode === 'Drums'
        ? 'One sound per column. Play lower rows for louder hits.'
        : mode === 'Chords'
          ? 'Play a chord per pad. Rows change the voicing. The top half is one octave higher.'
          : 'Orange pads mark the root. Move right up the scale or slide between notes.'}
    </p>
  )
}
function PadConfig() {
  const e = s.engine
  return (
    <section className="pad-config" aria-label="Pad settings">
      {s.track.kind === 'synth' ? (
        <>
          <PitchSettings />
          <div className="play-options">
            <Switch label="Hold" midiTarget="hold" on={e.hold} change={v => e.setHold(v)} />
            <Switch
              label="Arpeggiator"
              midiTarget="arp"
              on={e.arp !== 'Off'}
              change={v => e.setArp(v ? 'Up' : 'Off')}
            >
              <span className="pad-arp-label">Arpeggiator</span>
              <span className="pad-arp-short">Arp</span>
            </Switch>
            <span title="Keep typing, piano and MIDI keyboard notes in the selected scale">
              <Switch
                label="Snap keys to scale"
                on={s.play.settings.snap}
                change={snap => s.play.configure({ snap })}
              >
                Snap keys
              </Switch>
            </span>
          </div>
        </>
      ) : (
        <div className="pad-drums">
          <h3 className="module-title">Drum kit</h3>
          <p>
            Change kits with the preset arrows. Choose Steps to place hits directly into the pattern.
          </p>
          <button type="button" className="link" onClick={() => s.switchTo('Sequencer')}>
            Open sequencer <ChevronRight size={15} />
          </button>
        </div>
      )}
    </section>
  )
}
function MacroControls() {
  const track = s.track
  const fx = s.tone.fx
  return (
    <section className="pad-macros" aria-label="Performance controls">
      <div className="macro-head">
        <h3 className="module-title">Performance</h3>
        <button
          type="button"
          aria-pressed={fx}
          data-midi-learn="fx"
          className={cx('macro-fx', fx && 'on')}
          onClick={() => s.patch({ fx: !fx })}
        >
          <Power size={14} />
          Effects
        </button>
      </div>
      <div className="macro-grid">
        {performanceControls(track).map(target => {
          if (Object.hasOwn(PARAMS, target)) return <Control key={target} name={target as PatchKey} />
          const control = targetValue(s, target, track)!
          return (
            <Knob
              key={target}
              midiTarget={target}
              {...control.info}
              label={target === 'padBlend' ? 'Layer blend' : target === 'volume' ? 'Volume' : 'Pan'}
              caption={target === 'padBlend' ? 'A / B' : undefined}
              units={target === 'padBlend' ? '% B' : undefined}
              change={control.write}
              format={target === 'padBlend' ? n => 100 - n + ' / ' + n : control.format}
              value={control.value}
              initial={target === 'volume' ? 0.78 : target === 'padBlend' ? 50 : 0}
              bipolar={target === 'pan'}
            />
          )
        })}
      </div>
    </section>
  )
}
export function Pads() {
  return (
    <main className="rack pads" aria-label="Performance pads">
      <section className="pad-main">
        <PadModes />
        <PadGrid />
        <div className="pad-bottom">
          <PadHint />
        </div>
      </section>
      <section className="pad-side">
        <Display />
        <PadConfig />
        <MacroControls />
      </section>
    </main>
  )
}
