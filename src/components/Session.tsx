import { EffectsButton, EffectsRack } from './Effects.tsx'
import { memo, useRef } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import {
  AudioLines,
  ChevronDown,
  Circle,
  CircleHelp,
  Copy,
  Drum,
  Ellipsis,
  FileAudio,
  Grid2x2,
  ListMusic,
  Mic,
  PenLine,
  Piano,
  Play,
  Plus,
  Square,
  Trash2,
  ArrowRight,
  ArrowRightToLine,
  Layers,
  Timer,
  LoaderCircle,
  Music2,
} from 'lucide-react'
import { studio as s } from '../studio.ts'
import { clamp, modulo, pad2, MAX_TRACKS, db } from '../model.ts'
import type { Track, Clip } from '../model.ts'
import {
  IconButton,
  Popup,
  MenuItem,
  Select,
  Switch,
  Range,
  cx,
  useAnimation,
  Dialog,
} from '../ui/controls.tsx'
import { gridProfile } from '../midi/profiles.ts'
import { clipAt, sceneRows, sceneName, hasScene, nextEmpty, loopTitle } from '../session/clips.ts'
import { lengths, launches } from '../session/launcher.ts'
import { SourcePicker, RecordingStrip } from './SessionInput.tsx'
import { mixerTarget } from '../midi/targets.ts'

const launch = s.launcher
const clock = s.engine.session
const color = (track: Track) => ({ '--lane': track.color }) as CSSProperties

function BeatClock() {
  const box = useRef<HTMLDivElement>(null)
  useAnimation(() => {
    if (!box.current) return
    const at = Math.max(0, s.engine.rawStep()),
      beat = Math.floor(at / 4) % 4
    const str = String(Math.floor(at / 16) + 1).padStart(3, '0') + '.' + (beat + 1)
    const label = box.current.querySelector('span')!
    if (label.textContent !== str) label.textContent = str
    for (const [i, led] of box.current.querySelectorAll('i').entries())
      led.classList.toggle('lit', s.engine.playing && i === beat)
  }, 24)
  return (
    <div className="session-beat" ref={box} title="Bar and beat">
      <span>001.1</span>
      <i />
      <i />
      <i />
      <i />
    </div>
  )
}

function SessionHeader() {
  const { bars, quantum, countIn } = launch.settings
  return (
    <div className="session-head">
      <div className="session-title">
        <h1>Session</h1>
        <IconButton
          className="compact"
          label="How to use Session"
          onClick={() => s.show('session-help')}
        >
          <CircleHelp />
        </IconButton>
        <BeatClock />
      </div>
      <div className="session-tools">
        <div className="session-field">
          <span>Launch</span>
          <Select
            label="Launch quantization"
            value={quantum}
            options={launches.map(o => o.value)}
            onChange={quantum => launch.configure({ quantum })}
            format={v => launches.find(o => o.value === v)?.label}
          />
        </div>
        <div className="session-field">
          <span>Length</span>
          <Select
            label="Loop length"
            disabled={launch.busy}
            value={bars}
            options={lengths}
            onChange={bars => launch.configure({ bars })}
            format={loopTitle}
          />
        </div>
        <div className="session-field">
          <span>Input</span>
          <SourcePicker />
        </div>
        <Switch
          label="Count-in"
          disabled={launch.busy}
          on={countIn}
          change={countIn => launch.configure({ countIn })}
        />
      </div>
      <div className="session-actions">
        <EffectsButton />
        <button
          className="secondary"
          disabled={s.p.tracks.length >= MAX_TRACKS || launch.busy}
          onClick={() => s.show('add-track')}
        >
          <Plus size={16} />
          Track
        </button>
        <button
          className="dark-btn"
          aria-label="Stop all clips"
          data-midi-learn="stopClips"
          disabled={!clock.enabled && !launch.opening && !launch.loading && !s.midi.learning}
          onClick={() => launch.stopAll()}
        >
          <Square size={12} fill="currentColor" />
          Stop all
        </button>
      </div>
    </div>
  )
}

