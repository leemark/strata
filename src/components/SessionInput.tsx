import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Mic, Piano, Square, X, Check, AudioLines, LoaderCircle } from 'lucide-react'
import { ClipInput } from '../audio/input.ts'
import { studio as s } from '../studio.ts'
import { cx, Popup, MenuItem, useAnimation } from '../ui/controls.tsx'
import { clamp, pad2 } from '../model.ts'
import { loopTitle } from '../session/clips.ts'
import type { Take } from '../session/clock.ts'

const l = s.launcher
function InputLevel({ input }: { input: ClipInput }) {
  const led = useRef<HTMLSpanElement>(null)
  useAnimation(() => {
    if (led.current)
      led.current.style.transform =
        'scaleX(' + clamp(1 + Math.log10(Math.max(input.level, 0.001)) / 3, 0, 1) + ')'
  }, 30)
  return (
    <div className="session-level" aria-label="Input level">
      <span ref={led} />
    </div>
  )
}
function InputSettings({ close }: { close: () => void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')
  const check = useRef<ClipInput | undefined>(undefined)
  const list = async () => {
    try {
      const all = await navigator.mediaDevices?.enumerateDevices()
      setDevices(
        all?.filter(d => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default') ?? []
      )
    } catch {
      /* Use the system input if the device list isn't exposed. */
    }
  }
  function stop() {
    check.current?.close()
    check.current = undefined
    setChecking(false)
  }
  useEffect(() => {
    if (l.mic) void list()
    const clear = () => {
      check.current?.close()
      check.current = undefined
    }
    window.addEventListener('pagehide', clear)
    return () => {
      clear()
      window.removeEventListener('pagehide', clear)
    }
  }, [])
  async function test() {
    if (check.current) return stop()
    if (!s.engine.unlock()) return
    const input = new ClipInput(s.engine.ctx!, () => {
      stop()
      setError('Input disconnected.')
    })
    input.channel = l.channel
    check.current = input
    setError('')
    try {
      await input.open(l.device)
      if (check.current !== input) return
      setChecking(true)
      await list()
    } catch {
      if (check.current !== input) return
      stop()
      setError('Check microphone permission and your selected audio device.')
    }
  }
  return (
    <>
      <p className="menu-label">Record from · {s.track.name}</p>
      <MenuItem
        active={!l.mic}
        onClick={() => {
          stop()
          l.mic = false
          s.emit()
          close()
        }}
      >
        <Piano />
        Synth & drums
      </MenuItem>
      <MenuItem
        active={l.mic}
        onClick={() => {
          l.mic = true
          s.emit()
          void list()
        }}
      >
        <Mic />
        Mic or interface
      </MenuItem>
      {l.mic && (
        <div className="session-input-options">
          <label className="field">
            Audio device
            <select
              aria-label="Audio device"
              value={l.device}
              onChange={ev => {
                stop()
                l.device = ev.target.value
                s.emit()
              }}
            >
              <option value="">System default</option>
              {devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || 'Input ' + (i + 1)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Channels
            <select
              aria-label="Audio channels"
              value={l.channel}
              onChange={ev => {
                l.channel = Number(ev.target.value) as -1 | 0 | 1
                if (check.current) check.current.channel = l.channel
                s.emit()
              }}
            >
              <option value="-1">Stereo or mono</option>
              <option value="0">Input 1 · mono</option>
              <option value="1">Input 2 · mono</option>
            </select>
          </label>
          <p className="fine">
            Input is set per track. Wear headphones for the click. Monitoring is off. Choose Check input
            to list devices.
          </p>
          {error && (
            <p className="warning-box" role="alert">
              {error}
            </p>
          )}
          {checking && check.current && <InputLevel input={check.current} />}
          <div className="session-input-buttons">
            <button type="button" className="secondary" onClick={() => void test()}>
              {checking ? <Square size={13} /> : <AudioLines size={15} />}
              {checking ? 'Stop check' : 'Check input'}
            </button>
            <button type="button" className="dark-btn" onClick={close}>
              Done
            </button>
          </div>
        </div>
      )}
    </>
  )
}
export function SourcePicker() {
  return (
    <Popup
      label="Recording source"
      disabled={l.busy}
      className={cx('select', 'source-picker', l.mic && 'mic')}
      align="center"
      panelClass="session-input"
      trigger={
        <>
          {l.mic ? <Mic size={15} /> : <Piano size={15} />}
          <span>{l.mic ? 'Audio in' : 'Notes'}</span>
          <ChevronDown size={13} />
        </>
      }
    >
      {close => <InputSettings key={s.selected} close={close} />}
    </Popup>
  )
}
function PerformanceRow({ take }: { take: Take }) {
  const track = s.p.tracks.find(t => t.id === take.track)!
  const cells = s.play.cells(track).slice(0, 8)
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const release = () => {
      for (const key of s.play.active.keys()) if (key.startsWith('loop-key-')) s.play.up(key, true)
    }
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('blur', release)
      release()
    }
  }, [])
  useAnimation(() => {
    const active = s.engine.sounding(track.id)
    cells.forEach((cell, i) =>
      row.current?.children[i]?.classList.toggle(
        'held',
        cell.pitches.every(n => active.has(n))
      )
    )
  }, 30)
  return (
    <div ref={row} className="session-keys" role="group" aria-label="Play notes into clip">
      {cells.map(cell => (
        <button
          key={cell.index}
          type="button"
          aria-label={'Play ' + cell.label}
          className={cell.root ? 'root' : ''}
          onPointerDown={e => {
            if (e.button !== 0) return
            e.preventDefault()
            e.currentTarget.setPointerCapture(e.pointerId)
            s.play.down('loop-key-' + e.pointerId, track, cell.index)
          }}
          onPointerUp={e => s.play.up('loop-key-' + e.pointerId)}
          onPointerCancel={e => s.play.up('loop-key-' + e.pointerId, true)}
          onLostPointerCapture={e => s.play.up('loop-key-' + e.pointerId, true)}
          onClick={e => {
            if (e.detail === 0) {
              const key = 'loop-key-tap-' + cell.index
              s.play.down(key, track, cell.index)
              window.setTimeout(() => s.play.up(key), 180)
            }
          }}
        >
          {cell.label}
        </button>
      ))}
    </div>
  )
}
export function RecordingStrip({ compact = false }: { compact?: boolean }) {
  const take = l.take
  const status = useRef<HTMLSpanElement>(null)
  const progress = useRef<HTMLDivElement>(null)
  const [armed, setArmed] = useState(false)
  useAnimation(() => {
    if (!take || !status.current || !progress.current) return
    const at = s.engine.rawStep()
    const pos = at - take.start
    const waiting = pos < 0 || !s.engine.playing
    if (waiting !== armed) setArmed(waiting)
    const beats = clamp(Math.ceil(-pos / 4), 1, 99)
    const label = !s.engine.playing
      ? 'Loading sounds'
      : waiting
        ? 'In ' + beats + (beats === 1 ? ' beat' : ' beats')
        : 'Bar ' +
          (Math.floor(pos / 16) + 1) +
          ' / ' +
          take.clip.bars +
          ' · ' +
          pad2(Math.floor((pos % 16) / 4) + 1)
    if (status.current.textContent !== label) status.current.textContent = label
    progress.current.style.transform =
      'scaleX(' + clamp(waiting ? 1 + pos / 16 : pos / (take.end - take.start), 0, 1) + ')'
  }, 30)
  if (!take && !l.opening) return null
  const track = s.p.tracks.find(t => t.id === take?.track)
  return (
    <div className={cx('session-rec', compact && 'compact')}>
      <div className="take-progress" ref={progress} />
      <div className="take-info">
        {l.opening ? <LoaderCircle size={16} className="spin" /> : <i />}
        <div>
          <strong>
            {l.opening
              ? 'Allow audio input'
              : (take?.prior ? 'Overdub' : 'Record') + ' · ' + track?.name}
          </strong>
          <span ref={status} className="mono">
            {take ? loopTitle(take.clip.bars) : 'Waiting for permission'}
          </span>
        </div>
      </div>
      {take &&
        (!take.mic && !compact ? (
          <PerformanceRow take={take} />
        ) : l.input ? (
          <InputLevel input={l.input} />
        ) : null)}
      <div className="take-actions">
        {take && !armed && (
          <button className="dark-btn" onClick={() => l.finish()}>
            <Check size={15} />
            Finish
          </button>
        )}
        <button className="secondary" onClick={() => l.cancel()}>
          <X size={14} />
          Cancel
        </button>
      </div>
    </div>
  )
}
