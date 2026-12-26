import { EffectsButton, EffectsRack, SendKnob, StripFxButton } from './Effects.tsx'
import { mixerTarget } from '../midi/targets.ts'
import { useLayoutEffect, useRef } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { AudioLines, Drum, Mic, Mountain, Piano, Plus, RotateCcw, Volume2 } from 'lucide-react'
import { studio as s } from '../studio.ts'
import { clamp, db, hasSolo, MAX_TRACKS, SCENES, factory, audible } from '../model.ts'
import type { Layer, Strip, Track } from '../model.ts'
import { Knob, useAnimation, cx } from '../ui/controls.tsx'
import { Meter } from './Display.tsx'
import { colorVar, StripButtons } from './Sequencer.tsx'
import { panText } from './Soundscapes.tsx'

const toFader = (v: number) => Math.sqrt(v / 1.25)
const faderMarks = [1.25, 1, 0.708, 0.501, 0.251, 0.126, 0.032, 0]
function Fader({
  name,
  volume,
  id,
  change,
  reset,
}: {
  name: string
  volume: number
  id?: string
  change: (v: number) => void
  reset: number
}) {
  const drag = useRef<{ y: number; start: number } | null>(null)
  const position = toFader(volume)
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const delta = (drag.current.y - e.clientY) / e.currentTarget.clientHeight
    const raw = clamp(drag.current.start + delta * (e.shiftKey ? 0.25 : 1), 0, 1)
    change(Math.round(1250 * raw * raw) / 1000)
    drag.current = { y: e.clientY, start: raw }
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.focus({ preventScroll: true })
    const rect = e.currentTarget.getBoundingClientRect()
    const inside = !!(e.target as HTMLElement).closest('.fader-grip')
    const point = inside ? position : clamp((rect.bottom - e.clientY) / rect.height, 0, 1)
    drag.current = { y: e.clientY, start: point }
    if (!inside) move(e)
  }
  return (
    <>
      <div className="fader-group">
        <div
          role="slider"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={name + ' fader'}
          aria-valuemin={0}
          aria-valuemax={1.25}
          aria-valuenow={volume}
          aria-valuetext={db(volume)}
          className="fader-slider"
          data-midi-learn={mixerTarget(s, id, 'volume')}
          title={name + ' volume · Double-click to reset'}
          onPointerDown={start}
          onPointerMove={move}
          onLostPointerCapture={() => {
            s.finishEdit()
            drag.current = null
          }}
          onKeyDown={ev => {
            const d =
              ev.key === 'ArrowUp' || ev.key === 'ArrowRight'
                ? 1
                : ev.key === 'ArrowDown' || ev.key === 'ArrowLeft'
                  ? -1
                  : 0
            if (d !== 0) {
              ev.preventDefault()
              change(
                clamp(Math.round((volume + (ev.shiftKey ? 0.001 : 0.01) * d) * 1000) / 1000, 0, 1.25)
              )
            }
            if (ev.key === 'Home') change(0)
            if (ev.key === 'End') change(1.25)
            if (ev.key === 'Enter') change(reset)
          }}
          onDoubleClick={() => change(reset)}
        >
          <div className="fader-rail" />
          <div className="fader-grip" style={{ bottom: position * 100 + '%' }}>
            <i />
          </div>
        </div>
        <div className="fader-scale mono">
          {faderMarks.map(v => (
            <span key={v} style={{ bottom: toFader(v) * 100 + '%' }}>
              {v === 0 ? '−∞' : v > 1 ? '+2' : Math.round(20 * Math.log10(v))}
            </span>
          ))}
        </div>
        <Meter id={id} main={id == null} />
      </div>
      <div className="gain-value mono">{db(volume)}</div>
    </>
  )
}
function StripPanel({ item, solo }: { item: Track | Layer; solo: boolean }) {
  const track = 'kind' in item ? item : null
  const layer = 'enabled' in item ? item : null
  const scene = SCENES.find(x => x.id === item.id)
  const color = track?.color ?? scene?.color ?? '#656da6'
  const name = track?.name ?? layer?.sample?.name ?? scene!.name
  const pair = track?.patch.layer
  const patch = pair?.enabled
    ? s.editingB === track?.id
      ? 'B · ' + pair.b.name
      : 'A · ' + pair.a.name
    : track
      ? ([...factory(track.kind), ...s.library.custom].find(x => x.id === track.preset)?.name ??
        'Custom patch')
      : 'Soundscape'
  function update(values: Partial<Strip>, group?: string) {
    if (track) s.trackEdit(t => Object.assign(t, values), group, item.id)
    else if (layer) s.layerEdit(layer.id, values, group)
  }
  const input = track && s.launcher.usesAudio(track.id)
  const audio =
    track && (!!input || (!track.notes.length && track.clips?.length && track.clips.every(c => c.audio)))
  const Icon = layer
    ? Mountain
    : input
      ? Mic
      : audio
        ? AudioLines
        : track?.kind === 'drums'
          ? Drum
          : Piano
  const editing = s.fxId === item.id
  const strip = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const element = strip.current,
      rail = element?.parentElement
    if (!editing || !element || !rail) return
    const bounds = element.getBoundingClientRect(),
      area = rail.getBoundingClientRect()
    if (bounds.left < area.left) rail.scrollLeft += bounds.left - area.left
    else if (bounds.right > area.right) rail.scrollLeft += bounds.right - area.right
  }, [editing])
  return (
    <section
      ref={strip}
      className={cx('mix-strip', !audible(item, solo) && 'silent', editing && 'editing')}
      style={colorVar(color)}
      aria-label={name + ' channel'}
    >
      <button
        type="button"
        title={'Open ' + name}
        aria-label={'Open ' + name}
        className="channel-title"
        onClick={() => {
          if (track) s.select(track.id)
          s.switchTo(layer ? 'Soundscapes' : audio ? 'Session' : 'Synth')
        }}
      >
        <span>
          <Icon size={16} />
          <b className="truncate">{name}</b>
        </span>
        <small className="truncate">{input ? 'Audio input' : audio ? 'Audio loops' : patch}</small>
      </button>
      <div className="strip-sends">
        <SendKnob channel={item} kind="delay" />
        <div className="pan">
          <Knob
            label={name + ' pan'}
            midiTarget={mixerTarget(s, item.id, 'pan')}
            caption="Pan"
            mode="mini"
            bipolar
            min={-1}
            max={1}
            initial={0}
            step={0.01}
            format={panText}
            value={item.pan}
            change={pan => update({ pan }, 'mixer-pan')}
          />
        </div>
        <SendKnob channel={item} kind="reverb" />
      </div>
      <div className="strip-actions">
        <StripButtons strip={item} name={name} change={key => update({ [key]: !item[key] })} />
        <StripFxButton channel={item} />
      </div>
      <Fader
        name={name}
        volume={item.volume}
        id={item.id}
        reset={layer ? 0.48 : 0.78}
        change={volume => update({ volume }, 'fader')}
      />
    </section>
  )
}
function Output() {
  const ref = useRef<HTMLCanvasElement>(null)
  const buffer = useRef(new Uint8Array(1024))
  const idle = useRef(false)
  useAnimation(() => {
    const canvas = ref.current
    if (!canvas) return
    const meter = s.engine.graph?.spectrum
    const bins = buffer.current
    if (meter) meter.getByteFrequencyData(bins)
    const silent = !bins.some(x => x > 0)
    if (silent && idle.current) return
    idle.current = silent
    const g = canvas.getContext('2d')!
    const { width, height } = canvas
    g.clearRect(0, 0, width, height)
    for (let i = 0; i < 44; i++) {
      const v = bins[Math.floor((i / 44) ** 2.65 * 660)] / 255
      g.fillStyle = '#ff773b'
      const h = 2 + v * (height - 9)
      g.fillRect((i * width) / 44, height - h, width / 44 - 2, h)
    }
  }, 28)
  return (
    <section className="mix-strip mix-master" aria-label="Master channel">
      <div className="channel-title">
        <span>
          <Volume2 size={17} />
          <b>Master</b>
        </span>
        <small>Stereo out</small>
      </div>
      <div className="master-screen">
        <canvas ref={ref} width={282} height={136} aria-label="Master spectrum" role="img" />
      </div>
      <div className="strip-actions">
        <StripFxButton channel={s.p} />
      </div>
      <Fader
        name="Master"
        volume={s.p.master}
        reset={0.78}
        change={volume =>
          s.edit(p => {
            p.master = volume
          }, 'master')
        }
      />
    </section>
  )
}
export function Mixer() {
  const layers = s.p.layers.filter(x => x.enabled)
  const channels = [...s.p.tracks, ...layers]
  const solo = hasSolo(s.p)
  const someMute = channels.some(x => x.muted)
  function reset() {
    s.edit(p => {
      for (const t of [...p.tracks, ...p.layers]) {
        t.muted = false
        t.solo = false
      }
    })
  }
  return (
    <main className={cx('rack working-view mixer', !!s.fxChannel && 'open-rack')}>
      <div className="view-heading">
        <div className="view-name">
          <h1>Mixer</h1>
          <span>
            {channels.length} {channels.length === 1 ? 'channel' : 'channels'}
          </span>
        </div>
        <div className="view-tools">
          <EffectsButton />
          <button className="secondary" disabled={!solo && !someMute} onClick={reset}>
            <RotateCcw size={14} />
            Clear mute &amp; solo
          </button>
          <button
            className="dark-btn"
            disabled={s.p.tracks.length >= MAX_TRACKS}
            onClick={() => s.show('add-track')}
          >
            <Plus size={16} />
            Add track
          </button>
        </div>
      </div>
      <EffectsRack />
      <div className="mix-rack">
        <div className="channel-scroll" style={{ '--count': channels.length } as CSSProperties}>
          {channels.map(item => (
            <StripPanel key={item.id} item={item} solo={solo} />
          ))}
          {channels.length < 3 && (
            <button className="empty-strip" onClick={() => s.show('add-track')}>
              <Plus />
              Add track
            </button>
          )}
        </div>
        <Output />
      </div>
      <div className="view-caption mix-caption">
        <span className="cap-m">M</span> Mute <span className="cap-m">S</span> Solo{' '}
        <i className="divider" />
        <span>Double-click a control to reset</span>
        <button className="push" onClick={() => s.switchTo('Soundscapes')}>
          <Mountain size={15} />
          Manage soundscapes
        </button>
      </div>
    </main>
  )
}