const Thumbnail = memo(function Thumbnail({ clip }: { clip: Clip }) {
  const peaks = clip.audio?.peaks
  const pitches = clip.notes.map(n => n.pitch)
  const lo = Math.min(...pitches),
    diff = Math.max(4, Math.max(...pitches) - lo)
  const total = clip.bars * 16
  let path = ''
  if (peaks) {
    for (let i = 0; i < peaks.length; i += 3) {
      const x = (i * 120) / peaks.length,
        v = Math.max(1, peaks[i] * 0.14)
      path += 'M' + x + ' ' + (15 - v) + 'v' + v * 2 + 'h1v-' + v * 2 + 'Z'
    }
  } else
    for (const n of clip.notes) {
      const x = Math.round((n.start / total) * 120),
        y = Math.round(26 - ((n.pitch - lo) / diff) * 24)
      path += 'M' + x + ' ' + y + 'h' + Math.max(1.5, (120 * n.length) / total - 0.85) + 'v3H' + x + 'Z'
    }
  return (
    <svg aria-hidden="true" viewBox="0 0 120 31" preserveAspectRatio="none" className="clip-print">
      <path d={path} fill="currentColor" />
    </svg>
  )
})
function audioFile(track: Track, row: number) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'audio/*,.wav,.mp3,.m4a,.ogg,.flac'
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) void launch.importClip(track, row, file, launch.settings.bars)
  }
  input.click()
}
function ClipActions({ track, row, clip }: { track: Track; row: number; clip?: Clip }) {
  const disabled = launch.busy
  return (
    <Popup
      className="slot-more"
      align="right"
      panelClass="session-menu"
      label={'Slot options · ' + track.name + ' · ' + (row + 1)}
      trigger={<Ellipsis size={16} />}
    >
      {close => {
        const run = (action: () => void) => () => {
          close()
          action()
        }
        const name = sceneName(s.p, row)
        return (
          <>
            <p className="menu-label">
              {track.name} · {name}
            </p>
            {clip ? (
              <>
                <div className="clip-summary">
                  <strong>{clip.name}</strong>
                  <span>
                    {loopTitle(clip.bars)} · {clip.audio ? 'Audio' : clip.notes.length + ' notes'}
                  </span>
                </div>
                <MenuItem
                  onClick={run(() => launch.trigger(track, row))}
                  disabled={launch.take?.track === track.id}
                >
                  {clock.active.get(track.id)?.scene === row ? (
                    <>
                      <Square />
                      Stop clip
                    </>
                  ) : (
                    <>
                      <Play />
                      Launch clip
                    </>
                  )}
                </MenuItem>
                {!clip.audio && (
                  <MenuItem disabled={disabled} onClick={run(() => void launch.record(track, row))}>
                    <Circle />
                    Overdub notes
                  </MenuItem>
                )}
                <MenuItem onClick={run(() => s.inspectFx(track.id))}>
                  <AudioLines />
                  Track effects
                </MenuItem>
                <MenuItem
                  disabled={disabled}
                  onClick={run(() => {
                    launch.select(track, row)
                    s.show('clip-name')
                  })}
                >
                  <PenLine />
                  Rename clip
                </MenuItem>
                <MenuItem
                  disabled={nextEmpty(track) === undefined || disabled}
                  onClick={run(() => launch.copy(track, row))}
                >
                  <Copy />
                  Duplicate clip
                </MenuItem>
                {!clip.audio && (
                  <MenuItem disabled={disabled} onClick={run(() => launch.toRoll(track, clip))}>
                    <ListMusic />
                    Copy to sequencer
                  </MenuItem>
                )}
                <hr />
                <MenuItem danger disabled={disabled} onClick={run(() => launch.clear(track, row))}>
                  <Trash2 />
                  Clear slot
                </MenuItem>
              </>
            ) : (
              <>
                <MenuItem disabled={disabled} onClick={run(() => void launch.record(track, row))}>
                  {launch.usesAudio(track.id) ? <Mic /> : <Circle />}Record{' '}
                  {launch.usesAudio(track.id) ? 'audio' : 'notes'}
                </MenuItem>
                <MenuItem
                  disabled={!track.notes.length || disabled}
                  onClick={run(() => launch.fromRoll(track, row))}
                >
                  <ListMusic />
                  Copy from sequencer
                </MenuItem>
                <MenuItem disabled={disabled} onClick={run(() => audioFile(track, row))}>
                  <FileAudio />
                  Import audio loop
                </MenuItem>
                <p className="fine">
                  Imported audio fits {loopTitle(launch.settings.bars)} by changing playback speed and
                  pitch.
                </p>
              </>
            )}
          </>
        )
      }}
    </Popup>
  )
}
const slotLabels = {
  playing: 'Stop',
  recording: 'Finish',
  queued: 'Cancel launch',
  stopping: 'Keep playing',
  filled: 'Launch',
  armed: 'Cancel recording',
  empty: 'Record',
}
function navigate(e: KeyboardEvent<HTMLButtonElement>, col: number, row: number) {
  if (e.shiftKey && e.key === 'Enter') {
    e.preventDefault()
    launch.launchScene(row)
    return
  }
  const step = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key)
  if (step < 0) return
  e.preventDefault()
  const target = [col + [-1, 1, 0, 0][step], row + [0, 0, -1, 1][step]].join('-')
  document.querySelector<HTMLButtonElement>('[data-slot="' + target + '"] .slot-main')?.focus()
}
function Slot({ track, row, column }: { track: Track; row: number; column: number }) {
  const clip = clipAt(track, row)
  const state = launch.status(track, row, s.engine.rawStep())
  const recording = state === 'recording' || state === 'armed'
  const active = state === 'playing' || state === 'stopping'
  const waiting = state === 'queued' || state === 'stopping' || state === 'armed'
  const label =
    slotLabels[state] +
    (state === 'empty' && launch.usesAudio(track.id) ? ' audio' : '') +
    ' · ' +
    (clip ? clip.name : track.name) +
    ' · ' +
    (row + 1)
  const progress = active || recording
  const content = recording ? launch.take?.clip : clip
  return (
    <div
      className={cx(
        'session-slot',
        state,
        track.id === s.selected && 'selected-lane',
        progress && 'moving'
      )}
      data-state={state}
      data-slot={column + '-' + row}
      style={color(track)}
      onContextMenu={ev => {
        if (ev.defaultPrevented) return
        ev.preventDefault()
        ev.currentTarget.querySelector<HTMLButtonElement>('.slot-more')?.click()
      }}
    >
      {progress && <div className="slot-progress" />}
      <button
        type="button"
        className="slot-main"
        data-midi-learn={'clip-' + (column + 1) + '-' + (row + 1)}
        aria-label={label}
        title={label}
        onClick={() => launch.trigger(track, row)}
        onKeyDown={ev => navigate(ev, column, row)}
        aria-pressed={active || recording}
      >
        {content ? (
          <>
            <span className="clip-icon">
              {waiting ? (
                <Timer size={14} />
              ) : recording ? (
                <Circle size={11} fill="currentColor" />
              ) : active ? (
                <Square size={11} fill="currentColor" />
              ) : (
                <Play size={13} fill="currentColor" />
              )}
            </span>
            <span className="clip-detail">
              <strong>
                {recording
                  ? state === 'armed'
                    ? 'Count-in'
                    : launch.take?.prior
                      ? 'Overdub'
                      : 'Recording'
                  : content.name}
              </strong>
              <span>
                {content.audio ? <AudioLines size={12} /> : null}
                {state === 'queued'
                  ? 'Queued'
                  : state === 'stopping'
                    ? 'Stopping'
                    : loopTitle(content.bars)}
              </span>
            </span>
            {!recording && <Thumbnail clip={content} />}
          </>
        ) : (
          <span className="empty-icon">
            {launch.usesAudio(track.id) ? <Mic size={15} /> : <Circle size={13} />}
          </span>
        )}
      </button>
      <ClipActions {...{ track, row, clip }} />
    </div>
  )
}
function SceneButton({ row }: { row: number }) {
  const name = sceneName(s.p, row)
  const present = hasScene(s.p, row)
  const hasAudio = s.p.tracks.some(t => !!clipAt(t, row)?.audio)
  const waiting = Array.from(clock.queued.values()).some(c => c.scene === row)
  const active = Array.from(clock.active.values()).some(c => c.scene === row)
  return (
    <div className={cx('scene-trigger', active && 'active', waiting && 'waiting', !present && 'vacant')}>
      <button
        type="button"
        className="fire-scene"
        data-midi-learn={'scene-' + (row + 1)}
        aria-label={'Launch scene ' + (row + 1) + ' · ' + name}
        title={'Launch ' + name}
        disabled={!present && !s.midi.learning}
        onClick={() => launch.launchScene(row)}
      >
        <span className="scene-index">{pad2(row + 1)}</span>
        <Play size={13} fill="currentColor" />
        <strong>{name}</strong>
      </button>
      <Popup
        label={'Scene ' + (row + 1) + ' options'}
        align="right"
        className="slot-more"
        panelClass="session-menu"
        trigger={<Ellipsis size={16} />}
      >
        {close => (
          <>
            <p className="menu-label">{name}</p>
            <MenuItem
              disabled={!present}
              onClick={() => {
                close()
                launch.launchScene(row)
              }}
            >
              <Play />
              Launch scene
            </MenuItem>
            <MenuItem
              onClick={() => {
                close()
                launch.row = row
                s.show('scene-name')
              }}
            >
              <PenLine />
              Rename scene
            </MenuItem>
            {!hasAudio && (
              <MenuItem
                disabled={!present || launch.busy}
                onClick={() => {
                  close()
                  launch.toArrangement(row)
                }}
              >
                <ListMusic />
                Send to sequencer
              </MenuItem>
            )}
            <MenuItem
              disabled={!present || launch.busy}
              onClick={() => {
                close()
                launch.exportRow = row
                s.show('export')
              }}
            >
              <AudioLines />
              Export scene
            </MenuItem>
          </>
        )}
      </Popup>
    </div>
  )
}

