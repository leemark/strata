import { renderMix } from '../effects.ts'
import { SessionHelp } from './Session.tsx'
import { clipAt, sceneName, sceneRows, hasScene, renderClips } from '../session/clips.ts'
import { MidiDialog } from './Midi.tsx'
import { projectBlob } from '../audio/samples.ts'
import { useRef, useState, useEffect } from 'react'
import {
  AudioLines,
  Check,
  ChevronRight,
  Download,
  Drum,
  FileJson,
  FolderOpen,
  Heart,
  Keyboard,
  LoaderCircle,
  Music2,
  Mic,
  Piano,
  Play,
  Plus,
  Save,
  Search,
  Shuffle,
  Square,
  Trash2,
  Upload,
} from 'lucide-react'
import { studio as s } from '../studio.ts'
import { factory, firstLight, formatClock, MAX_TRACKS, newProject, niceFilename } from '../model.ts'
import type { Preset } from '../model.ts'
import { download, loadProject, projectList, removeProject, writeMidi } from '../files.ts'
import { Dialog, cx, IconButton, Switch, WaveIcon } from '../ui/controls.tsx'
import { randomPatch } from './Synth.tsx'
import { FullVisual } from './Display.tsx'
import { importProject } from './Chrome.tsx'

const dismiss = () => s.show(null)
function Cancel() {
  return (
    <button className="secondary" onClick={dismiss} type="button">
      Cancel
    </button>
  )
}

