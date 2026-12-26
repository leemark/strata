import { chordLabel } from '../play/layout.ts'
import { MidiButton, MidiStatus } from './Midi.tsx'
import { MAX_FILE_BYTES, loadOriginals, projectAudio } from '../audio/samples.ts'
import { useRef, useState } from 'react'
import {
  ChevronDown,
  Circle,
  CircleHelp,
  Copy,
  Download,
  Drum,
  FileDown,
  FilePlus2,
  FolderOpen,
  Grid3X3,
  LayoutGrid,
  ListMusic,
  LoaderCircle,
  Metronome,
  Minus,
  Mountain,
  OctagonAlert,
  Pause,
  PenLine,
  Piano,
  Play,
  Plus,
  Redo2,
  Repeat2,
  Save,
  Settings2,
  SlidersVertical,
  Square,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import { studio as s } from '../studio.ts'
import { clamp, formatClock, MAX_TRACKS, noteName, stepTime } from '../model.ts'
import { cx, IconButton, MenuItem, Popup, Range, useAnimation } from '../ui/controls.tsx'
import { duplicateProject, parseSession } from '../files.ts'

export function importProject() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json,.strata,application/json'
  input.onchange = async () => {
    const file = input.files?.[0]
    if (!file) return
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('This project is too large.')
      const data = JSON.parse(await file.text())
      const p = parseSession(data)
      if (projectAudio(p).length) {
        if (!s.engine.unlock()) return
        await loadOriginals(p, data.originals, s.engine.ctx!)
      }
      s.open(duplicateProject(p, p.name))
    } catch (error) {
      s.show(null)
      s.notify(
        error instanceof SyntaxError ? 'Open a valid Strata project file.' : (error as Error).message
      )
    }
  }
  input.click()
}

