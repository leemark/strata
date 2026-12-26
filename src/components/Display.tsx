import { useEffect, useRef } from 'react'
import {
  Activity,
  AudioLines,
  ChartNoAxesColumnIncreasing,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  LayoutGrid,
  Layers,
  Maximize2,
  Waves,
  X,
} from 'lucide-react'
import { studio as s } from '../studio.ts'
import { PadLayers } from './PadLayers.tsx'
import type { Visualization } from '../studio.ts'
import { clamp, pad2 } from '../model.ts'
import { peak } from '../audio/graph.ts'
import { IconButton, MasterKnob, cx, useAnimation } from '../ui/controls.tsx'

const modes = [
  { name: 'Terrain', Icon: Waves },
  { name: 'Scope', Icon: Activity },
  { name: 'Spectrum', Icon: ChartNoAxesColumnIncreasing },
] as const
const gaussian = (x: number, width: number) => Math.exp(-(x * x) / (width * width))
const sin = Math.sin
const TAU = Math.PI * 2

function drawTerrain(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  amount: number,
  freq: Uint8Array,
  patch: number
) {
  const count = 49
  const n = Math.min(440, Math.ceil(w / 2.3))
  const body = s.tone
  const factor = Math.log2(body.cutoff / 2400)
  const breath = 0.012 * sin(t * 0.73) + 0.012 * sin(t * 0.45)
  const shift = 0.032 * sin(t * 0.42) + 0.017 * factor
  const offset = patch * 0.49
  const swell = Math.min(0.12, body.reverb * 0.00068) + amount * 0.068
  g.globalCompositeOperation = 'lighter'
  const glow = g.createRadialGradient(w * 0.53, h * 0.52, 0, w * 0.53, h * 0.52, w * 0.54)
  glow.addColorStop(0, 'rgba(219,70,10,.072)')
  glow.addColorStop(0.65, 'rgba(224,61,13,.032)')
  glow.addColorStop(1, 'rgba(255,60,9,0)')
  g.fillStyle = glow
  g.fillRect(0, 0, w, h)
  const envelope = new Float32Array(n + 1)
  const signal = new Float32Array(n + 1)
  for (let j = 0; j <= n; j++) {
    const x = j / n
    envelope[j] = (1 - Math.exp(-x * 7.2)) * (1 - Math.exp(-(1.02 - x) * 4.8))
    signal[j] = (freq[Math.floor(2 + x * x * 120)] || 0) / 255
  }
  for (let i = 0; i < count; i++) {
    const z = i / (count - 1)
    const phase = z * TAU
    const ridge = 0.45 + 0.198 * z + 0.023 * sin(t * 0.34 + phase * 0.76 + offset) + shift
    const crest = 0.244 + 0.215 * gaussian(z - 0.22, 0.31) + breath
    const hill = 0.16 + 0.16 * z + 0.036 * sin(phase * 0.85 + offset + t * 0.36)
    const amplitude = (0.78 + 0.21 * sin(phase * 0.58 + 0.8)) * (0.99 + amount * 0.12)
    const rightRidge = 0.812 + 0.114 * z + 0.038 * sin(phase * 0.76 + t * 0.54)
    const dipAmplitude = 0.144 + 0.034 * sin(t * 0.8 + phase)
    const color = gaussian(z - 0.29, 0.21)
    const light = gaussian(z - 0.54, 0.19)
    const contour = gaussian(z - 0.08, 0.13)
    const alpha = 0.33 + color * 0.32 + light * 0.14 + contour * 0.16 - 0.12 * z
    const red = 232 + 22 * light
    const green = 35 + color * 62 + light * 96 + contour * 18
    const blue = 4 + color * 8 + light * 49
    g.lineWidth = (i % 6 === 0 ? 1.25 : 0.86) * clamp(h / 213, 0.95, 1.55)
    g.strokeStyle = 'rgba(' + red + ',' + green + ',' + blue + ',' + alpha + ')'
    g.beginPath()
    for (let j = 0; j <= n; j++) {
      const x = j / n
      const bass = gaussian(x - hill, 0.092 + 0.024 * z) * (0.19 - 0.17 * z)
      const main = gaussian(x - ridge, 0.083 + 0.065 * z) * crest
      const dip = gaussian(x - (ridge - 0.158), 0.102) * dipAmplitude
      const right =
        gaussian(x - rightRidge, 0.07 + 0.048 * z) * (0.09 + 0.214 * (1 - z) + 0.016 * factor)
      const low = gaussian(x - ridge - 0.148, 0.088 + 0.048 * z) * (0.115 + 0.096 * z)
      const ribbon =
        sin((x * 2.66 - z * 0.55) * TAU + offset + t * 0.42) * (0.026 + swell * 0.36) +
        sin(x * 32 + phase * 0.7 + t * 0.55 + offset) * (0.008 + swell * 0.125)
      const fine =
        sin(12 * x - t * 0.38 + phase * 1.2 + offset) * 0.029 +
        sin(41 * x + t * 0.33 + phase * 0.39) * body.resonance * 0.00033
      const pulse = signal[j] * sin(x * 22 + phase + t * 1.8) * 0.053
      const v = (dip + low - bass - main - right) * amplitude + (z - 0.22) * 0.36 + ribbon + fine + pulse
      const y = 0.534 + envelope[j] * v
      if (!j) g.moveTo(x * w, y * h)
      else g.lineTo(x * w, y * h)
    }
    g.stroke()
  }
  g.globalCompositeOperation = 'source-over'
}
function drawOscilloscope(g: CanvasRenderingContext2D, w: number, h: number, values: Float32Array) {
  g.lineWidth = 1.8
  g.shadowColor = '#ff6629'
  g.shadowBlur = 8
  g.strokeStyle = '#ff9251'
  g.beginPath()
  const step = values.length / w
  for (let i = 0; i < w; i++) {
    const y = h * (0.5 + 0.42 * values[Math.floor(step * i)])
    if (i) g.lineTo(i, y)
    else g.moveTo(i, y)
  }
  g.stroke()
  g.shadowBlur = 0
}
function drawSpectrum(g: CanvasRenderingContext2D, w: number, h: number, bins: Uint8Array) {
  const cnt = Math.ceil(w / 7)
  const bars = g.createLinearGradient(0, 0.14 * h, 0, 0.82 * h)
  bars.addColorStop(0, '#ffde9d')
  bars.addColorStop(0.46, '#ff8535')
  bars.addColorStop(1, '#ef4621')
  g.fillStyle = bars
  for (let i = 0; i < cnt; i++) {
    const k = Math.floor((i / cnt) ** 2.5 * (bins.length * 0.64))
    const v = 2 + (bins[k] / 255) * 0.72 * h
    g.fillRect((i * w) / cnt, h * 0.85 - v, w / cnt - 1.65, v)
  }
}
function Terrain({ full = false }: { full?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const bins = useRef(new Uint8Array(1024))
  const values = useRef(new Float32Array(2048))
  const rms = useRef(0)
  const elapsed = useRef(0)
  const prev = useRef(0)
  const cacheKey = useRef('')
  useAnimation(
    time => {
      const canvas = ref.current
      if (!canvas || !canvas.clientWidth) return
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
      const meter = s.engine.graph?.spectrum
      const f = bins.current
      const waveform = values.current
      if (meter) {
        meter.getByteFrequencyData(f)
        meter.getFloatTimeDomainData(waveform)
      } else {
        f.fill(0)
        waveform.fill(0)
      }
      let power = 0
      for (let i = 0; i < waveform.length; i += 8) power += waveform[i] * waveform[i]
      const level = Math.min(1, Math.sqrt(power / 256) * 4.2)
      rms.current = rms.current * 0.76 + level * 0.24
      const mode = s.prefs.visual
      const animating = s.prefs.motion && (mode === 'Terrain' || rms.current > 0.00005)
      const key = [
        mode,
        s.track.preset,
        w,
        h,
        pixelRatio,
        JSON.stringify(s.track.patch),
        s.prefs.motion,
        rms.current > 0.00005,
      ].join(':')
      if (!animating && key === cacheKey.current && rms.current < 0.00005) return
      cacheKey.current = key
      if (prev.current && s.prefs.motion) elapsed.current += Math.min(80, time - prev.current) / 1000
      prev.current = time
      const rw = Math.round(w * pixelRatio),
        rh = Math.round(h * pixelRatio)
      if (canvas.width !== rw || canvas.height !== rh) {
        canvas.width = rw
        canvas.height = rh
      }
      const g = canvas.getContext('2d')!
      g.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      g.clearRect(0, 0, w, h)
      if (mode === 'Terrain') {
        const index = s.bank.findIndex(p => p.id === s.track.preset)
        drawTerrain(g, w, h, elapsed.current, rms.current, f, Math.max(0, index))
      }
      if (mode === 'Scope') drawOscilloscope(g, w, h, waveform)
      if (mode === 'Spectrum') drawSpectrum(g, w, h, f)
    },
    s.prefs.motion ? 30 : 15
  )
  return (
    <canvas
      ref={ref}
      className={cx('terrain', full && 'full')}
      aria-label={s.prefs.visual + ' visualization'}
      role="img"
    />
  )
}

function VisualTools({ full = false }: { full?: boolean }) {
  return (
    <div className="visual-tools">
      {modes.map(({ name, Icon }) => (
        <IconButton
          key={name}
          label={name + ' view'}
          aria-pressed={s.prefs.visual === name}
          className={cx('visual-mode', s.prefs.visual === name && 'selected')}
          onClick={() => s.pref({ visual: name as Visualization })}
        >
          <Icon />
        </IconButton>
      ))}
      <span className="tool-rule" />
      <IconButton
        label={full ? 'Exit expanded view' : 'Expand visualization'}
        onClick={() => s.show(full ? null : 'visual')}
      >
        {full ? <X /> : <Maximize2 />}
      </IconButton>
    </div>
  )
}

export function FullVisual() {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="full-visual"
      onCancel={e => {
        e.preventDefault()
        s.show(null)
      }}
    >
      <div className="display-screen">
        <div className="visual-title">
          <AudioLines />
          {s.p.name}
        </div>
        <Terrain full />
        <VisualTools full />
        <button className="ghost visual-play" onClick={() => s.engine.toggle()}>
          {s.engine.playing ? 'Pause' : 'Play'}
        </button>
      </div>
    </dialog>
  )
}
export function Display() {
  const item = s.current
  const favorite = s.library.favorites.includes(item.id)
  const index = s.bank.findIndex(x => x.id === item.id)
  return (
    <div className="display-shell">
      <div className="display-screen">
        <Terrain />
        <div className="scope-grid" />
        {s.layerSetup || s.track.patch.layer ? (
          <PadLayers />
        ) : (
          <>
            <div className="readout">
              <div className="preset-id mono">
                <span className="preset-light" /> {index < 0 ? '—' : pad2(index + 1).padStart(3, '0')}{' '}
                <b>/</b>
                <button
                  type="button"
                  className="preset-category mono"
                  title={'Browse ' + item.category + ' presets'}
                  aria-label={'Browse ' + item.category + ' presets'}
                  onClick={() => s.show('presets', item.category)}
                >
                  {item.category} <ChevronDown size={12} />
                </button>
              </div>
              <button
                className="patch-name"
                aria-label={item.name}
                aria-description={s.modified ? 'Modified preset' : undefined}
                onClick={() => s.show('presets')}
                title="Browse presets"
              >
                {item.name}
                {s.modified && <sup title="Modified">•</sup>}
              </button>
              <div className="patch-controls">
                <div className="stepper">
                  <IconButton
                    label="Previous preset"
                    data-midi-learn="previous"
                    onClick={() => s.navigatePreset(-1)}
                  >
                    <ChevronLeft />
                  </IconButton>
                  <IconButton
                    label="Next preset"
                    data-midi-learn="next"
                    onClick={() => s.navigatePreset(1)}
                  >
                    <ChevronRight />
                  </IconButton>
                </div>
                <button className="browse-btn" onClick={() => s.show('presets')}>
                  <LayoutGrid />
                  Presets
                </button>
                {s.track.kind === 'synth' && (
                  <button
                    type="button"
                    className="browse-btn open-layers"
                    aria-label="Layers"
                    title="Layer two synth sounds"
                    onClick={() => s.showLayers(true)}
                  >
                    <Layers /> <span>Layers</span>
                  </button>
                )}
                <IconButton
                  label={favorite ? 'Remove from favorites' : 'Add to favorites'}
                  aria-pressed={favorite}
                  onClick={() => s.favorite(item.id)}
                  className={cx('favorite', favorite && 'active')}
                >
                  <Heart fill={favorite ? 'currentColor' : 'none'} />
                </IconButton>
              </div>
            </div>
            <VisualTools />
          </>
        )}
      </div>
    </div>
  )
}

