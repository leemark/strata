import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Cable,
  Check,
  CircleHelp,
  Grid3X3,
  SlidersHorizontal,
  Trash2,
  Unplug,
} from 'lucide-react'
import { studio as s } from '../studio.ts'
import { MAX_TRACKS, noteName } from '../model.ts'
import { cx, Dialog, IconButton, Switch, useAnimation } from '../ui/controls.tsx'
import { detectProfile, gridProfile, instructions, profiles, velocityCurves } from '../midi/profiles.ts'
import { isAction, isTarget, performanceControls, titleFor } from '../midi/targets.ts'
import type { DevicePrefs } from '../midi/config.ts'
import type { Signal } from '../midi/router.ts'

const hub = s.midi
const tabs = [
  ['devices', 'Devices', Cable],
  ['controls', 'Controls', SlidersHorizontal],
  ['guide', 'Setup guide', CircleHelp],
] as const
const channels = Array.from({ length: 16 }, (_, i) => i + 1)
const inputName = (input: MIDIInput) => input.name || 'MIDI input'
function MidiIcon({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true">
      <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 18v-3" stroke="currentColor" strokeWidth="2" />
      {[
        [5, 10],
        [6.5, 6.5],
        [10, 5],
        [13.5, 6.5],
        [15, 10],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="1.12" fill="currentColor" />
      ))}
    </svg>
  )
}
export function MidiButton() {
  const light = useRef<HTMLSpanElement>(null)
  useAnimation(now => {
    light.current?.classList.toggle('flash', !!hub.signal && now - hub.signal.at < 145)
  }, 24)
  return (
    <>
      <button
        type="button"
        className={cx('midi-connect', hub.ready && 'online', hub.enabled && !hub.ready && 'waiting')}
        aria-label={hub.label}
        title={hub.label + ' · Devices (M)'}
        onClick={() => s.show('midi')}
      >
        <MidiIcon />
        <span>MIDI</span>
        {hub.enabled && <span className="midi-led" ref={light} />}
      </button>
      {hub.ready && (
        <button
          type="button"
          className={cx('learn-quick', !!hub.learning && 'mapping')}
          aria-pressed={!!hub.learning}
          title="MIDI Learn (Shift M)"
          onClick={() => (hub.learning ? hub.endLearn() : hub.beginLearn())}
        >
          Learn
        </button>
      )}
    </>
  )
}
export function MidiStatus() {
  const text = useRef<HTMLSpanElement>(null)
  useAnimation(now => {
    if (!text.current) return
    const info = hub.signal
    const value = hub.suspended
      ? 'Enable audio'
      : info && now - info.at < 3700
        ? info.description
        : hub.ready
          ? hub.active.length > 1
            ? hub.active.length + ' MIDI inputs'
            : s.dialog
              ? '1 MIDI input'
              : inputName(hub.active[0])
          : 'Waiting for MIDI'
    if (text.current.textContent !== value) text.current.textContent = value
  }, 15)
  return (
    <button
      type="button"
      className="midi-status"
      aria-label="View MIDI activity"
      onClick={() => {
        if (hub.suspended) hub.wake()
        else s.show('midi')
      }}
    >
      <MidiIcon size={15} />
      <span ref={text} className="truncate" />
    </button>
  )
}
function Monitor() {
  const [signal, setSignal] = useState<Signal | undefined>(hub.signal)
  useAnimation(() => {
    if (hub.signal !== signal) setSignal(hub.signal)
  }, 20)
  const input = hub.inputs.find(i => i.id === signal?.input)
  return (
    <div className={cx('midi-screen', signal?.ignored && 'filtered')}>
      <div className="midi-display">
        <small className="truncate">
          {input && signal ? (
            <>
              CH {signal.channel} · {signal.raw} · {signal.amount} · {inputName(input)}
            </>
          ) : hub.ready ? (
            'MIDI input'
          ) : (
            'Standby'
          )}
        </small>
        <strong className="truncate">
          {signal?.description ?? (hub.ready ? 'Play a note to test' : 'Waiting for input')}
        </strong>
      </div>
      <div className="signal-bars" aria-hidden="true">
        {Array.from({ length: 20 }, (_, i) => (
          <i key={i} className={(signal?.amount ?? 0) > (127 * i) / 20 ? 'lit' : ''} />
        ))}
      </div>
    </div>
  )
}
function DevicePicker() {
  return (
    <div className="midi-ports" role="group" aria-label="MIDI inputs">
      {hub.inputs.map((input, i) => {
        const on = hub.device(input.id)?.enabled
        const active = hub.selectedInput === input
        return (
          <button
            type="button"
            className={cx('port-btn', active && 'selected')}
            aria-pressed={active}
            key={input.id}
            onClick={() => hub.choose(input.id)}
            title={(input.manufacturer ?? '') + ' ' + inputName(input)}
          >
            <i className={cx('midi-led', !!on && !hub.errors.has(input.id) && 'online')} />
            <span className="truncate">{input.name || 'MIDI input ' + (i + 1)}</span>
            {active && <Check size={14} />}
          </button>
        )
      })}
    </div>
  )
}
function DeviceSettings({ input }: { input: MIDIInput }) {
  const p = hub.device(input.id)!
  const set = (patch: Partial<DevicePrefs>) => {
    hub.resetCheck()
    hub.setDevice(input.id, patch)
  }
  const profile = hub.profile(input)
  const grid = gridProfile(profile)
  const outputs = hub.outputCandidates(input)
  const drums = s.p.tracks.find(t => t.kind === 'drums')
  const showPads = profile === 'launchkey'
  const check = hub.checking
  const keyLights =
    showPads && p.padAction !== 'Notes' && outputs.length > 0 && (drums || p.padAction === 'Grid')
  const lights = (
    <label className="field">
      Pad lights
      <select
        aria-label="Pad lights"
        value={hub.lights.get(input.id)}
        disabled={!p.enabled || !outputs.length}
        onChange={e => hub.setOutput(input, e.target.value)}
      >
        <option value="">{outputs.length ? 'Off' : 'No matching output'}</option>
        {outputs.map(o => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  )
  const missing = p.target > 0 && !s.p.tracks[p.target - 1]
  return (
    <>
      <div className="port-toggle">
        <Switch label="Enable input" on={p.enabled} change={enabled => set({ enabled })} />
        {p.enabled && !hub.errors.has(input.id) && (
          <button
            type="button"
            className="link"
            onClick={() => {
              if (check) {
                hub.resetCheck()
                s.emit()
              } else hub.checkPads(input.id)
            }}
          >
            <Grid3X3 size={15} />
            {check ? 'Cancel check' : 'Identify pads'}
          </button>
        )}
      </div>
      {(check || hub.checked) && (
        <div className="layout-check" role="status">
          {check ? (
            <>
              <div className={cx('check-grid', check.first !== undefined && 'right')} aria-hidden="true">
                {Array.from({ length: 16 }, (_, i) => (
                  <i key={i} />
                ))}
              </div>
              <span>
                Tap the <b>{check.first === undefined ? 'bottom-left' : 'bottom-right'}</b> pad on{' '}
                {inputName(input)}. Strata will apply the matching layout.
              </span>
            </>
          ) : (
            hub.checked
          )}
        </div>
      )}
      {hub.errors.has(input.id) && <div className="warning-box">{hub.errors.get(input.id)}</div>}
      <div className="device-fields">
        <label className="field">
          Controller layout
          <select
            aria-label="Controller layout"
            value={p.profile}
            onChange={e => set({ profile: e.target.value as DevicePrefs['profile'] })}
          >
            <option value="auto">Auto · {profiles[detectProfile(input.name || '')]}</option>
            {Object.entries(profiles).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Play on
          <select aria-label="Play on" value={p.target} onChange={e => set({ target: +e.target.value })}>
            <option value="0">Selected track · {s.track.name}</option>
            <option value="-1">Route by MIDI channel</option>
            {s.p.tracks.map((t, i) => (
              <option value={i + 1} key={t.id}>
                {i + 1} · {t.name}
              </option>
            ))}
            {missing && <option value={p.target}>Track {p.target} · unavailable</option>}
          </select>
        </label>
        <p className="fine device-hint">{instructions[profile]}</p>
        {p.target === -1 && (
          <p className="fine device-hint">
            Channels 1–8 play the matching track numbers. Channel 10 plays the first drum track.
          </p>
        )}
        {missing && <div className="warning-box device-hint">Choose a track in this project.</div>}
        <label className="field">
          {showPads ? 'Key channel' : 'Input channel'}
          <select
            aria-label={showPads ? 'Key channel' : 'Input channel'}
            value={p.channel}
            onChange={e => set({ channel: +e.target.value })}
          >
            <option value="0">All channels</option>
            {channels.map(n => (
              <option key={n} value={n}>
                Channel {n}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Velocity
          <select
            aria-label="Velocity"
            value={p.curve}
            onChange={e => set({ curve: e.target.value as DevicePrefs['curve'] })}
          >
            {velocityCurves.map(v => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        {showPads && (
          <>
            <label className="field">
              Pad channel
              <select
                aria-label="Pad channel"
                value={p.padChannel}
                onChange={e => set({ padChannel: +e.target.value })}
              >
                {channels.map(n => (
                  <option key={n} value={n}>
                    Channel {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Pad action
              <select
                aria-label="Pad action"
                value={p.padAction}
                onChange={e => set({ padAction: e.target.value as DevicePrefs['padAction'] })}
              >
                <option value="Drums">Drums{drums ? ' · ' + drums.name : ''}</option>
                <option value="Grid">Follow pad grid</option>
                <option value="Notes">Raw notes</option>
              </select>
            </label>
            {p.padAction === 'Drums' && !drums && (
              <div className="warning-box device-hint">
                {s.p.tracks.length < MAX_TRACKS ? (
                  <>
                    Your first pad hit outside this panel will add a drum track.{' '}
                    <button className="link" onClick={() => s.addTrack('drums', undefined, false)}>
                      Add drums now
                    </button>
                  </>
                ) : (
                  'This project needs a free track for drums. Choose Follow pad grid to play the target track.'
                )}
              </div>
            )}
          </>
        )}
        {grid ? (
          lights
        ) : (
          <label className="field">
            Transpose keys
            <select
              aria-label="Transpose keys"
              value={p.transpose}
              onChange={e => set({ transpose: +e.target.value })}
            >
              {Array.from({ length: 49 }, (_, i) => i - 24).map(v => (
                <option key={v} value={v}>
                  {v > 0 ? '+' : ''}
                  {v} st
                </option>
              ))}
            </select>
          </label>
        )}
        <Switch
          label="Pressure to vibrato"
          on={p.aftertouch}
          change={aftertouch => set({ aftertouch })}
        />
        {showPads && p.padAction !== 'Notes' && (
          <Switch
            label="Sequential pad notes (36–51)"
            on={p.straight}
            change={straight => set({ straight })}
          />
        )}
        {keyLights && lights}
        {keyLights && (
          <p className="fine device-hint">
            For Launchkey MK2 lights in Basic mode, choose its InControl output. Leave the InControl
            input off.
          </p>
        )}
        {grid && (
          <p className="fine device-hint">
            For lights, select the matching grid output. Lights turn off when you disconnect or leave
            this page.
          </p>
        )}
      </div>
    </>
  )
}
function Controls({ input }: { input: MIDIInput }) {
  const p = hub.device(input.id)!
  const profile = hub.profile(input)
  const track = hub.assignedTrack(input.id, p.channel || 1) ?? s.track
  const controls = performanceControls(track).map(t => titleFor(t, s))
  return (
    <>
      <div className="learn-start">
        <div>
          <h3>MIDI Learn</h3>
          <p className="fine">
            Select a highlighted control, then move a knob or press a button on any enabled input.
          </p>
        </div>
        <button
          type="button"
          className="dark-btn"
          disabled={!hub.ready}
          onClick={() => hub.beginLearn()}
        >
          Start MIDI Learn
        </button>
      </div>
      {!!p.assignments.length && (
        <div className="midi-bindings">
          <h3>Custom mappings</h3>
          {p.assignments.map(m => (
            <div key={m.kind + '-' + m.number + '-' + m.channel} className="midi-binding">
              <span className="mono">
                Ch {m.channel} · {m.kind === 'note' ? noteName(m.number) : 'CC ' + m.number}
              </span>
              <ArrowRight size={13} />
              <b className="truncate">{titleFor(m.target, s)}</b>
              {m.kind === 'cc' && !isAction(m.target) && (
                <Switch
                  label="Relative"
                  on={m.relative}
                  change={v => hub.updateBinding(input.id, m, v)}
                />
              )}
              <IconButton
                label={'Remove mapping for ' + titleFor(m.target, s)}
                className="compact"
                onClick={() => hub.updateBinding(input.id, m)}
              >
                <Trash2 />
              </IconButton>
            </div>
          ))}
          <p className="fine">
            Use Relative for endless encoders that send small increments. Removing a mapping restores its
            default.
          </p>
        </div>
      )}
      <div className="midi-fields-block">
        <Switch
          label="Use default controls"
          on={p.defaults}
          change={defaults => hub.setDevice(input.id, { defaults })}
        />
        <p className="fine">
          {profile === 'push2' || profile === 'launchkey'
            ? (profile === 'push2' ? 'Encoders 1–8' : 'Knobs on CC 21–28') +
              ' control ' +
              controls.join(', ') +
              (profile === 'push2' && track.kind === 'synth'
                ? '. Shift + Layout toggles pad layering. With B on, turn encoder 7 to blend, Shift + 7 for chorus and Shift + left or right to change B.'
                : '.')
            : profile === 'classic' || profile === 'launchpad' || profile === 'rack'
              ? 'Use the up and down arrows for octave and left and right for presets.'
              : 'CC 7 adjusts volume, 10 pan, 71 resonance, 72 release, 73 attack, 74 cutoff, 91 reverb, 93 chorus and 94 delay.'}
        </p>
        <Switch
          label="Soft takeover"
          on={p.pickup}
          change={pickup => hub.setDevice(input.id, { pickup })}
        />
        <p className="fine">
          Wait until the hardware knob reaches the current value before changing it. Relative encoders
          always move from the current value.
        </p>
      </div>
    </>
  )
}
function Guide() {
  return (
    <div className="midi-guide">
      <section>
        <h3>Ableton Push 2</h3>
        <p>
          {instructions.push2} The bottom-left pad sends 36. The eight encoders follow the knobs in Pads.
          Press Session for clips, Note to play the instrument and Shift + Session for Steps. The eight
          buttons beside the grid launch scenes. Shift + Device opens effects. Encoders 1–4 adjust delay
          and 5–8 adjust reverb.
        </p>
      </section>
      <section>
        <h3>Launchpad, S and original Mini</h3>
        <p>
          {instructions.classic} This includes Mini MK2. Press Session to launch clips or User 1 to play
          notes. Use the right edge for scenes. The full-size RGB MK2 has a different layout.
        </p>
      </section>
      <section>
        <h3>Launchkey keys and pads</h3>
        <p>
          {instructions.launchkey} Try Sequential pad notes if the middle pads are out of order. Use
          Follow pad grid for notes and chords on the first two rows.
        </p>
      </section>
      <details>
        <summary>Other Launchpads and keyboards</summary>
        <p>
          {instructions.launchpad} For other keyboards, choose Keyboard to play the incoming notes
          directly. CC 64 is sustain and CC 1 controls vibrato.
        </p>
      </details>
      <details>
        <summary>Missing port, wrong sound or stuck notes</summary>
        <p>
          Open Strata directly in desktop Chrome or Edge. Allow MIDI, connect over USB, then close any
          app using the same port. Play a corner pad and check its note number in Devices. Choose a
          different layout if needed. Press Shift + Esc to stop all sounds.
        </p>
      </details>
    </div>
  )
}
function Intro() {
  return (
    <div className="midi-intro">
      <div className="midi-art" aria-hidden="true">
        <div className="port-grid">
          {Array.from({ length: 64 }, (_, i) => (
            <i key={i} className={((i % 8) + 3 * (7 - Math.floor(i / 8))) % 7 === 0 ? 'tonic' : ''} />
          ))}
        </div>
      </div>
      <div>
        <h3>Play with your controller</h3>
        <p>
          Plug in a keyboard or pad grid, then allow MIDI access. Strata recognizes Push 2, Launchpad and
          Launchkey layouts.
        </p>
        <p className="fine">Use desktop Chrome or Edge. Controller lights are optional and start off.</p>
      </div>
    </div>
  )
}
export function MidiDialog() {
  const input = hub.selectedInput
  const page = hub.page
  return (
    <Dialog title="MIDI devices" wide className="midi-dialog">
      <div className="dialog-body">
        <nav className="midi-tabs" aria-label="MIDI settings">
          {tabs.map(([id, title, Icon]) => (
            <button
              key={id}
              aria-pressed={page === id}
              onClick={() => {
                hub.resetCheck()
                hub.page = id
                s.emit()
              }}
            >
              <Icon size={15} />
              {title}
            </button>
          ))}
        </nav>
        {page === 'guide' ? (
          <Guide />
        ) : !hub.enabled ? (
          page === 'controls' ? (
            <div className="midi-guide">
              <section>
                <h3>Use MIDI Learn</h3>
                <p>
                  Connect an input and press Shift + M. Select a highlighted knob, fader or button. Move
                  a hardware control to assign it. Press Escape to finish.
                </p>
              </section>
              <section>
                <h3>Start with a preset layout</h3>
                <p>
                  Push 2 and Launchkey knobs follow the eight Performance controls in Pads. On a
                  Launchpad, use the arrows to change octave and presets. You can customize these
                  assignments here after connecting.
                </p>
              </section>
            </div>
          ) : (
            <Intro />
          )
        ) : (
          <>
            <Monitor />
            {input ? (
              <>
                <DevicePicker />
                {page === 'devices' ? (
                  <DeviceSettings key={input.id} input={input} />
                ) : (
                  <Controls input={input} />
                )}
              </>
            ) : (
              <p className="fine">
                No MIDI devices found. Connect a USB controller or close other music apps. Inputs appear
                here as they connect.
              </p>
            )}
            {page === 'devices' && (
              <div className="midi-safety">
                <Switch
                  label="Reconnect on startup"
                  on={hub.remember}
                  change={on => hub.setRemember(on)}
                />
                <button type="button" className="link" onClick={() => hub.panic()}>
                  Stop all sounds
                </button>
              </div>
            )}
          </>
        )}
        {!!hub.status && (
          <div className="warning-box" role="alert">
            {hub.status}
          </div>
        )}
        {!hub.available && !hub.status && (
          <p className="warning-box">
            Web MIDI is unavailable here. Open Strata over HTTPS or localhost in desktop Chrome or Edge.
            You can always play the on-screen pads.
          </p>
        )}
      </div>
      <div className="dialog-actions">
        {hub.enabled && (
          <button
            className="link midi-disconnect"
            onClick={() => hub.disconnect()}
            aria-label="Disconnect MIDI"
          >
            <Unplug size={15} />
            <span>Disconnect</span>
          </button>
        )}
        <button type="button" className="secondary" onClick={() => s.show(null)}>
          Close
        </button>
        {hub.enabled ? (
          <button
            className="dark-btn"
            onClick={() => {
              s.show(null)
              if (s.view !== 'Session') s.switchTo('Pads')
            }}
          >
            <Grid3X3 size={16} />
            {s.view === 'Session' ? 'Back to Session' : 'Open pads'}
          </button>
        ) : (
          <button
            className="dark-btn"
            disabled={hub.busy || !hub.available}
            onClick={() => hub.connect()}
          >
            <MidiIcon size={17} />
            {hub.busy ? 'Connecting…' : 'Connect MIDI'}
          </button>
        )}
      </div>
    </Dialog>
  )
}
function learnElement(ev: Event) {
  const el = (ev.target as Element)?.closest?.<HTMLElement>('[data-midi-learn]')
  if (!el || el.matches(':disabled,[aria-disabled="true"]')) return
  const target = el.dataset.midiLearn
  if (target && isTarget(target)) return { el, target }
}
export function LearnBar() {
  const learning = hub.learning
  useEffect(() => {
    function press(ev: Event) {
      if (!hub.learning) return
      const item = learnElement(ev)
      if (!item) return
      ev.preventDefault()
      ev.stopPropagation()
      if (ev.type === 'click') hub.selectTarget(item.target)
    }
    function key(ev: KeyboardEvent) {
      if (!hub.learning || (ev.key !== 'Enter' && ev.key !== ' ')) return
      const item = learnElement(ev)
      if (!item) return
      ev.preventDefault()
      ev.stopPropagation()
      hub.selectTarget(item.target)
    }
    function right(ev: MouseEvent) {
      if (!hub.ready || s.dialog) return
      const item = learnElement(ev)
      if (!item) return
      ev.preventDefault()
      hub.beginLearn(item.target)
    }
    for (const event of ['pointerdown', 'click', 'dblclick'])
      document.addEventListener(event, press, true)
    document.addEventListener('keydown', key, true)
    document.addEventListener('contextmenu', right, true)
    return () => {
      for (const event of ['pointerdown', 'click', 'dblclick'])
        document.removeEventListener(event, press, true)
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('contextmenu', right, true)
    }
  }, [])
  useLayoutEffect(() => {
    document.body.classList.toggle('learning', !!learning)
    const target =
      learning && learning !== 'pick'
        ? document.querySelectorAll('[data-midi-learn="' + learning + '"]')
        : []
    target && target.forEach(el => el.classList.add('awaiting-midi'))
    return () => {
      target && target.forEach(el => el.classList.remove('awaiting-midi'))
      document.body.classList.remove('learning')
    }
  }, [learning, s.view, s.selected])
  if (!learning)
    return hub.suspended ? (
      <button className="wake-midi dark-btn" onClick={() => s.engine.unlock()}>
        Enable audio
      </button>
    ) : null
  const message =
    learning === 'pick'
      ? hub.learned
        ? hub.learned + ' · Pick another control'
        : 'Select a highlighted control'
      : (isAction(learning) ? 'Press a button or pad for ' : 'Move a knob or fader for ') +
        titleFor(learning, s)
  return (
    <div className="learn-bar">
      <MidiIcon />
      <strong>MIDI Learn</strong>
      <span role="status">{message}</span>
      <button onClick={() => hub.endLearn()}>Done</button>
    </div>
  )
}