function ProjectMenu() {
  return (
    <Popup
      label="Project menu"
      tooltip="Project menu"
      className="project-menu"
      panelClass="project-popup"
      trigger={
        <>
          <span>{s.p.name}</span>
          <ChevronDown size={15} strokeWidth={2.3} />
        </>
      }
    >
      {close => (
        <>
          <p className="menu-label">Project</p>
          <MenuItem
            onClick={() => {
              close()
              s.show('new')
            }}
          >
            <FilePlus2 />
            New project
          </MenuItem>
          <MenuItem
            onClick={() => {
              close()
              s.show('projects')
            }}
          >
            <FolderOpen />
            Open project
          </MenuItem>
          <MenuItem
            onClick={() => {
              close()
              s.show('rename')
            }}
          >
            <PenLine />
            Rename
          </MenuItem>
          <MenuItem
            onClick={() => {
              close()
              s.open(duplicateProject(s.p))
            }}
          >
            <Copy />
            Make a copy
          </MenuItem>
          <hr />
          <MenuItem
            shortcut="Ctrl S"
            onClick={() => {
              close()
              s.save(true)
            }}
          >
            <Save />
            Save locally
          </MenuItem>
          <MenuItem
            onClick={() => {
              close()
              importProject()
            }}
          >
            <Upload />
            Import project
          </MenuItem>
          <MenuItem
            onClick={() => {
              close()
              s.show('export')
            }}
          >
            <FileDown />
            Export
          </MenuItem>
        </>
      )}
    </Popup>
  )
}
function Clock() {
  const timer = useRef<HTMLSpanElement>(null)
  useAnimation(() => {
    if (!timer.current) return
    const pos = s.engine.session.enabled ? Math.max(0, s.engine.rawStep()) : s.engine.position()
    const t = formatClock(pos * stepTime(s.p))
    if (timer.current.textContent !== t) timer.current.textContent = t
  }, 30)
  return (
    <button
      type="button"
      className="clock mono"
      aria-label="Return to beginning"
      title="Return to beginning"
      onClick={() => s.engine.seek(0)}
    >
      <span ref={timer}>00:00.00</span>
    </button>
  )
}
function Bpm({ close }: { close: () => void }) {
  const [v, setV] = useState(String(s.p.bpm))
  const taps = useRef<number[]>([])
  function set(n: number) {
    const value = clamp(Math.round(n), 40, 240)
    setV(String(value))
    s.edit(p => {
      p.bpm = value
    }, 'tempo')
  }
  function tap() {
    const now = performance.now()
    const data = taps.current
    if (now - data.at(-1)! > 1700) data.splice(0)
    data.push(now)
    if (data.length > 6) data.shift()
    if (data.length > 1) set((60000 * (data.length - 1)) / (now - data[0]))
  }
  return (
    <>
      <p className="menu-label">Tempo</p>
      <div className="tempo-step">
        <IconButton label="Decrease tempo" onClick={() => set(+v - 1)}>
          <Minus />
        </IconButton>
        <input
          type="number"
          aria-label="Tempo in BPM"
          min="40"
          max="240"
          value={v}
          data-autofocus
          onChange={e => {
            const val = e.target.value
            setV(val)
            if (+val >= 40 && +val <= 240) set(+val)
          }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              set(+v || s.p.bpm)
              close()
            }
          }}
          onBlur={() => set(+v || s.p.bpm)}
          onFocus={e => e.currentTarget.select()}
        />
        <span>BPM</span>
        <IconButton label="Increase tempo" onClick={() => set(+v + 1)}>
          <Plus />
        </IconButton>
      </div>
      <Range label="Project tempo" value={s.p.bpm} change={set} min={40} max={240} step={1} />
      <button type="button" className="secondary block" onClick={tap}>
        Tap tempo
      </button>
    </>
  )
}
function Transport() {
  const e = s.engine
  const { bpm, loop, metronome } = s.p
  const rec = e.recording || s.launcher.busy
  return (
    <div className="transport" role="group" aria-label="Transport">
      <div className="transport-group">
        <IconButton
          data-midi-learn="stop"
          label="Stop and rewind"
          className="transport-btn"
          onClick={() => e.stop()}
        >
          <Square fill="currentColor" strokeWidth={1.2} />
        </IconButton>
        <IconButton
          data-midi-learn="play"
          label={e.playing ? 'Pause (Space)' : e.waiting ? 'Cancel playback' : 'Play (Space)'}
          className={cx('transport-btn', 'play', e.playing && 'is-running')}
          onClick={() => s.launcher.toggle()}
        >
          {e.waiting ? (
            <LoaderCircle className="spin" />
          ) : e.playing ? (
            <Pause fill="currentColor" />
          ) : (
            <Play fill="currentColor" strokeWidth={1.5} />
          )}
        </IconButton>
        <IconButton
          data-midi-learn="record"
          label={
            rec ? 'Finish recording (R)' : s.launcher.inSession ? 'Record clip (R)' : 'Record notes (R)'
          }
          aria-pressed={rec}
          className={cx('transport-btn', 'rec', rec && 'recording')}
          onClick={() => s.launcher.toggleRecord()}
        >
          <Circle fill="currentColor" strokeWidth={1.5} />
        </IconButton>
      </div>
      <div className="transport-info">
        <Clock />
        <i className="divider" />
        <Popup
          label="Change tempo"
          midiTarget="tempo"
          className="tempo-btn"
          align="center"
          panelClass="tempo-popup"
          trigger={
            <>
              <span className="mono">{bpm}</span>
              <small>BPM</small>
            </>
          }
        >
          {close => <Bpm close={close} />}
        </Popup>
      </div>
      <div className="transport-tools">
        <IconButton
          data-midi-learn="metronome"
          label={metronome ? 'Disable metronome' : 'Enable metronome'}
          aria-pressed={metronome}
          className={cx('metronome', metronome && 'on')}
          onClick={() =>
            s.edit(p => {
              p.metronome = !p.metronome
            })
          }
        >
          <Metronome />
        </IconButton>
        <IconButton
          data-midi-learn="loop"
          label={loop ? 'Disable loop' : 'Enable loop'}
          aria-pressed={loop}
          className={cx('loop', loop && 'on')}
          onClick={() =>
            s.edit(p => {
              p.loop = !p.loop
            })
          }
        >
          <Repeat2 />
        </IconButton>
      </div>
    </div>
  )
}
export function Header() {
  return (
    <header className="top-bar">
      <div className="top-inner">
        <div className="identity">
          <div className="brand">
            <img src="./strata.svg" alt="" width="35" height="35" />
            Strata
          </div>
          <i className="divider" />
          <ProjectMenu />
        </div>
        <Transport />
        <div className="primary-actions">
          <IconButton
            label={
              s.storageIssue
                ? 'Browser storage unavailable'
                : s.dirty
                  ? 'Save project'
                  : 'Saved in this browser'
            }
            className={cx('save-btn', s.storageIssue && 'warning')}
            onClick={() => s.save(true)}
          >
            {s.storageIssue ? <OctagonAlert /> : <Save />}
          </IconButton>
          <IconButton className="settings-btn" label="Settings" onClick={() => s.show('settings')}>
            <Settings2 />
          </IconButton>
          <button
            type="button"
            className="dark-btn export-btn"
            onClick={() => s.show('export')}
            aria-label="Export"
          >
            <Download size={17} />
            <span>Export</span>
          </button>
        </div>
      </div>
    </header>
  )
}
const views = [
  { label: 'Synth', target: 'showSynth', Icon: Piano },
  { label: 'Pads', target: 'showPads', Icon: Grid3X3 },
  { label: 'Session', target: 'showSession', Icon: LayoutGrid },
  { label: 'Soundscapes', target: 'showScapes', Icon: Mountain },
  { label: 'Sequencer', target: 'showRoll', Icon: ListMusic },
  { label: 'Mixer', target: 'showMixer', Icon: SlidersVertical },
] as const
export function TrackMenu() {
  return (
    <Popup
      label="Select track"
      panelClass="track-popup"
      align="right"
      className="track-menu"
      trigger={
        <>
          <i className="track-dot" style={{ background: s.track.color }} />
          <span>{s.track.name}</span>
          <ChevronDown size={14} />
        </>
      }
    >
      {close => (
        <>
          <p className="menu-label">Active track</p>
          {s.p.tracks.map(t => (
            <MenuItem
              key={t.id}
              active={t.id === s.selected}
              onClick={() => {
                s.select(t.id)
                close()
              }}
            >
              <i className="track-dot" style={{ background: t.color }} />
              <span className="truncate">{t.name}</span>
              {t.kind === 'drums' && <Drum size={14} />}
            </MenuItem>
          ))}
          <hr />
          <MenuItem
            disabled={s.p.tracks.length >= MAX_TRACKS}
            onClick={() => {
              close()
              s.show('add-track')
            }}
          >
            <Plus />
            Add track
          </MenuItem>
          <MenuItem
            onClick={() => {
              close()
              s.show('rename-track')
            }}
          >
            <PenLine />
            Rename track
          </MenuItem>
          <MenuItem
            disabled={s.p.tracks.length >= MAX_TRACKS}
            onClick={() => {
              close()
              s.duplicateTrack()
            }}
          >
            <Copy />
            Duplicate track
          </MenuItem>
          <MenuItem
            danger
            disabled={s.p.tracks.length === 1}
            onClick={() => {
              close()
              s.deleteTrack()
            }}
          >
            <Trash2 />
            Delete track
          </MenuItem>
        </>
      )}
    </Popup>
  )
}
function sessionIndicator() {
  return s.engine.session.enabled && <i className={cx('session-on', s.launcher.busy && 'recording')} />
}
export function Navigation() {
  return (
    <div className="nav-bar">
      <nav aria-label="Studio views">
        {views.map(({ label, Icon, target }) => (
          <button
            type="button"
            className={cx('view-tab', s.view === label && 'active')}
            key={label}
            data-midi-learn={target}
            aria-current={s.view === label ? 'page' : undefined}
            onClick={() => s.switchTo(label)}
          >
            <Icon />
            {label}
            {label === 'Session' && sessionIndicator()}
            {label === 'Soundscapes' && s.p.layers.some(l => l.enabled) && <i className="scene-on" />}
          </button>
        ))}
      </nav>
      <div className="nav-right">
        <TrackMenu />
        <i className="divider midi-divider" />
        <MidiButton />
        <i className="divider" />
        <IconButton
          label="Undo (Ctrl Z)"
          data-midi-learn="undo"
          onClick={() => s.undo()}
          disabled={!s.canUndo}
        >
          <Undo2 />
        </IconButton>
        <IconButton
          label="Redo (Ctrl Shift Z)"
          data-midi-learn="redo"
          onClick={() => s.redo()}
          disabled={!s.canRedo}
        >
          <Redo2 />
        </IconButton>
        <i className="divider" />
        <IconButton label="Keyboard shortcuts (?)" onClick={() => s.show('shortcuts')}>
          <CircleHelp />
        </IconButton>
      </div>
    </div>
  )
}
function VoiceInfo() {
  const ref = useRef<HTMLSpanElement>(null)
  useAnimation(() => {
    const active = s.engine.sounding(s.selected)
    if (ref.current) {
      const chord = s.track.kind === 'synth' ? chordLabel(Array.from(active)) : ''
      const str = active.size
        ? (chord ? chord + '  ·  ' : '') +
          Array.from(active)
            .sort((a, b) => a - b)
            .map(noteName)
            .slice(0, 6)
            .join('  ')
        : ''
      if (ref.current.textContent !== str) ref.current.textContent = str
    }
  }, 20)
  return <span ref={ref} className="voice-info mono" />
}
export function Footer() {
  const e = s.engine
  const status = s.launcher.busy
    ? 'Recording clip'
    : e.recording
      ? 'Recording · ' + s.track.name
      : e.playing
        ? e.session.enabled
          ? 'Session'
          : 'Playing'
        : e.previewingLayers
          ? 'Previewing pads'
          : e.preview
            ? 'Auditioning layers'
            : e.waiting
              ? 'Loading sounds'
              : e.ctx?.state === 'suspended'
                ? 'Audio suspended'
                : 'Ready'
  return (
    <footer className="footer">
      <div className="audio-status">
        <span className={cx('status-led', (e.recording || s.launcher.busy) && 'red')} />
        {status}
      </div>
      {s.midi.enabled && (
        <>
          <i className="divider" />
          <MidiStatus />
        </>
      )}
      <VoiceInfo />
      <div className="footer-right push">
        <button type="button" onClick={() => s.show('shortcuts')}>
          <kbd>Space</kbd>Play / Pause
        </button>
        <button type="button" onClick={() => s.show('shortcuts')}>
          <kbd>R</kbd>Record
        </button>
        <button type="button" onClick={() => s.show('shortcuts')}>
          <kbd>?</kbd>Shortcuts
        </button>
      </div>
    </footer>
  )
}
export function Toast() {
  const t = s.toast
  if (!t) return null
  return (
    <div role="status" className="toast">
      <span>{t.message}</span>
      {t.action && (
        <button
          type="button"
          onClick={() => {
            t.click?.()
            s.toast = undefined
            s.emit()
          }}
        >
          {t.action}
        </button>
      )}
      <IconButton
        label="Dismiss"
        onClick={() => {
          s.toast = undefined
          s.emit()
        }}
      >
        <X />
      </IconButton>
    </div>
  )
}