export function Meter({ id, main = false }: { id?: string; main?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const input = useRef(new Float32Array(1024))
  const levels = useRef([0, 0])
  const last = useRef(['', ''])
  useAnimation(() => {
    if (!ref.current) return
    const g = s.engine.graph
    for (let i = 0; i < (main ? 2 : 1); i++) {
      const m = main
        ? g?.meters[i]
        : (g?.channels.get(id!)?.monitor ??
          g?.ambience.get(id as import('../model.ts').LayerId)?.monitor)
      const value = peak(m, input.current)
      // Equal spacing between the faceplate marks at 0, −6, −12, −24 and −48 dBFS.
      const loss = -20 * Math.log10(Math.max(0.0001, value))
      const volume = clamp(
        loss <= 12 ? 1 - loss / 24 : loss <= 24 ? 0.5 - (loss - 12) / 48 : 0.25 - (loss - 24) / 96,
        0,
        1
      )
      levels.current[i] = Math.max(levels.current[i] - 0.041, volume)
      const h = (Math.round(levels.current[i] * 26) / 26) * 100 + '%'
      if (last.current[i] !== h) {
        const el = ref.current.querySelectorAll<HTMLElement>('.meter-fill')[i]
        el?.style.setProperty('height', h)
        last.current[i] = h
      }
    }
  }, 30)
  return (
    <div ref={ref} className={cx('meter', main && 'meter-main')} aria-hidden="true">
      <div className="meter-track">
        <div className="meter-fill" />
      </div>
      {main && (
        <div className="meter-track">
          <div className="meter-fill" />
        </div>
      )}
    </div>
  )
}
export function Master() {
  return (
    <div className="master-panel">
      <div className="master-volume">
        <div className="module-title">Master</div>
        <MasterKnob />
      </div>
      <div className="level-display">
        <div className="meter-labels mono">
          <span>0</span>
          <span>−6</span>
          <span>−12</span>
          <span>−24</span>
          <span>−48</span>
        </div>
        <Meter main />
        <div className="stereo mono">
          <span>L</span>
          <span>R</span>
        </div>
      </div>
    </div>
  )
}