function TrackTitle({ track, column }: { track: Track; column: number }) {
  const id = track.id
  const selected = s.selected === id
  return (
    <div style={color(track)} className={cx('session-track', selected && 'selected')}>
      <button
        onClick={() => s.select(id)}
        title={'Select ' + track.name}
        aria-label={'Select ' + track.name}
        aria-pressed={selected}
        disabled={launch.busy && !selected}
      >
        <span className="track-index">{pad2(column + 1)}</span>
        {launch.usesAudio(track.id) ? (
          <Mic size={16} />
        ) : track.kind === 'drums' ? (
          <Drum size={16} />
        ) : (
          <Piano size={16} />
        )}
        <strong>{track.name}</strong>
      </button>
      <div className="lane-switches">
        {(['muted', 'solo'] as const).map((key, i) => (
          <button
            key={key}
            className={key}
            data-midi-learn={mixerTarget(s, track.id, i ? 'solo' : 'mute')}
            title={(i ? 'Solo ' : 'Mute ') + track.name}
            aria-label={(i ? 'Solo ' : 'Mute ') + track.name}
            aria-pressed={track[key]}
            onClick={() =>
              s.trackEdit(
                t => {
                  t[key] = !t[key]
                },
                undefined,
                id
              )
            }
          >
            {i ? 'S' : 'M'}
          </button>
        ))}
      </div>
    </div>
  )
}
function TrackControls({ track }: { track: Track }) {
  const id = track.id
  const on = clock.active.has(id) || clock.queued.has(id) || launch.loadingRow(id) !== undefined
  return (
    <div className="session-controls" style={color(track)}>
      <button
        data-midi-learn={'stop-' + (s.p.tracks.indexOf(track) + 1)}
        aria-label={'Stop clips · ' + track.name}
        title={'Stop clips on ' + track.name}
        disabled={!on && !s.midi.learning}
        onClick={() => launch.stopTrack(track)}
      >
        <Square size={11} fill="currentColor" /> <span>Stop</span>
      </button>
      <Range
        midiTarget={mixerTarget(s, id, 'volume')}
        label={track.name + ' volume'}
        min={0}
        max={1.25}
        step={0.001}
        format={db}
        initial={0.72}
        value={track.volume}
        change={volume =>
          s.trackEdit(
            t => {
              t.volume = volume
            },
            'volume',
            id
          )
        }
      />
    </div>
  )
}
function ClipMatrix() {
  const tracks = s.p.tracks
  const matrix = useRef<HTMLDivElement>(null)
  useAnimation(() => {
    if (!matrix.current) return
    const at = s.engine.rawStep()
    for (const node of matrix.current.querySelectorAll<HTMLDivElement>('.moving')) {
      const [col, row] = node.dataset.slot!.split('-').map(Number)
      const t = s.p.tracks[col]
      if (!t) continue
      const take = launch.take
      const info = take && take.track === t.id && take.scene === row ? take : clock.active.get(t.id)
      const clip = take && info === take ? take.clip : clipAt(t, row)
      if (!info || !clip) continue
      const fraction =
        at < info.start
          ? clamp(1 + (at - info.start) / 16, 0, 1)
          : modulo((at - info.start) / (clip.bars * 16), 1)
      node.style.setProperty('--progress', String(fraction))
    }
  }, 30)
  const count = tracks.length
  return (
    <div className="session-scroll" ref={matrix}>
      <div
        className={cx('session-board', count > 5 && 'many')}
        style={{ '--lanes': count } as CSSProperties}
      >
        <div className="session-row session-titles">
          {tracks.map((track, column) => (
            <TrackTitle key={track.id} {...{ track, column }} />
          ))}
          <div className="scene-heading">
            <Layers size={15} />
            <span>Scenes</span>
          </div>
        </div>
        {sceneRows.map(row => (
          <div
            className="session-row clip-row"
            key={row}
            role="group"
            aria-label={'Scene ' + (row + 1) + ' · ' + sceneName(s.p, row)}
          >
            {tracks.map((track, column) => (
              <Slot key={track.id} {...{ track, row, column }} />
            ))}
            <SceneButton row={row} />
          </div>
        ))}
        <div className="session-row session-bottom">
          {tracks.map(track => (
            <TrackControls track={track} key={track.id} />
          ))}
          <button className="session-mixer" onClick={() => s.switchTo('Mixer')}>
            <AudioLines size={15} />
            <span>Mixer</span>
            <ArrowRight size={13} />
          </button>
        </div>
      </div>
    </div>
  )
}
function GridMode() {
  const grids = s.midi.active.filter(p => gridProfile(s.midi.profile(p)))
  if (!grids.length)
    return (
      <button className="session-link" onClick={() => s.show('midi')}>
        <Grid2x2 size={14} />
        Connect controller
      </button>
    )
  const notes = grids.filter(p => !launch.grid(p.id)).length
  return (
    <Popup
      label="Controller pad modes"
      className="session-link"
      align="right"
      panelClass="session-menu"
      trigger={
        <>
          <Grid2x2 size={14} />
          {!notes ? 'Clip pads' : notes === grids.length ? 'Note pads' : 'Clips + notes'}
          <ChevronDown size={13} />
        </>
      }
    >
      {() =>
        grids.map(p => (
          <div key={p.id}>
            <p className="menu-label">{p.name}</p>
            <MenuItem active={launch.grid(p.id)} onClick={() => launch.gridMode(p.id, true)}>
              <Grid2x2 />
              Launch clips
            </MenuItem>
            <MenuItem active={!launch.grid(p.id)} onClick={() => launch.gridMode(p.id, false)}>
              <Music2 />
              Play instrument
            </MenuItem>
          </div>
        ))
      }
    </Popup>
  )
}
function SessionFooter() {
  const audio = Array.from(clock.snapshot(s.p).values()).some(v => !!v.clip.audio)
  return (
    <div className="session-foot">
      <p>
        {launch.loading ? (
          <>
            <LoaderCircle className="spin" size={15} />
            Loading audio…
          </>
        ) : s.engine.playing && !clock.enabled ? (
          <>Sequencer playing. Launch a clip or scene to switch.</>
        ) : (
          <>
            <span>
              <Play fill="currentColor" size={11} />
              Play or stop a clip
            </span>
            <span>
              <Circle size={12} />
              Record in an empty slot
            </span>
            <span>
              <Layers size={13} />
              Launch a row from Scenes
            </span>
          </>
        )}
      </p>
      <div>
        {clock.active.size > 0 &&
          !launch.busy &&
          (audio ? (
            <button className="session-link" onClick={() => s.show('export')}>
              <AudioLines size={15} />
              Export playing clips
            </button>
          ) : (
            <button className="session-link" onClick={() => launch.toArrangement()}>
              <ArrowRightToLine size={15} />
              Send mix to sequencer
            </button>
          ))}
        <GridMode />
      </div>
    </div>
  )
}