type ExportKind = 'WAV' | 'MIDI' | 'Project'
function ExportDialog() {
  const [format, setFormat] = useState<ExportKind>('WAV')
  const clock = s.engine.session
  const rows = sceneRows.filter(row => hasScene(s.p, row))
  const current = clock.snapshot(s.p)
  const [source, setSource] = useState(
    s.launcher.exportRow !== undefined
      ? String(s.launcher.exportRow)
      : current.size
        ? 'live'
        : s.view === 'Session' && rows.length
          ? String(rows.includes(s.launcher.row) ? s.launcher.row : rows[0])
          : 'roll'
  )
  const chosen = source === 'live' && !current.size ? 'roll' : source
  const clips =
    chosen === 'roll' ? undefined : chosen === 'live' ? current : clock.snapshot(s.p, Number(chosen))
  const bars = clips?.size ? Math.max(...Array.from(clips.values(), v => v.clip.bars)) : s.p.bars
  const span = (bars * 240) / s.p.bpm
  const [rate, setRate] = useState(44100)
  const [cycles, setCycles] = useState(1)
  const [name, setName] = useState(s.p.name)
  const [tail, setTail] = useState(true)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')
  const busy = progress !== null
  const { tracks: active, layers, tail: extra } = renderMix(s.p, clips)
  const ending = tail ? extra : 0
  const noNotes =
    format === 'MIDI' && !!clips && !Array.from(clips.values()).some(c => c.clip.notes.length)
  const empty = format === 'WAV' && (!s.p.master || (!active.length && !layers.length))
  const repeats = [1, 2, 4, 8, 16].filter(n => span * n + ending <= 390)
  const count = Math.min(cycles, repeats.at(-1) ?? 1)
  const duration = span * count + ending
  const extension = { WAV: 'wav', MIDI: 'mid', Project: 'strata.json' }[format]
  const types = [
    { key: 'WAV', Icon: AudioLines, desc: 'Stereo audio' },
    { key: 'MIDI', Icon: Music2, desc: 'Note data' },
    { key: 'Project', Icon: FileJson, desc: 'Editable session' },
  ] as const
  async function exportFile() {
    if (busy) return
    const file = niceFilename(name || s.p.name) + '.' + extension
    setError('')
    try {
      const output = clips && format !== 'Project' ? renderClips(s.p, clips, bars) : s.p
      if (format === 'Project') {
        setProgress(0)
        download(await projectBlob(s.p), file)
      }
      if (format === 'MIDI') download(new Blob([writeMidi(output)], { type: 'audio/midi' }), file)
      if (format === 'WAV') {
        setProgress(0)
        const blob = await s.engine.bounce(output, rate, count, tail, setProgress, clips)
        download(blob, file)
      }
      dismiss()
      s.notify('Downloaded ' + file)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t export this project.')
      setProgress(null)
    }
  }
  return (
    <Dialog
      title="Export project"
      className="export-dialog"
      close={() => {
        if (!busy) dismiss()
      }}
    >
      <div className="dialog-body">
        <div className="export-formats">
          {types.map(({ key, Icon, desc }) => (
            <button
              type="button"
              aria-pressed={format === key}
              disabled={busy}
              key={key}
              className={cx('format-card', format === key && 'chosen')}
              onClick={() => {
                setFormat(key)
                setError('')
              }}
            >
              <Icon />
              <strong>{key}</strong>
              <span>{desc}</span>
            </button>
          ))}
        </div>
        {rows.length > 0 && format !== 'Project' && (
          <label className="field">
            Export source
            <select
              aria-label="Export source"
              value={chosen}
              disabled={busy}
              onChange={ev => {
                setSource(ev.target.value)
                setCycles(1)
                setError('')
              }}
            >
              <option value="roll">Sequencer</option>
              {current.size > 0 && <option value="live">Playing clips</option>}
              {rows.map(row => (
                <option key={row} value={row}>
                  Scene {row + 1} · {sceneName(s.p, row)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          File name
          <div className="file-name">
            <input
              type="text"
              value={name}
              placeholder={s.p.name}
              aria-label="File name"
              disabled={busy}
              maxLength={72}
              onChange={e => setName(e.target.value)}
            />
            <span>.{extension}</span>
          </div>
        </label>
        {format === 'WAV' && (
          <>
            <div className="field-row">
              <label className="field">
                Sample rate
                <select value={rate} onChange={e => setRate(+e.target.value)} disabled={busy}>
                  <option value={44100}>44.1 kHz</option>
                  <option value={48000}>48 kHz</option>
                </select>
              </label>
              <label className="field">
                Length
                <select value={count} onChange={e => setCycles(+e.target.value)} disabled={busy}>
                  {repeats.map(n => (
                    <option key={n} value={n}>
                      {bars * n} {bars * n === 1 ? 'bar' : 'bars'} · {formatClock(span * n).slice(0, 5)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="switch-line">
              <Switch
                label="Include release and effects tail"
                disabled={busy}
                on={tail}
                change={setTail}
              />
            </div>
            {!empty && (
              <p className="fine">
                16-bit stereo WAV · {active.length} {active.length === 1 ? 'track' : 'tracks'} ·{' '}
                {layers.length} {layers.length === 1 ? 'soundscape' : 'soundscapes'} ·{' '}
                {duration.toFixed(1)} s
                {ending > 0 ? ' including ' + ending.toFixed(1) + ' s of release and effects' : ''}
              </p>
            )}
            {empty && (
              <div className="warning-box">
                The mix is silent. Add notes or enable a layer, then check mute, solo and volume.
              </div>
            )}
          </>
        )}
        {noNotes && (
          <p className="warning-box">
            These clips contain only audio. Choose WAV to hear the mix or Project to keep the original
            recordings.
          </p>
        )}
        {format === 'MIDI' && !noNotes && (
          <p className="fine">
            Exports all {s.p.tracks.length} note tracks, velocity, swing and tempo as a standard MIDI
            file. Audio clips and soundscapes are included in WAV and project files.
          </p>
        )}
        {format === 'Project' && (
          <p className="fine">
            Save Session clips, recordings, notes, synth settings, mixer levels and soundscapes. Choose
            Import project in the project menu to open it again.
          </p>
        )}
        {busy && <progress value={progress!} max={1} />}
        {error && (
          <div role="alert" className="warning-box">
            {error}
          </div>
        )}
      </div>
      <div className="dialog-actions">
        {!busy && <Cancel />}
        <button className="primary" disabled={busy || empty || noNotes} onClick={exportFile}>
          {busy ? (
            <>
              <LoaderCircle className="spin" size={16} />
              Rendering {Math.round(progress! * 100)}%
            </>
          ) : (
            <>
              <Download size={16} />
              Download {format === 'Project' ? 'project' : format}
            </>
          )}
        </button>
      </div>
    </Dialog>
  )
}
function PresetDialog() {
  const [requested, setFilter] = useState(s.presetCategory)
  const [query, setQuery] = useState('')
  const list = useRef<HTMLDivElement>(null)
  // A direct link can open a project containing only drum tracks. Let the
  // player listen first and add a synth only when they choose a sound.
  const addSynth = s.track.kind === 'drums' && s.presetCategory === 'Pad'
  const full = addSynth && s.p.tracks.length >= MAX_TRACKS
  const isDrum = s.track.kind === 'drums' && !addSynth
  const kind = isDrum ? 'drums' : 'synth'
  const all = addSynth ? factory('synth') : s.bank
  const categories = ['All', ...new Set(all.map(item => item.category)), 'Favorites']
  const filter = categories.includes(requested) ? requested : 'All'
  const favorite = (p: Preset) => s.library.favorites.includes(p.id)
  const terms = query.trim().toLowerCase().split(/\s+/)
  const options = all.filter(p => {
    if (filter !== 'All' && p.category !== filter && !(filter === 'Favorites' && favorite(p)))
      return false
    const text = [
      p.name,
      p.category,
      p.description,
      p.patch.wave,
      p.patch.texture,
      p.patch.layer?.a.name,
      p.patch.layer?.b.name,
      p.patch.layer?.b.patch.texture,
    ]
      .join(' ')
      .toLowerCase()
    return terms.every(term => text.includes(term))
  })
  if (filter === 'Pad') options.sort((a, b) => Number(!!b.patch.texture) - Number(!!a.patch.texture))
  const preview = s.engine.previewingPreset
  const previewVisible = options.some(p => p.id === preview)
  useEffect(() => {
    if (!previewVisible) s.engine.stopPresetPreview()
  }, [previewVisible])
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0
  }, [filter, query])
  function choose(p: Preset) {
    if (addSynth) return s.addTrack('synth', p)
    s.choosePreset(p)
    if (s.engine.playing) s.engine.stopPresetPreview()
    else if (preview !== p.id) s.engine.previewPreset(p, kind)
  }
  function remove(item: Preset) {
    s.ask({
      title: 'Delete ' + item.name + '?',
      message: 'Existing tracks will keep their sound settings.',
      action: 'Delete preset',
      onConfirm: () => {
        s.removePreset(item.id)
        s.show('presets')
      },
    })
  }
  return (
    <Dialog title={isDrum ? 'Drum kits' : 'Presets'} wide className="preset-dialog">
      <div className="dialog-body">
        <div className="preset-search">
          <Search size={17} />
          <input
            type="search"
            aria-label="Search presets"
            placeholder={isDrum ? 'Search kits' : 'Search sounds or textures'}
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>
        <div className="categories">
          {categories.map(c => (
            <button
              aria-pressed={filter === c}
              type="button"
              key={c}
              className={cx(c === filter && 'chosen')}
              onClick={() => setFilter(c)}
            >
              {c === 'Favorites' && <Heart size={13} />} {c}
            </button>
          ))}
        </div>
        <div className="preset-guide">
          <span>
            {full ? (
              'Preview only. All eight tracks are in use.'
            ) : addSynth ? (
              'Select a name to add a synth track.'
            ) : (
              <>
                <Play size={11} fill="currentColor" aria-hidden="true" /> Preview · Select a name to load
              </>
            )}
          </span>
          <span className="mono" aria-live="polite">
            {options.length} {options.length === 1 ? 'sound' : 'sounds'}
          </span>
        </div>
        <div className="preset-list" ref={list}>
          {options.map(item => {
            const active = !addSynth && s.track.preset === item.id
            const playing = preview === item.id
            const pair = item.patch.layer
            const subtitle = pair
              ? pair.a.name + ' + ' + pair.b.name
              : [item.category, item.description ?? item.patch.texture].filter(Boolean).join(' · ')
            return (
              <div
                key={item.id}
                className={cx('preset-option', active && 'chosen', playing && 'previewing')}
              >
                <button
                  type="button"
                  className="option-preview"
                  aria-label={(playing ? 'Stop preview of ' : 'Preview ') + item.name}
                  title={playing ? 'Stop preview' : 'Preview ' + item.name}
                  aria-pressed={playing}
                  onClick={() =>
                    playing ? s.engine.stopPresetPreview() : s.engine.previewPreset(item, kind)
                  }
                >
                  {playing ? (
                    <Square size={13} fill="currentColor" />
                  ) : (
                    <Play size={14} fill="currentColor" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={full}
                  className="preset-option-name"
                  aria-label={'Load ' + item.name}
                  aria-pressed={active}
                  onClick={() => choose(item)}
                  onDoubleClick={dismiss}
                >
                  <span className="option-text">
                    <b className="truncate">{item.name}</b>
                    <small title={subtitle}>
                      {isDrum ? <Drum size={13} /> : <WaveIcon wave={item.patch.wave} width={14} />}
                      <span className="truncate">{subtitle}</span>
                    </small>
                  </span>
                  {active && <Check className="preset-check" size={16} />}
                </button>
                {item.category === 'Custom' && (
                  <IconButton
                    label={'Delete ' + item.name}
                    className="compact"
                    onClick={() => remove(item)}
                  >
                    <Trash2 />
                  </IconButton>
                )}
                <IconButton
                  className={cx('compact', 'option-favorite', favorite(item) && 'liked')}
                  aria-pressed={favorite(item)}
                  label={'Favorite ' + item.name}
                  onClick={() => s.favorite(item.id)}
                >
                  <Heart fill={favorite(item) ? 'currentColor' : 'none'} />
                </IconButton>
              </div>
            )
          })}
          {!options.length && (
            <p className="no-results">
              {filter === 'Favorites' && !query
                ? 'Use the heart beside a preset to add it here.'
                : 'No matching presets.'}
            </p>
          )}
        </div>
      </div>
      <div className="dialog-actions">
        {!isDrum && !addSynth && (
          <>
            <button
              className="secondary"
              onClick={() => {
                randomPatch()
                if (!s.engine.playing) s.engine.testNote(s.selected, 60)
                dismiss()
              }}
            >
              <Shuffle size={15} />
              Randomize
            </button>
            <button className="secondary" onClick={() => s.show('save-patch')}>
              <Save size={15} />
              Save preset
            </button>
          </>
        )}
        <button className="dark-btn push" onClick={dismiss}>
          Done
        </button>
      </div>
    </Dialog>
  )
}
function TextDialog({
  title,
  label,
  initial,
  max = 50,
  submit,
  action,
}: {
  title: string
  label: string
  initial: string
  max?: number
  submit: (v: string) => void
  action: string
}) {
  const [name, setName] = useState(initial)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])
  return (
    <Dialog title={title}>
      <form
        onSubmit={e => {
          e.preventDefault()
          if (name.trim()) submit(name.trim())
        }}
      >
        <div className="dialog-body">
          <label className="field">
            {label}
            <input
              type="text"
              ref={input}
              value={name}
              onChange={e => setName(e.target.value)}
              maxLength={max}
              required
            />
          </label>
        </div>
        <div className="dialog-actions">
          <Cancel />
          <button className="primary" disabled={!name.trim()} type="submit">
            {action}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
function Projects() {
  const projects = projectList()
  const [error, setError] = useState('')
  function open(key: string) {
    try {
      const p = loadProject(key)
      if (!p) throw new Error()
      s.open(p)
    } catch {
      setError('This project could not be opened. The saved version is unchanged.')
    }
  }
  function remove(id: string, name: string) {
    s.ask({
      title: 'Delete ' + name + '?',
      message:
        'This removes its saved copy from this browser. Download a project file first if you need a backup.',
      action: 'Delete project',
      onConfirm: () => {
        removeProject(id)
        s.show('projects')
      },
    })
  }
  return (
    <Dialog title="Your projects">
      <div className="dialog-body">
        <div className="project-list">
          {projects.map(p => {
            const current = p.id === s.p.id
            return (
              <div key={p.id} className="stored">
                <button className="stored-name" onClick={() => (current ? dismiss() : open(p.id))}>
                  <span className="option-wave">
                    <FolderOpen size={18} />
                  </span>
                  <span className="option-text">
                    <b className="truncate">{p.name}</b>
                    <small>
                      {p.bars} {p.bars === 1 ? 'bar' : 'bars'} · {p.bpm} BPM ·{' '}
                      {new Date(p.saved).toLocaleDateString()}
                    </small>
                  </span>
                </button>
                {current ? (
                  <span className="current-project">Current</span>
                ) : (
                  <IconButton label={'Delete ' + p.name} onClick={() => remove(p.id, p.name)}>
                    <Trash2 />
                  </IconButton>
                )}
              </div>
            )
          })}
        </div>
        {error && (
          <p role="alert" className="warning-box">
            {error}
          </p>
        )}
        <p className="fine">
          Projects autosave in this browser. Export a project file to take your work to another device.
        </p>
      </div>
      <div className="dialog-actions">
        <button className="secondary" onClick={importProject}>
          <Upload size={16} />
          Import project
        </button>
        <button className="dark-btn" onClick={() => s.show('new')}>
          <Plus size={16} />
          New project
        </button>
      </div>
    </Dialog>
  )
}
function AddTrack() {
  return (
    <Dialog title="Add a track">
      <div className="dialog-body">
        <button className="option-row" onClick={() => s.addTrack('synth')}>
          <Piano />
          <span>
            <b>Synthesizer</b>
            <small>Play, record or draw pitched notes.</small>
          </span>
          <ChevronRight />
        </button>
        <button className="option-row" onClick={() => s.addTrack('drums')}>
          <Drum />
          <span>
            <b>Drum kit</b>
            <small>Sequence eight synthesized percussion sounds.</small>
          </span>
          <ChevronRight />
        </button>
        {(s.view === 'Session' || s.view === 'Mixer') && (
          <button
            className="option-row"
            onClick={() => {
              if (s.view !== 'Session') s.switchTo('Session')
              s.addTrack('synth', undefined, true, 'audio')
            }}
          >
            <Mic />
            <span>
              <b>Audio input</b>
              <small>Set up a column for recording a mic or interface.</small>
            </span>
            <ChevronRight />
          </button>
        )}
        <button
          className="option-row"
          onClick={() => {
            dismiss()
            s.switchTo('Soundscapes')
          }}
        >
          <AudioLines />
          <span>
            <b>Soundscape</b>
            <small>Layer a continuous ambient recording.</small>
          </span>
          <ChevronRight />
        </button>
      </div>
    </Dialog>
  )
}
function NewProject() {
  const [name, setName] = useState('')
  const [blank, setBlank] = useState(true)
  function create() {
    const project = blank ? newProject(name.trim() || 'Untitled Project') : firstLight()
    if (name.trim()) project.name = name.trim()
    s.open(project)
    s.switchTo('Synth')
  }
  return (
    <Dialog title="New project">
      <div className="dialog-body">
        <label className="field">
          Project name
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={blank ? 'Untitled Project' : 'First Light'}
            maxLength={50}
            onKeyDown={ev => {
              if (ev.key === 'Enter') create()
            }}
          />
        </label>
        <button
          className={cx('option-row', blank && 'chosen')}
          aria-pressed={blank}
          onClick={() => setBlank(true)}
        >
          <Plus />
          <span>
            <b>Blank project</b>
            <small>One synth track, ready to record.</small>
          </span>
          {blank && <Check />}
        </button>
        <button
          className={cx('option-row', !blank && 'chosen')}
          aria-pressed={!blank}
          onClick={() => setBlank(false)}
        >
          <Play />
          <span>
            <b>First Light</b>
            <small>Four-bar starter with pad, pluck, bass and drums.</small>
          </span>
          {!blank && <Check />}
        </button>
      </div>
      <div className="dialog-actions">
        <Cancel />
        <button className="primary" onClick={create}>
          Create project
        </button>
      </div>
    </Dialog>
  )
}
function Settings() {
  return (
    <Dialog title="Studio settings">
      <div className="dialog-body">
        <div className="settings-section">
          <Switch
            label="Play with the typing keyboard"
            on={s.prefs.computer}
            change={v => s.pref({ computer: v })}
          />
          <Switch
            label="Animate the terrain display"
            on={s.prefs.motion}
            change={v => s.pref({ motion: v })}
          />
        </div>
        <div className="detail-row">
          <span>Keyboard labels</span>
          <select
            aria-label="Keyboard labels"
            value={s.prefs.labels}
            onChange={ev => s.pref({ labels: ev.target.value as typeof s.prefs.labels })}
          >
            <option value="Keys">Computer keys</option>
            <option value="Notes">Note names</option>
            <option value="Off">Hidden</option>
          </select>
        </div>
        <div className="detail-row">
          <span>MIDI input</span>
          <button className="link" onClick={() => s.show('midi')}>
            {s.midi.enabled ? 'Manage' : 'Connect'}
            <ChevronRight size={14} />
          </button>
        </div>
        <div className="detail-row">
          <span>Audio engine</span>
          <span className="mono">
            {s.engine.ctx ? s.engine.ctx.sampleRate / 1000 + ' kHz · ' + s.engine.ctx.state : 'Ready'}
          </span>
        </div>
        <div className="detail-row">
          <span>Autosave</span>
          <span>{s.storageIssue ? 'Unavailable' : s.dirty ? 'Saving…' : 'Local to this browser'}</span>
        </div>
        {s.storageIssue && (
          <div className="warning-box">Export a project file to keep your changes.</div>
        )}
        <button className="option-row" onClick={() => s.show('shortcuts')}>
          <Keyboard />
          <span>
            <b>Keyboard shortcuts</b>
          </span>
          <ChevronRight />
        </button>
      </div>
      <div className="dialog-actions">
        <button
          className="secondary"
          onClick={() => {
            s.midi.panic()
            dismiss()
          }}
        >
          Stop all sounds
        </button>
        <button className="dark-btn" onClick={dismiss}>
          Done
        </button>
      </div>
    </Dialog>
  )
}
function Shortcuts() {
  const rows = [
    ['Play or pause', 'Space'],
    ['MIDI devices', 'M'],
    ['Start or finish MIDI Learn', 'Shift M'],
    ['Stop all sounds', 'Shift Esc'],
    ['Stop and rewind', 'Esc'],
    ['Record notes or a Session clip', 'R'],
    ['Open Session', 'V'],
    ['Open or close channel effects', 'Shift F'],
    ['Move between clip slots', 'Arrow keys'],
    ['Launch a clip or scene', 'Enter / Shift Enter'],
    ['Play white keys', 'A S D F G H J K L ; ’'],
    ['Play black keys', 'W E T Y U O P'],
    ['Drum pads', 'A S D F G H J K'],
    ['Octave down or up', 'Z / X'],
    ['Fine-tune a knob or fader', 'Shift + drag'],
    ['Reset a control', 'Double-click'],
    ['Select several notes', 'Shift + click'],
    ['Move selected notes', 'Arrow keys'],
    ['Delete selected notes', 'Delete'],
    ['Select all notes on a track', 'Ctrl A'],
    ['Duplicate selection', 'Ctrl D'],
    ['Undo or redo', 'Ctrl Z / Ctrl Shift Z'],
    ['Save in this browser', 'Ctrl S'],
    ['Export project', 'Ctrl E'],
    ['Show shortcuts', '?'],
  ]
  return (
    <Dialog title="Keyboard shortcuts" className="shortcuts-dialog">
      <div className="dialog-body">
        <p className="fine">
          Press Record and play the active instrument. Notes snap to sixteenths. Press R again to finish
          recording or Stop to rewind.
        </p>
        <div className="hotkeys">
          {rows.map(([title, keys]) => (
            <div className="detail-row" key={title}>
              <span>{title}</span>
              <kbd>{keys}</kbd>
            </div>
          ))}
        </div>
        <p className="fine">
          On a Mac, use ⌘ in place of Ctrl. Press Enter on a focused control to enter its value.
        </p>
      </div>
    </Dialog>
  )
}
function Confirm() {
  const info = s.confirm!
  return (
    <Dialog title={info.title}>
      <div className="dialog-body">
        <p className="fine">{info.message}</p>
      </div>
      <div className="dialog-actions">
        <Cancel />
        <button
          className="primary"
          onClick={() => {
            dismiss()
            info.onConfirm()
          }}
        >
          {info.action}
        </button>
      </div>
    </Dialog>
  )
}
export function Dialogs() {
  switch (s.dialog) {
    case 'export':
      return <ExportDialog />
    case 'presets':
      return <PresetDialog key={s.presetCategory} />
    case 'new':
      return <NewProject />
    case 'projects':
      return <Projects />
    case 'settings':
      return <Settings />
    case 'midi':
      return <MidiDialog />
    case 'session-help':
      return <SessionHelp />
    case 'clip-name':
    case 'scene-name': {
      const scene = s.dialog === 'scene-name'
      const row = s.launcher.row
      const clip = clipAt(s.track, row)
      return (
        <TextDialog
          title={scene ? 'Rename scene' : 'Rename clip'}
          label={scene ? 'Scene name' : 'Clip name'}
          action="Rename"
          max={32}
          initial={scene ? sceneName(s.p, row) : (clip?.name ?? '')}
          submit={value => {
            if (scene)
              s.edit(p => {
                if (p.sceneNames) p.sceneNames[row] = value
              })
            else
              s.trackEdit(t => {
                const c = clipAt(t, row)
                if (c) c.name = value
              })
            dismiss()
          }}
        />
      )
    }
    case 'shortcuts':
      return <Shortcuts />
    case 'add-track':
      return <AddTrack />
    case 'visual':
      return <FullVisual />
    case 'confirm':
      return <Confirm />
    case 'rename':
      return (
        <TextDialog
          title="Rename project"
          action="Rename"
          label="Project name"
          initial={s.p.name}
          submit={name => {
            s.edit(p => {
              p.name = name
            })
            dismiss()
          }}
        />
      )
    case 'rename-track':
      return (
        <TextDialog
          title="Rename track"
          action="Rename"
          label="Track name"
          initial={s.track.name}
          max={32}
          submit={name => {
            s.trackEdit(t => {
              t.name = name
            })
            dismiss()
          }}
        />
      )
    case 'save-patch':
      return (
        <TextDialog
          title="Save preset"
          action="Save preset"
          label="Preset name"
          initial={(s.track.patch.layer
            ? s.track.patch.layer.a.name + ' + ' + s.track.patch.layer.b.name
            : s.current.name + ' copy'
          ).slice(0, 32)}
          max={32}
          submit={name => s.savePreset(name)}
        />
      )
    default:
      return null
  }
}
