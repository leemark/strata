import { mixerTarget } from '../midi/targets.ts'
import { useLayoutEffect, useRef, useState, useEffect } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import {
  ChevronDown,
  Copy,
  CopyPlus,
  Drum,
  Eraser,
  Hand,
  Maximize2,
  Minimize2,
  Pencil,
  Piano,
  Plus,
  Repeat2,
  ScanLine,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { studio as s } from '../studio.ts'
import {
  black,
  clamp,
  DRUMS,
  MAX_BARS,
  MAX_NOTES,
  MAX_PITCH,
  MAX_TRACKS,
  MIN_PITCH,
  note,
  noteName,
  pad2,
  steps,
  uid,
} from '../model.ts'
import type { Note, Strip, Track } from '../model.ts'
import { cx, IconButton, MenuItem, Popup, Range, Select, useAnimation } from '../ui/controls.tsx'

export function StripButtons({
  strip,
  name,
  change,
}: {
  strip: Strip & { id: string }
  name: string
  change: (prop: 'muted' | 'solo') => void
}) {
  return (
    <div className="strip-buttons">
      <button
        type="button"
        title={(strip.muted ? 'Unmute ' : 'Mute ') + name}
        aria-label={(strip.muted ? 'Unmute ' : 'Mute ') + name}
        data-midi-learn={mixerTarget(s, strip.id, 'mute')}
        aria-pressed={strip.muted}
        className={cx('physical', strip.muted && 'muted')}
        onClick={() => change('muted')}
      >
        M
      </button>
      <button
        type="button"
        title={(strip.solo ? 'Unsolo ' : 'Solo ') + name}
        aria-label={(strip.solo ? 'Unsolo ' : 'Solo ') + name}
        data-midi-learn={mixerTarget(s, strip.id, 'solo')}
        aria-pressed={strip.solo}
        className={cx('physical', strip.solo && 'solo')}
        onClick={() => change('solo')}
      >
        S
      </button>
    </div>
  )
}
export function colorVar(color: string) {
  return { '--track': color } as CSSProperties
}
function Bars({ close }: { close: () => void }) {
  const [n, setN] = useState(s.p.bars)
  function change() {
    close()
    const bars = clamp(Math.round(n || s.p.bars), 1, MAX_BARS)
    if (s.p.tracks.some(t => t.notes.some(note => note.start + note.length > bars * 16))) {
      s.ask({
        title: 'Shorten the project?',
        message: 'Notes past bar ' + bars + ' will be trimmed. You can restore them with Undo.',
        action: 'Shorten',
        onConfirm: () => s.resize(bars),
      })
    } else s.resize(bars)
  }
  return (
    <>
      <p className="menu-label">Project length</p>
      <div className="length-presets">
        {[1, 2, 4, 8, 16, 32].map(x => (
          <button className={cx('physical', n === x && 'enabled')} onClick={() => setN(x)} key={x}>
            {x}
          </button>
        ))}
      </div>
      <div className="bar-entry">
        <input
          type="number"
          value={n || ''}
          onChange={e => setN(+e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') change()
          }}
          aria-label="Number of bars"
          min="1"
          max="32"
        />
        <span>bars</span>
        <button className="dark-btn" onClick={change}>
          Apply
        </button>
      </div>
      <hr />
      <MenuItem
        disabled={s.p.bars * 2 > MAX_BARS || s.p.tracks.some(t => t.notes.length * 2 > MAX_NOTES)}
        onClick={() => {
          close()
          s.resize(s.p.bars * 2, true)
        }}
      >
        <CopyPlus />
        Double pattern
      </MenuItem>
    </>
  )
}

function LaneNotes({ track, total }: { track: Track; total: number }) {
  const notes = track.notes
  const min = notes.reduce((m, n) => Math.min(m, n.pitch), 108)
  const max = Math.max(min + 9, ...notes.map(n => n.pitch))
  const span = Math.max(10, max - min)
  return (
    <svg className="lane-notes" viewBox="0 0 1000 36" preserveAspectRatio="none" aria-hidden="true">
      {notes.map(n => (
        <rect
          key={n.id}
          x={(n.start * 1000) / total + 1}
          y={3 + ((max - n.pitch) / span) * 26}
          width={Math.max(1, (n.length * 1000) / total - 2)}
          height={3.4}
          rx={1}
          opacity={0.5 + n.velocity * 0.5}
        />
      ))}
    </svg>
  )
}
function Arrangement({ onSeek }: { onSeek: (step: number) => void }) {
  const total = steps(s.p)
  const playLine = useRef<HTMLDivElement>(null)
  useAnimation(() => {
    const pos = (s.engine.position() / total) * 100
    if (playLine.current) playLine.current.style.left = pos + '%'
  }, 40)
  function seek(ev: PointerEvent) {
    const el = ev.currentTarget.getBoundingClientRect()
    const step = clamp(Math.floor(((ev.clientX - el.left) / el.width) * total), 0, total - 1)
    s.engine.seek(step)
    onSeek(step)
  }
  return (
    <section className="arrangement" aria-label="Track overview">
      <div className="arr-strip">
        <div className="arr-ruler">
          <div className="arr-tag">
            <span>Tracks</span>
            <span className="mono">{pad2(s.p.tracks.length)}</span>
          </div>
          <div className="arr-bars" onPointerDown={seek} title="Click to set playback position">
            {Array.from({ length: s.p.bars }, (_, i) => (
              <span key={i}>{i + 1}</span>
            ))}
          </div>
        </div>
        <div className="arr-lanes">
          {s.p.tracks.map((t, i) => (
            <div
              key={t.id}
              className={cx('arr-row', s.selected === t.id && 'selected')}
              style={colorVar(t.color)}
            >
              <div className="arr-track">
                <button
                  className="arr-label"
                  title={'Edit ' + t.name}
                  aria-label={'Edit ' + t.name}
                  onClick={() => s.select(t.id)}
                >
                  <span className="lane-num mono">{pad2(i + 1)}</span>
                  <span className="truncate">{t.name}</span>
                </button>
                <StripButtons
                  strip={t}
                  name={t.name}
                  change={key =>
                    s.trackEdit(
                      track => {
                        track[key] = !track[key]
                      },
                      undefined,
                      t.id
                    )
                  }
                />
              </div>
              <button
                className={cx('arr-clip', t.muted && 'muted')}
                aria-label={'Open ' + t.name + ' in the editor'}
                onClick={() => s.select(t.id)}
                onDoubleClick={ev => {
                  const rect = ev.currentTarget.getBoundingClientRect()
                  onSeek(Math.floor(((ev.clientX - rect.left) * total) / rect.width))
                }}
              >
                <div className="lane-grid" />
                {t.notes.length ? <LaneNotes track={t} total={total} /> : <span>Empty track</span>}
              </button>
            </div>
          ))}
        </div>
        <div className="arr-cursor" aria-hidden="true">
          <div ref={playLine} className="play-line" />
        </div>
      </div>
    </section>
  )
}

type Gesture = {
  mode: 'paint' | 'move' | 'size' | 'erase'
  pointer: number
  x: number
  y: number
  row: number
  step: number
  id: string
  orig: Note[]
  group: string
  seen: Set<string>
}
const pitches = Array.from({ length: MAX_PITCH - MIN_PITCH + 1 }, (_, i) => MAX_PITCH - i)
function PianoRoll({
  focus,
  expand,
  toggleExpand,
}: {
  focus: { step: number } | null
  expand: boolean
  toggleExpand: () => void
}) {
  const track = s.track
  const total = steps(s.p)
  const drums = track.kind === 'drums'
  const rows = drums ? DRUMS.map(d => d.pitch) : pitches
  const [selection, setSelection] = useState<string[]>([])
  const selected = track.notes.filter(n => selection.includes(n.id))
  const [zoom, setZoom] = useState(1)
  const [erase, setErase] = useState(false)
  const [pan, setPan] = useState(false)
  const [snap, setSnap] = useState(1)
  const [velocity, setVelocity] = useState(80)
  const [viewport, setViewport] = useState({ width: 1024, height: 300 })
  const keyWidth = drums ? 98 : 56
  const keyHeight = drums ? Math.max(28, (viewport.height - 25) / 8) : 20
  const colWidth = Math.max(17, (viewport.width - keyWidth) / total) * zoom
  const gridWidth = colWidth * total
  const gridHeight = rows.length * keyHeight
  const pane = useRef<HTMLDivElement>(null)
  const play = useRef<HTMLDivElement>(null)
  const drag = useRef<Gesture | null>(null)
  const endDrag = () => {
    drag.current = null
    s.finishEdit()
  }
  useLayoutEffect(() => {
    const box = pane.current!
    const update = () => setViewport({ width: box.clientWidth, height: box.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])
  function centerNotes() {
    const box = pane.current
    if (!box) return
    if (drums) {
      box.scrollTop = 0
      return
    }
    const avg = track.notes.length
      ? track.notes.reduce((sum, n) => sum + n.pitch, 0) / track.notes.length
      : 60
    box.scrollTop = (MAX_PITCH - avg + 0.5) * keyHeight - (box.clientHeight - 25) / 2
  }
  useLayoutEffect(() => {
    centerNotes()
  }, [track.id, expand])
  useEffect(() => {
    if (focus && pane.current) pane.current.scrollLeft = focus.step * colWidth - 25
  }, [focus])
  const lastStep = useRef(-1)
  useAnimation(() => {
    const step = s.engine.position()
    if (play.current) play.current.style.left = step * colWidth + 'px'
    const p = pane.current
    if (s.engine.playing && p && Math.floor(step) !== lastStep.current) {
      const px = step * colWidth
      if (px > p.scrollLeft + p.clientWidth - keyWidth - 3 || px < p.scrollLeft) p.scrollLeft = px
      lastStep.current = Math.floor(step)
    }
  }, 40)

  function remove(ids: string[], group?: string) {
    s.trackEdit(t => {
      t.notes = t.notes.filter(n => !ids.includes(n.id))
    }, group)
    setSelection(prev => prev.filter(id => !ids.includes(id)))
  }
  function changeVelocity(v: number) {
    setVelocity(v)
    if (selected.length)
      s.trackEdit(t => {
        for (const n of t.notes) if (selection.includes(n.id)) n.velocity = v / 100
      }, 'velocity')
  }
  function duplicate() {
    if (!selected.length || track.notes.length + selected.length > MAX_NOTES) return
    const start = Math.min(...selected.map(n => n.start))
    const end = Math.max(...selected.map(n => n.start + n.length))
    if (end + (end - start) > total) {
      s.notify('No space after this selection. Increase the project length.')
      return
    }
    const added = selected.map(n => ({ ...n, id: uid(), start: n.start + end - start }))
    s.trackEdit(t => t.notes.push(...added))
    setSelection(added.map(n => n.id))
  }
  useEffect(() => {
    function handle(ev: KeyboardEvent) {
      if (
        s.dialog ||
        ev.defaultPrevented ||
        (ev.target as HTMLElement)?.matches('input,textarea,select') ||
        document.querySelector('.popup')
      )
        return
      const cmd = ev.ctrlKey || ev.metaKey
      if (cmd && ev.code === 'KeyA') {
        ev.preventDefault()
        setSelection(track.notes.map(n => n.id))
        return
      }
      if (!selected.length) return
      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        ev.preventDefault()
        remove(selection)
      }
      if (cmd && ev.code === 'KeyD') {
        ev.preventDefault()
        duplicate()
      }
      if (ev.key.startsWith('Arrow') && !(ev.target as HTMLElement)?.closest('button:focus-visible')) {
        const d = ev.key === 'ArrowLeft' ? -snap : ev.key === 'ArrowRight' ? snap : 0
        const r = ev.key === 'ArrowUp' ? -1 : ev.key === 'ArrowDown' ? 1 : 0
        ev.preventDefault()
        if (
          selected.some(
            n =>
              n.start + d < 0 ||
              n.start + n.length + d > total ||
              !rows.includes(rows[rows.indexOf(n.pitch) + r])
          )
        )
          return
        s.trackEdit(
          t =>
            t.notes.forEach(n => {
              if (selection.includes(n.id)) {
                n.start += d
                n.pitch = rows[rows.indexOf(n.pitch) + r]
              }
            }),
          'move-selection'
        )
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  function hit(ev: PointerEvent<HTMLDivElement>) {
    const rect = ev.currentTarget.getBoundingClientRect()
    const px = ev.clientX - rect.left
    const py = ev.clientY - rect.top
    const index = clamp(Math.floor(py / keyHeight), 0, rows.length - 1)
    const raw = clamp(Math.floor(px / colWidth), 0, total - 1)
    return { index, raw, step: Math.floor(raw / snap) * snap, px, py }
  }
  function start(ev: PointerEvent<HTMLDivElement>) {
    if (ev.button === 1 || drag.current || pan) return
    const { index, step, px, py } = hit(ev)
    const pitch = rows[index]
    const id = (ev.target as HTMLElement).closest<HTMLElement>('[data-event]')?.dataset.event
    const target = track.notes.find(n => n.id === id)
    if ((ev.metaKey || ev.ctrlKey || ev.shiftKey) && target) {
      setSelection(prev =>
        prev.includes(target.id) ? prev.filter(k => k !== target.id) : [...prev, target.id]
      )
      return
    }
    ev.preventDefault()
    ev.currentTarget.setPointerCapture(ev.pointerId)
    const data: Gesture = {
      mode: 'paint',
      pointer: ev.pointerId,
      x: px,
      y: py,
      row: index,
      step,
      id: target?.id ?? uid(),
      orig: [],
      group: uid(),
      seen: new Set(),
    }
    if (erase || ev.button === 2 || ev.altKey) {
      data.mode = 'erase'
      if (target) {
        remove([target.id], data.group)
        data.seen.add(target.id)
      }
    } else if (target) {
      data.mode =
        !drums &&
        (target.start + target.length) * colWidth - px <= Math.min(9, colWidth * target.length * 0.35)
          ? 'size'
          : 'move'
      if (drums) {
        remove([target.id])
        return
      }
      if (!selection.includes(target.id)) {
        setSelection([target.id])
        data.orig = [target]
      } else data.orig = selected
      setVelocity(Math.round(target.velocity * 100))
      if (!s.engine.playing) s.engine.testNote(track.id, target.pitch, target.velocity)
    } else {
      if (track.notes.length >= MAX_NOTES) {
        s.notify('This track is full.')
        return
      }
      const event = note(pitch, step, drums ? 1 : snap, velocity / 100)
      data.id = event.id
      data.orig = [event]
      s.trackEdit(t => t.notes.push(event), data.group)
      if (!s.engine.playing) s.engine.testNote(track.id, pitch, event.velocity)
      setSelection([event.id])
    }
    drag.current = data
  }
  function move(ev: PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.pointer !== ev.pointerId) return
    const { index, raw, px, py, step } = hit(ev)
    if (d.mode === 'erase') {
      const id = track.notes.find(
        n => n.pitch === rows[index] && n.start <= raw && n.start + n.length > raw
      )?.id
      if (id && !d.seen.has(id)) {
        remove([id], d.group)
        d.seen.add(id)
      }
      return
    }
    if (d.mode === 'paint' && drums) {
      if (
        !track.notes.some(n => n.start === step && n.pitch === rows[index]) &&
        !d.seen.has(step + '-' + index) &&
        track.notes.length < MAX_NOTES
      ) {
        d.seen.add(step + '-' + index)
        s.trackEdit(t => t.notes.push(note(rows[index], step, 1, velocity / 100)), d.group)
      }
      return
    }
    if (d.mode === 'paint') {
      const length = clamp(Math.ceil((raw + 1 - d.step) / snap) * snap, snap, total - d.step)
      s.trackEdit(t => {
        const n = t.notes.find(n => n.id === d.id)
        if (n) n.length = length
      }, d.group)
      return
    }
    const dx = Math.round((px - d.x) / (colWidth * snap)) * snap
    const dy = Math.round((py - d.y) / keyHeight)
    const minRow = Math.min(...d.orig.map(n => rows.indexOf(n.pitch)))
    const maxRow = Math.max(...d.orig.map(n => rows.indexOf(n.pitch)))
    const dyBound = clamp(dy, -minRow, rows.length - 1 - maxRow)
    const min = Math.min(...d.orig.map(n => n.start))
    const max = Math.max(...d.orig.map(n => n.start + n.length))
    const dxBound = clamp(dx, -min, total - max)
    const originals = new Map(d.orig.map(n => [n.id, n]))
    s.trackEdit(t => {
      for (const n of t.notes) {
        const origin = originals.get(n.id)
        if (!origin) continue
        if (d.mode === 'size') n.length = clamp(origin.length + dx, 1, total - origin.start)
        if (d.mode === 'move') {
          n.start = origin.start + dxBound
          n.pitch = rows[rows.indexOf(origin.pitch) + dyBound]
        }
      }
    }, d.group)
  }

  function clear() {
    if (!track.notes.length) return
    s.trackEdit(t => {
      t.notes = []
    })
    setSelection([])
    s.notify('Cleared ' + track.name, 'Undo', () => s.undo())
  }
  const currentVelocity = selected.length
    ? Math.round(selected.reduce((n, a) => n + a.velocity * 100, 0) / selected.length)
    : velocity
  const velLabel = selected.length ? 'Note velocity' : 'New note velocity'
  return (
    <section
      aria-label="Note editor"
      className={cx('editor', drums && 'drum-editor')}
      style={colorVar(track.color)}
    >
      <div className="editor-tools">
        <div className="editor-title">
          <i className="track-dot" style={{ background: track.color }} />
          <b className="truncate">{track.name}</b>
          <span>{drums ? 'Drum grid' : 'Piano roll'}</span>
        </div>
        <div className="tool-set">
          <IconButton
            label="Draw or move notes"
            aria-pressed={!erase && !pan}
            className={cx('compact', !erase && !pan && 'selected-tool')}
            onClick={() => {
              setErase(false)
              setPan(false)
            }}
          >
            <Pencil />
          </IconButton>
          <IconButton
            label="Erase notes"
            aria-pressed={erase}
            className={cx('compact', erase && 'selected-tool')}
            onClick={() => {
              setErase(true)
              setPan(false)
            }}
          >
            <Eraser />
          </IconButton>
          <IconButton
            label="Pan the grid"
            aria-pressed={pan}
            className={cx('compact', pan && 'selected-tool')}
            onClick={() => {
              setPan(!pan)
              setErase(false)
            }}
          >
            <Hand />
          </IconButton>
          <IconButton
            label="Duplicate selection"
            className="compact"
            disabled={!selected.length}
            onClick={duplicate}
          >
            <Copy />
          </IconButton>
          <IconButton
            label={selected.length ? 'Delete selection' : 'Clear track'}
            className="compact"
            disabled={!track.notes.length}
            onClick={() => (selected.length ? remove(selection) : clear())}
          >
            <Trash2 />
          </IconButton>
        </div>
        <i className="divider" />
        <div className="tool-set snap-tool">
          <span>Snap</span>
          <Select
            label="Grid snap"
            options={[1, 2, 4]}
            value={snap}
            format={x => '1/' + 16 / x}
            onChange={setSnap}
            className="panel-select"
          />
        </div>
        <div className="velocity">
          <span>Velocity</span>
          <Range
            label={velLabel}
            value={currentVelocity}
            min={1}
            max={100}
            step={1}
            change={changeVelocity}
          />
          <span className="mono">{currentVelocity}</span>
        </div>
        <i className="divider" />
        <div className="tool-set zoom-set">
          <IconButton
            className="compact"
            label="Zoom out"
            disabled={zoom <= 0.75}
            onClick={() => setZoom(z => Math.max(0.75, z - 0.25))}
          >
            <ZoomOut />
          </IconButton>
          <IconButton
            className="compact"
            label="Zoom in"
            disabled={zoom >= 3}
            onClick={() => setZoom(z => Math.min(3, z + 0.25))}
          >
            <ZoomIn />
          </IconButton>
          <IconButton className="compact" label="Center on notes" onClick={centerNotes}>
            <ScanLine />
          </IconButton>
          <IconButton
            className="compact"
            label={expand ? 'Show tracks' : 'Expand editor'}
            onClick={toggleExpand}
          >
            {expand ? <Minimize2 /> : <Maximize2 />}
          </IconButton>
        </div>
      </div>
      <div
        className="roll-window"
        ref={pane}
        style={
          {
            '--kw': keyWidth + 'px',
            '--col': colWidth + 'px',
            '--rh': keyHeight + 'px',
          } as CSSProperties
        }
      >
        <div className="roll-content" style={{ width: keyWidth + gridWidth }}>
          <div className="roll-ruler">
            <span className="ruler-icon">{drums ? <Drum size={15} /> : <Piano size={15} />}</span>
            <div
              className="roll-beats"
              onPointerDown={ev =>
                s.engine.seek(
                  clamp(
                    Math.floor((ev.clientX - ev.currentTarget.getBoundingClientRect().left) / colWidth),
                    0,
                    total - 1
                  )
                )
              }
            >
              {Array.from({ length: total / 4 }, (_, i) => (
                <span key={i} className={cx('mono', i % 4 === 0 && 'major-beat')}>
                  {i % 4 === 0 ? 1 + i / 4 : Math.floor(i / 4 + 1) + '.' + ((i % 4) + 1)}
                </span>
              ))}
            </div>
          </div>
          <div className="roll-main" style={{ height: gridHeight }}>
            <div className="roll-keys">
              {rows.map((pitch, i) => (
                <button
                  type="button"
                  key={pitch}
                  aria-label={'Preview ' + (drums ? DRUMS[i].name : noteName(pitch))}
                  className={cx(
                    'roll-key',
                    !drums && black(pitch) && 'sharp',
                    !drums && pitch % 12 === 0 && 'root'
                  )}
                  onClick={() => s.engine.testNote(track.id, pitch)}
                >
                  {drums ? DRUMS[i].name : noteName(pitch)}
                </button>
              ))}
            </div>
            <div
              className={cx('grid-layer', erase && 'erase', pan && 'panning')}
              onPointerDown={ev => {
                if (pan && ev.pointerType === 'mouse') {
                  ev.currentTarget.setPointerCapture(ev.pointerId)
                  return
                }
                start(ev)
              }}
              onPointerMove={ev => {
                if (
                  pan &&
                  ev.pointerType === 'mouse' &&
                  ev.currentTarget.hasPointerCapture(ev.pointerId)
                ) {
                  pane.current?.scrollBy(-ev.movementX, -ev.movementY)
                  return
                }
                move(ev)
              }}
              onLostPointerCapture={endDrag}
              onPointerCancel={endDrag}
              onPointerUp={endDrag}
              onContextMenu={ev => ev.preventDefault()}
              onDoubleClick={ev => {
                if (pan || drums) return
                const id = (ev.target as HTMLElement).closest<HTMLElement>('[data-event]')?.dataset.event
                if (id) remove([id])
              }}
              style={{ width: gridWidth }}
            >
              <div className="key-rows">
                {rows.map(pitch => (
                  <div
                    key={pitch}
                    className={cx(!drums && black(pitch) && 'sharp', pitch % 12 === 0 && 'root')}
                  />
                ))}
              </div>
              <div className="grid-lines" />
              {track.notes.map(n => {
                const i = rows.indexOf(n.pitch)
                const name = drums ? DRUMS[i]?.name : noteName(n.pitch)
                return (
                  <div
                    key={n.id}
                    data-event={n.id}
                    className={cx('event', selection.includes(n.id) && 'selected-event')}
                    title={name + ' · ' + Math.round(n.velocity * 100) + '%'}
                    style={{
                      top: i * keyHeight + 1.3,
                      left: n.start * colWidth + 1,
                      width: colWidth * n.length - 2,
                      height: keyHeight - 2.6,
                      opacity: 0.6 + 0.4 * n.velocity,
                    }}
                  >
                    {!drums && colWidth * n.length > 46 && <span>{name}</span>}
                    {!drums && <i className="resize-grip" />}
                  </div>
                )
              })}
              <div className="play-line" ref={play} />
            </div>
          </div>
        </div>
      </div>
      <div className="editor-help">
        <span>{selected.length ? selected.length + ' selected' : track.notes.length + ' notes'}</span>
        {selected.length > 0 && <button onClick={() => setSelection([])}>Deselect</button>}
        <span className="push">
          {pan
            ? 'Drag to pan the grid.'
            : erase
              ? 'Drag over notes to erase them.'
              : drums
                ? 'Drag to add hits. Use the eraser to remove them.'
                : 'Drag to draw or move · Drag a right edge to resize · Right-click to erase'}
        </span>
      </div>
    </section>
  )
}

export function Sequencer() {
  const [expand, setExpand] = useState(false)
  const [focus, setFocus] = useState<{ step: number } | null>(null)
  return (
    <main className="rack working-view sequencer" style={{ '--bars': s.p.bars } as CSSProperties}>
      <div className="view-heading">
        <div className="view-name">
          <h1>Sequencer</h1>
          <span>4 / 4 time</span>
        </div>
        <div className="view-tools">
          <Popup
            label="Swing"
            midiTarget="swing"
            className="secondary"
            align="right"
            panelClass="swing-popup"
            trigger={
              <>
                Swing <span className="mono">{s.p.swing}%</span>
                <ChevronDown size={14} />
              </>
            }
          >
            {() => (
              <>
                <p className="menu-label">16th note swing</p>
                <Range
                  label="Swing amount"
                  min={0}
                  max={65}
                  value={s.p.swing}
                  change={v =>
                    s.edit(p => {
                      p.swing = v
                    }, 'swing')
                  }
                  step={1}
                  initial={0}
                />
                <span className="mono">{s.p.swing}%</span>
              </>
            )}
          </Popup>
          <Popup
            label="Project length"
            className="secondary"
            align="right"
            panelClass="bar-popup"
            trigger={
              <>
                <Repeat2 size={15} />
                {s.p.bars} {s.p.bars === 1 ? 'bar' : 'bars'}
                <ChevronDown size={14} />
              </>
            }
          >
            {close => <Bars close={close} />}
          </Popup>
          <button
            className="dark-btn"
            onClick={() => s.show('add-track')}
            disabled={s.p.tracks.length >= MAX_TRACKS}
          >
            <Plus size={16} />
            Add track
          </button>
        </div>
      </div>
      {!expand && <Arrangement onSeek={step => setFocus({ step })} />}
      <PianoRoll
        key={s.selected}
        focus={focus}
        expand={expand}
        toggleExpand={() => setExpand(!expand)}
      />
    </main>
  )
}