export function Session() {
  return (
    <main className="rack session" aria-label="Session view">
      <SessionHeader />
      <EffectsRack />
      {launch.busy && <RecordingStrip />}
      <ClipMatrix />
      <SessionFooter />
    </main>
  )
}
export function SessionStatus() {
  if (s.view === 'Session' || !launch.inSession) return null
  return (
    <div className="session-status">
      <button onClick={() => s.switchTo('Session')}>
        <Grid2x2 size={15} />
        Session · {clock.active.size} {clock.active.size === 1 ? 'clip' : 'clips'}
        <ArrowRight size={13} />
      </button>
      {s.view === 'Mixer' && s.midi.active.some(p => gridProfile(s.midi.profile(p))) && <GridMode />}
      {launch.busy && <RecordingStrip compact />}
      {!launch.busy && (
        <button
          onClick={() => {
            s.engine.stop()
            s.switchTo('Sequencer')
          }}
        >
          Return to sequencer
          <ListMusic size={15} />
        </button>
      )}
    </div>
  )
}

export function SessionHelp() {
  return (
    <Dialog title="Playing in Session" className="session-help">
      <div className="dialog-body">
        <section>
          <h3>Launch a clip or scene</h3>
          <p>
            Each column plays one clip. Press a filled slot to start it, then again to stop. Launches
            follow the Launch setting. Tap a queued slot to cancel it. A scene starts a whole row and
            stops tracks with empty slots.
          </p>
        </section>
        <section>
          <h3>Record a loop</h3>
          <p>
            Set Length and press an empty slot. Play a keyboard, the pads or the computer keys A–K. When
            stopped, Count-in gives you four beats. In playback, recording starts at the next bar. Your
            loop repeats automatically. Use the slot menu to overdub notes, copy or clear.
          </p>
        </section>
        <section>
          <h3>Record audio</h3>
          <p>
            Select a track heading, then choose Mic or interface under Input. Each column can have its
            own input. Check the level and wear headphones. Input monitoring is off. Audio loops follow
            tempo by changing playback speed and pitch.
          </p>
        </section>
        <section>
          <h3>Push 2 & Launchpad</h3>
          <p>
            Press Session. The top-left pad is the first slot. Right-side buttons launch scenes. Start
            recording notes on an empty pad to play that instrument until the loop closes. Push Note or
            Launchpad User 1 plays notes. Press Session to return to clips. On Push, Fixed Length cycles
            loop sizes and Shift + Session opens Steps.
          </p>
        </section>
        <section>
          <h3>Delay &amp; reverb</h3>
          <p>
            Use Effects or Shift + F to shape the selected track. In Mixer, press FX on any channel,
            including Master. While clips play, you can still launch them from your grid in Mixer. Shift
            + Device opens the rack on Push 2.
          </p>
        </section>
        <section>
          <h3>Keep your take</h3>
          <p>
            Clips save with this project. Export a WAV of a scene or playing clips, or a project file to
            keep all audio. The sequencer stays separate until you copy notes to it.
          </p>
        </section>
      </div>
      <div className="dialog-actions">
        <button className="secondary" onClick={() => s.show('midi')}>
          MIDI devices
        </button>
        <button className="primary" onClick={() => s.show(null)}>
          Got it
        </button>
      </div>
    </Dialog>
  )
}
