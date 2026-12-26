import { controlChange } from '../effects.ts'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { ChevronDown, Drum, Keyboard, Minus, Plus, Power, SlidersHorizontal } from 'lucide-react'
import { studio as s } from '../studio.ts'
import {
  black,
  clamp,
  DRUM_KEYS,
  DRUMS,
  INITIAL_PATCH,
  keyLabel,
  KITS,
  noteName,
  NOTES_BY_KEY,
  PARAMS,
  pitchNames,
} from '../model.ts'
import type { Filter, PatchKey, Wave } from '../model.ts'
import {
  cx,
  IconButton,
  Knob,
  MenuItem,
  Popup,
  Select,
  Switch,
  useAnimation,
  WaveIcon,
} from '../ui/controls.tsx'
import { TexturePanel } from './Texture.tsx'
import { Display, Master } from './Display.tsx'

const filterTypes = { lowpass: 'Low Pass', highpass: 'High Pass', bandpass: 'Band Pass' }
const waves: Wave[] = ['sine', 'triangle', 'sawtooth', 'square']
const oscillatorName = { sine: 'Sine', triangle: 'Triangle', sawtooth: 'Sawtooth', square: 'Square' }
function Oscillator() {
  return (
    <div className="oscillator" role="group" aria-label="Oscillator waveform">
      {waves.map(wave => (
        <button
          type="button"
          key={wave}
          className={cx('physical', s.track.patch.wave === wave && 'enabled')}
          aria-pressed={s.track.patch.wave === wave}
          title={oscillatorName[wave]}
          aria-label={oscillatorName[wave] + ' wave'}
          onClick={() => s.patch({ wave })}
        >
          <WaveIcon wave={wave} />
        </button>
      ))}
    </div>
  )
}
export function Control({ name }: { name: PatchKey }) {
  const p = s.track.patch
  const info = PARAMS[name]
  const fx = ['delay', 'reverb', 'chorus'].includes(name)
  return (
    <Knob
      {...info}
      midiTarget={name}
      key={name}
      value={p[name]}
      initial={(s.current.patch ?? INITIAL_PATCH)[name]}
      change={v =>
        name === 'delay' || name === 'reverb'
          ? s.effects(s.track, controlChange(name, v), name)
          : s.patch({ [name]: v }, name)
      }
      disabled={fx && !p.fx}
    />
  )
}
function Envelope() {
  const { attack, decay, sustain, release } = s.track.patch
  const a = 6 + Math.sqrt(attack) * 10
  const d = a + 7 + Math.sqrt(decay) * 8
  const r = 92 - Math.sqrt(release) * 7
  const y = 19 - (15 * sustain) / 100
  const curve = 'M1 20L' + a + ' 2L' + d + ' ' + y + 'H' + r + 'L98 20'
  return (
    <svg className="envelope" aria-hidden="true" viewBox="0 0 99 22">
      <path d={curve + 'Z'} fill="var(--accent)" opacity=".11" />
      <path
        d={curve}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {[
        [a, 2],
        [d, y],
        [r, y],
      ].map(([x, cy], i) => (
        <circle key={i} cx={x} cy={cy} r="2" fill="var(--accent)" />
      ))}
    </svg>
  )
}
function randomPatch() {
  const pick = (lo: number, hi: number) => Math.round(lo + (hi - lo) * Math.random())
  s.patch({
    wave: waves[pick(0, 3)],
    detune: pick(1, 32),
    attack: pick(5, 500) / 1000,
    decay: pick(120, 1350) / 1000,
    sustain: pick(22, 95),
    release: pick(18, 440) / 100,
    cutoff: pick(540, 6500),
    resonance: pick(4, 47),
    reverb: pick(7, 72),
    delay: pick(0, 55),
    chorus: pick(0, 68),
    filter: 'lowpass',
    fx: true,
  })
}
function Modules() {
  const p = s.track.patch
  const drums = s.track.kind === 'drums'
  return (
    <section className={cx('modules', drums && 'kit-modules')} aria-label="Sound controls">
      <div className="module module-osc">
        <div className="module-head">
          {drums ? <span className="module-title">Drum kit</span> : <TexturePanel />}
          {drums ? (
            <Drum size={18} />
          ) : (
            <Select
              label="Voice mode"
              className="panel-select"
              options={['Poly', 'Mono'] as const}
              value={p.poly ? 'Poly' : 'Mono'}
              onChange={v => s.patch({ poly: v === 'Poly' })}
            />
          )}
        </div>
        <div className="module-controls">
          {drums ? (
            <div className="kit-choices">
              {KITS.map(kit => (
                <button
                  className={cx('physical', kit.id === s.track.preset && 'enabled')}
                  key={kit.id}
                  onClick={() => s.choosePreset(kit)}
                >
                  {kit.name}
                </button>
              ))}
            </div>
          ) : (
            <Oscillator />
          )}
          <Control name="tune" />
          {!drums && <Control name="detune" />}
        </div>
      </div>
      <div className="module module-filter">
        <div className="module-head">
          <span className="module-title">Filter</span>
          <Select
            label="Filter type"
            className="panel-select"
            options={Object.keys(filterTypes) as Filter[]}
            format={x => filterTypes[x]}
            value={p.filter}
            onChange={filter => s.patch({ filter })}
          />
        </div>
        <div className="module-controls">
          <Control name="cutoff" />
          <Control name="resonance" />
        </div>
      </div>
      {!drums && (
        <div className="module module-env">
          <div className="module-head">
            <span className="module-title">Envelope</span>
            <Envelope />
          </div>
          <div className="module-controls">
            <Control name="attack" />
            <Control name="decay" />
            <Control name="sustain" />
            <Control name="release" />
          </div>
        </div>
      )}
      <div className="module module-fx">
        <div className="module-head">
          <button
            className="module-title effects-shortcut"
            aria-label="Edit effects in Mixer"
            title="Edit effects in Mixer"
            onClick={() => {
              s.switchTo('Mixer')
              s.inspectFx(s.selected)
            }}
          >
            Effects <SlidersHorizontal size={12} />
          </button>
          <IconButton
            className={cx('fx-toggle', p.fx && 'on')}
            aria-pressed={p.fx}
            data-midi-learn="fx"
            label={p.fx ? 'Bypass effects' : 'Enable effects'}
            onClick={() => s.patch({ fx: !p.fx })}
          >
            <Power />
          </IconButton>
        </div>
        <div className="module-controls">
          <Control name="reverb" />
          <Control name="delay" />
          <Control name="chorus" />
        </div>
      </div>
    </section>
  )
}

function Wheel({ type }: { type: 'Pitch' | 'Mod' }) {
  const e = s.engine
  const wheel = e.getWheel(s.selected)
  const value = type === 'Pitch' ? wheel.bend : wheel.modulation
  const [active, setActive] = useState(false)
  const update = (v: number) => {
    const clamped = clamp(v, type === 'Pitch' ? -1 : 0, 1)
    if (type === 'Pitch') e.wheel(s.selected, clamped, wheel.modulation)
    else e.wheel(s.selected, wheel.bend, clamped)
  }
  function move(ev: PointerEvent<HTMLDivElement>) {
    const rect = ev.currentTarget.getBoundingClientRect()
    const raw = 1 - (ev.clientY - rect.top) / rect.height
    update(type === 'Pitch' ? raw * 2 - 1 : raw)
  }
  const stop = () => {
    setActive(false)
    if (type === 'Pitch') update(0)
  }
  return (
    <div className="wheel-wrap">
      <div
        className={cx('pitch-wheel', active && 'touching')}
        role="slider"
        tabIndex={0}
        aria-label={type === 'Pitch' ? 'Pitch bend' : 'Modulation'}
        aria-valuemin={type === 'Pitch' ? -1 : 0}
        aria-valuemax={1}
        aria-valuenow={value}
        title={type === 'Pitch' ? 'Pitch bend · ±2 semitones' : 'Modulation · Vibrato depth'}
        onPointerDown={ev => {
          ev.currentTarget.setPointerCapture(ev.pointerId)
          setActive(true)
          move(ev)
        }}
        onPointerMove={ev => {
          if (ev.currentTarget.hasPointerCapture(ev.pointerId)) move(ev)
        }}
        onLostPointerCapture={stop}
        onDoubleClick={() => update(0)}
        onKeyDown={ev => {
          if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
            ev.preventDefault()
            update(value + (ev.key === 'ArrowUp' ? 0.1 : -0.1))
          }
          if (ev.key === 'Home' || ev.key === 'Enter') update(0)
        }}
        onBlur={stop}
      >
        <div className="roller" style={{ '--roll': -value * 32 + '%' } as CSSProperties}>
          <div className="wheel-line" />
        </div>
      </div>
      <span>{type}</span>
    </div>
  )
}
function KeyToolbar() {
  const e = s.engine
  const octave = s.prefs.octave
  return (
    <div className="key-toolbar">
      <div className="octave">
        <span>Octave</span>
        <div className="step-octave">
          <IconButton
            className="physical"
            label="Octave down (Z)"
            disabled={octave === -2}
            onClick={() => s.pref({ octave: octave - 1 })}
          >
            <Minus />
          </IconButton>
          <span className="mono" title="Octave shift">
            {octave > 0 ? '+' : ''}
            {octave}
          </span>
          <IconButton
            className="physical"
            label="Octave up (X)"
            disabled={octave === 2}
            onClick={() => s.pref({ octave: octave + 1 })}
          >
            <Plus />
          </IconButton>
        </div>
      </div>
      <i className="divider" />
      <Switch label="Hold" midiTarget="hold" on={e.hold} change={v => e.setHold(v)} />
      <i className="divider" />
      <div className="arp-section">
        <Switch
          label="Arpeggiator"
          midiTarget="arp"
          on={e.arp !== 'Off'}
          change={v => e.setArp(v ? 'Up' : 'Off')}
        >
          <span className="arp-full">Arpeggiator</span>
          <span className="arp-short">Arp</span>
        </Switch>
        {e.arp !== 'Off' && (
          <Select
            label="Arpeggiator direction"
            value={e.arp}
            options={['Up', 'Down', 'Up / Down', 'Random'] as const}
            onChange={v => e.setArp(v)}
            className="panel-select"
          />
        )}
        <Select
          label="Arpeggiator rate"
          className="panel-select"
          options={[4, 2, 1] as const}
          format={x => '1/' + 16 / x}
          value={e.arpRate}
          onChange={v => e.setArp(e.arp, v)}
        />
      </div>
      <div className="key-shortcuts push">
        <Popup
          label="Keyboard labels"
          align="right"
          className={cx('select hint-select', s.play.settings.snap && 'snapped')}
          tooltip={
            s.play.settings.snap
              ? 'Keys follow ' + pitchNames[s.play.settings.root] + ' ' + s.play.scale
              : 'Keyboard labels'
          }
          trigger={
            <>
              <Keyboard size={17} />
              <span>
                {s.play.settings.snap
                  ? pitchNames[s.play.settings.root] + ' ' + s.play.scale
                  : s.prefs.labels === 'Off'
                    ? 'Labels off'
                    : s.prefs.labels === 'Keys'
                      ? 'Key labels'
                      : 'Note names'}
              </span>
              <ChevronDown size={13} />
            </>
          }
        >
          {close => (
            <>
              <p className="menu-label">Keyboard labels</p>
              {(['Keys', 'Notes', 'Off'] as const).map(v => (
                <MenuItem
                  key={v}
                  active={s.prefs.labels === v}
                  onClick={() => {
                    s.pref({ labels: v })
                    close()
                  }}
                >
                  {v === 'Keys' ? 'Computer keys' : v === 'Notes' ? 'Note names' : 'Hide labels'}
                </MenuItem>
              ))}
              <hr />
              <Switch
                label="Snap keys to scale"
                on={s.play.settings.snap}
                change={snap => s.play.configure({ snap })}
              />
              <MenuItem
                onClick={() => {
                  close()
                  s.switchTo('Pads')
                }}
              >
                Scale · {pitchNames[s.play.settings.root]} {s.play.scale}
              </MenuItem>
              <hr />
              <Switch
                label="Typing keyboard"
                on={s.prefs.computer}
                change={v => s.pref({ computer: v })}
              />
            </>
          )}
        </Popup>
      </div>
    </div>
  )
}

const mapLabel = Object.fromEntries(Object.entries(NOTES_BY_KEY).map(([k, v]) => [v, keyLabel(k)]))
export const keyboardBase = () => 60 + 12 * s.prefs.octave
function useSounding() {
  const container = useRef<HTMLDivElement>(null)
  const cache = useRef('')
  useAnimation(() => {
    const pitches = s.engine.sounding(s.selected)
    const stamp = Array.from(pitches).join(',') + ':' + s.selected + ':' + s.prefs.octave
    if (stamp === cache.current) return
    cache.current = stamp
    container.current?.querySelectorAll<HTMLElement>('[data-note]').forEach(key => {
      const active = pitches.has(Number(key.dataset.note))
      key.classList.toggle('playing', active)
      key.setAttribute('aria-pressed', String(active))
    })
  })
  return container
}
export function KeyboardPanel() {
  const ref = useSounding()
  const base = keyboardBase()
  const low = base - 12
  const keys = Array.from({ length: 37 }, (_, i) => low + i)
  const whites = keys.filter(n => !black(n))
  const touch = useRef(new Map<number, number>())
  useEffect(
    () => () => {
      for (const id of touch.current.keys()) s.engine.noteOff('touch-' + id, true)
      touch.current.clear()
    },
    []
  )
  function start(ev: PointerEvent<HTMLDivElement>) {
    const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-note]')
    const midi = Number(el?.dataset.note)
    const id = ev.pointerId
    if (!Number.isFinite(midi) || !ev.currentTarget.contains(el!) || touch.current.get(id) === midi)
      return
    if (touch.current.has(id)) s.engine.noteOff('touch-' + id)
    touch.current.set(id, midi)
    s.engine.noteOn('touch-' + id, s.selected, s.play.inputPitch(s.track, midi), 0.84)
  }
  function stop(ev: PointerEvent<HTMLDivElement>) {
    touch.current.delete(ev.pointerId)
    s.engine.noteOff('touch-' + ev.pointerId)
  }
  const label = (pitch: number) => {
    if (s.prefs.labels === 'Off') return ''
    if (s.prefs.labels === 'Notes') return noteName(s.play.inputPitch(s.track, pitch))
    return mapLabel[pitch - base] ?? (pitch % 12 === 0 ? noteName(pitch) : '')
  }
  return (
    <section className="key-zone" aria-label="Keyboard">
      <KeyToolbar />
      <div className="keybed">
        <div className="wheels">
          <Wheel type="Pitch" />
          <Wheel type="Mod" />
        </div>
        <div className="piano-viewport" ref={ref}>
          <div
            className="piano"
            onPointerDown={ev => {
              if (ev.button !== 0) return
              ev.preventDefault()
              ev.currentTarget.setPointerCapture(ev.pointerId)
              start(ev)
            }}
            onPointerMove={ev => {
              if (ev.currentTarget.hasPointerCapture(ev.pointerId)) start(ev)
            }}
            onLostPointerCapture={stop}
            onPointerUp={stop}
            onPointerCancel={stop}
            onContextMenu={ev => ev.preventDefault()}
          >
            {keys.map(pitch => {
              const isBlack = black(pitch)
              const i = whites.findIndex(w => w === (isBlack ? pitch - 1 : pitch))
              const w = 100 / whites.length
              const pos = isBlack ? (i + 1 - 0.301) * w : i * w
              return (
                <button
                  key={pitch}
                  className={cx(
                    'piano-key',
                    isBlack ? 'black-key' : 'white-key',
                    s.play.settings.snap &&
                      (pitch % 12 === s.play.settings.root
                        ? 'tonic-key'
                        : s.play.inputPitch(s.track, pitch) !== pitch && 'snapped-key')
                  )}
                  data-note={pitch}
                  aria-label={'Play ' + noteName(s.play.inputPitch(s.track, pitch))}
                  title={
                    s.play.settings.snap && s.play.inputPitch(s.track, pitch) !== pitch
                      ? noteName(pitch) + ' → ' + noteName(s.play.inputPitch(s.track, pitch))
                      : undefined
                  }
                  tabIndex={-1}
                  type="button"
                  style={{ left: pos + '%', width: (isBlack ? 0.602 : 1) * w + '%' }}
                  onClick={ev => {
                    if (ev.detail === 0) s.engine.testNote(s.selected, s.play.inputPitch(s.track, pitch))
                  }}
                >
                  <span>{label(pitch)}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}

function DrumPads() {
  const ref = useSounding()
  return (
    <section className="key-zone drum-zone">
      <div className="key-toolbar">
        <span className="module-title">Drum pads</span>
        <span className="push">
          <Keyboard size={17} /> Play with A – K
        </span>
      </div>
      <div ref={ref} className="drum-pads">
        {DRUMS.map((d, i) => (
          <button
            type="button"
            key={d.pitch}
            data-note={d.pitch}
            className="drum-pad"
            aria-label={'Play ' + d.name}
            onPointerDown={ev => s.engine.noteOn('drum-' + ev.pointerId, s.selected, d.pitch)}
            onClick={ev => {
              if (ev.detail === 0) s.engine.noteOn('drum-key', s.selected, d.pitch)
            }}
          >
            <span className="mono">0{i + 1}</span>
            <strong>{d.name}</strong>
            <kbd>{keyLabel(DRUM_KEYS[i])}</kbd>
          </button>
        ))}
      </div>
    </section>
  )
}

export function Synth() {
  const drums = s.track.kind === 'drums'
  return (
    <main className="rack synth" aria-label="Synthesizer">
      <div className="inset-section">
        <Display />
        <Master />
      </div>
      <Modules />
      {drums ? <DrumPads /> : <KeyboardPanel />}
    </main>
  )
}
export { randomPatch }
