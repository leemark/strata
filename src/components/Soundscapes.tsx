import { mixerTarget } from '../midi/targets.ts'
import { useState, useRef } from 'react'
import { SampleEditor, SampleWave } from './SampleEditor.tsx'
import type { SampleTarget } from './SampleEditor.tsx'
import { MAX_FILES, userFiles } from '../audio/samples.ts'
import {
  ChevronDown,
  Headphones,
  Layers,
  LoaderCircle,
  Upload,
  Scissors,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Square,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { studio as s } from '../studio.ts'
import { db, hz, newLayer, SCENES } from '../model.ts'
import type { Layer, SceneId } from '../model.ts'
import { cx, IconButton, MenuItem, Popup, Range } from '../ui/controls.tsx'
import { Landscape } from './Landscape.tsx'

const mixes: { name: string; layers: Partial<Record<SceneId, number>> }[] = [
  { name: 'Coastal fog', layers: { wind: 0.28, ocean: 0.68, rain: 0.28 } },
  { name: 'Woodland retreat', layers: { forest: 0.51, fire: 0.45, wind: 0.15 } },
  { name: 'Midnight cabin', layers: { rain: 0.56, fire: 0.46, night: 0.2 } },
  { name: 'After sunset', layers: { ocean: 0.34, night: 0.46 } },
]
function setMix(layers: Partial<Record<SceneId, number>>) {
  s.edit(p => {
    p.layers = [
      ...SCENES.map(({ id }) => ({
        ...newLayer(id),
        effects: p.layers.find(item => item.id === id)?.effects,
        enabled: !!layers[id],
        volume: layers[id] ?? 0.48,
      })),
      ...p.layers.filter(l => l.sample).map(l => ({ ...l, enabled: false, solo: false })),
    ]
  })
  if (!s.engine.playing) s.engine.audition(Object.keys(layers).length > 0)
}
export const panText = (v: number) =>
  Math.abs(v) < 0.005 ? 'C' : (v > 0 ? 'R ' : 'L ') + Math.round(Math.abs(v) * 100)
function LayerControls({ layer, close }: { layer: Layer; close: () => void }) {
  const id = layer.id
  const name = layer.sample?.name ?? SCENES.find(x => x.id === id)!.name
  return (
    <>
      <div className="layer-options-head">
        <strong>{name}</strong>
        <IconButton className="compact" label="Close layer controls" onClick={close}>
          <X />
        </IconButton>
      </div>
      <label>
        Pan<span className="mono">{panText(layer.pan)}</span>
      </label>
      <Range
        label={name + ' pan'}
        midiTarget={mixerTarget(s, id, 'pan')}
        min={-1}
        max={1}
        step={0.01}
        initial={0}
        value={layer.pan}
        change={pan => s.layerEdit(id, { pan }, 'pan')}
      />
      <label>
        Low pass<span className="mono">{hz(layer.tone)}</span>
      </label>
      <Range
        label={name + ' cutoff'}
        min={100}
        max={20000}
        log
        step={1}
        initial={16000}
        value={layer.tone}
        change={tone => s.layerEdit(id, { tone }, 'tone')}
      />
      <label>
        Speed<span className="mono">{layer.rate.toFixed(2)}×</span>
      </label>
      <Range
        label={name + ' playback rate'}
        min={0.5}
        max={1.5}
        step={0.01}
        initial={1}
        value={layer.rate}
        change={rate => s.layerEdit(id, { rate }, 'rate')}
      />
      {layer.enabled && (
        <button
          className="secondary block layer-fx"
          onClick={() => {
            close()
            s.switchTo('Mixer')
            s.inspectFx(id)
          }}
        >
          <SlidersHorizontal size={14} />
          Edit effects in Mixer
        </button>
      )}
      <button
        className="secondary block"
        onClick={() => s.layerEdit(id, { rate: 1, tone: 16000, pan: 0 })}
      >
        <RotateCcw size={14} />
        Reset controls
      </button>
    </>
  )
}
function LayerCard({ layer, edit }: { layer: Layer; edit: () => void }) {
  const { id, enabled, volume, muted } = layer
  const name = layer.sample?.name ?? SCENES.find(l => l.id === id)!.name
  const loading = s.engine.loading.has(id)
  return (
    <article className={cx('layer-card', enabled && 'enabled', muted && 'muted')}>
      <button
        className="scene-art"
        data-midi-learn={mixerTarget(s, id, 'toggle')}
        onClick={() => s.toggleLayer(id)}
        aria-label={(enabled ? 'Disable ' : 'Enable ') + name}
        aria-pressed={enabled}
      >
        {layer.sample ? (
          <div className="custom-sound">
            <SampleWave sample={layer.sample} />
          </div>
        ) : (
          <Landscape id={id as SceneId} />
        )}
        <span className="art-shade" />
        <span className="art-name truncate">{name}</span>
        <span className="scene-toggle">
          {loading ? (
            <LoaderCircle className="spin" size={17} />
          ) : (
            <span className={cx('switch-btn', enabled && 'on')}>
              <span className="switch">
                <i />
              </span>
            </span>
          )}
        </span>
      </button>
      <div className="layer-mix">
        <IconButton
          label={(muted ? 'Unmute ' : 'Mute ') + name}
          data-midi-learn={mixerTarget(s, id, 'mute')}
          className={cx('compact', muted && 'muted-icon')}
          onClick={() => s.layerEdit(id, { muted: !muted })}
        >
          {muted || volume === 0 ? <VolumeX /> : volume > 0.65 ? <Volume2 /> : <Volume1 />}
        </IconButton>
        <Range
          label={name + ' volume'}
          midiTarget={mixerTarget(s, id, 'volume')}
          min={0}
          max={1.25}
          step={0.01}
          initial={0.48}
          value={volume}
          format={db}
          change={volume => s.layerEdit(id, { volume, muted: false }, 'volume')}
        />
        <span className="mono">{muted ? 'Muted' : db(volume)}</span>
        <i className="divider" />
        {layer.sample && (
          <IconButton label={'Edit ' + name} className="compact" onClick={edit}>
            <Scissors />
          </IconButton>
        )}
        <Popup
          label={name + ' controls'}
          className="icon-button compact"
          panelClass="layer-options"
          align="right"
          trigger={<Settings2 />}
        >
          {close => <LayerControls layer={layer} close={close} />}
        </Popup>
      </div>
    </article>
  )
}
export function Soundscapes() {
  const [target, setTarget] = useState<SampleTarget | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const custom = userFiles(s.p)
  const resumePreview = useRef(false)
  function startEdit(next: SampleTarget) {
    resumePreview.current = s.engine.preview
    if (s.engine.preview) s.engine.audition(false)
    setTarget(next)
    s.show('sample')
  }
  const n = s.p.layers.filter(l => l.enabled).length
  const e = s.engine
  return (
    <main
      className="rack working-view soundscapes"
      onDragOver={ev => ev.preventDefault()}
      onDrop={ev => {
        ev.preventDefault()
        const file = ev.dataTransfer.files[0]
        if (file) startEdit({ file })
      }}
    >
      <input
        type="file"
        ref={input}
        hidden
        accept="audio/*,.flac,.ogg,.m4a"
        aria-label="Audio file"
        onChange={e => {
          const file = e.target.files?.[0]
          if (file) startEdit({ file })
          e.target.value = ''
        }}
      />
      <div className="view-heading">
        <div className="view-name">
          <h1>Soundscapes</h1>
          <span>
            {n} of {s.p.layers.length} layers on
          </span>
        </div>
        <div className="view-tools">
          <button
            type="button"
            className="secondary import-sample"
            disabled={custom.length >= MAX_FILES}
            onClick={() => input.current?.click()}
            title="Add your own recording up to 24 MB and two minutes"
            aria-label="Import audio"
          >
            <Upload size={15} />
            <span>Import audio</span>
          </button>
          <Popup
            label="Load a blend"
            className="secondary"
            panelClass="blend-list"
            align="right"
            trigger={
              <>
                <Layers size={16} />
                Blends
                <ChevronDown size={14} />
              </>
            }
          >
            {close => (
              <>
                <p className="menu-label">Load a blend</p>
                {mixes.map(m => (
                  <MenuItem
                    key={m.name}
                    onClick={() => {
                      close()
                      setMix(m.layers)
                    }}
                  >
                    {m.name}
                  </MenuItem>
                ))}
                <hr />
                <MenuItem
                  onClick={() => {
                    close()
                    setMix({})
                  }}
                >
                  <RotateCcw />
                  Reset layers
                </MenuItem>
              </>
            )}
          </Popup>
          <button
            className="secondary clear-layers"
            disabled={!n}
            onClick={() =>
              s.edit(p => {
                p.layers.forEach(l => {
                  l.enabled = false
                  l.solo = false
                })
              })
            }
          >
            Clear
          </button>
          <button
            type="button"
            className={cx('dark-btn', 'audition', e.preview && 'auditioning')}
            disabled={e.playing || !n}
            onClick={() => e.audition(!e.preview)}
            title={
              e.playing
                ? 'Layers follow the transport during playback'
                : 'Listen to the layers on their own'
            }
          >
            {e.preview ? <Square size={14} fill="currentColor" /> : <Headphones size={16} />}
            {e.preview ? 'Stop preview' : 'Preview layers'}
          </button>
        </div>
      </div>
      <div className="scenes-grid">
        {[...custom, ...s.p.layers.filter(l => !l.sample)].map(layer => (
          <LayerCard key={layer.id} layer={layer} edit={() => startEdit({ layer })} />
        ))}
      </div>
      {target && s.dialog === 'sample' && (
        <SampleEditor
          source={target}
          close={() => {
            setTarget(null)
            s.show(null)
            if (resumePreview.current && !s.engine.preview && !s.engine.playing) s.engine.audition(true)
          }}
        />
      )}
      <div className="view-caption">
        <span className={cx('status-led', !n && 'inactive')} />
        {n
          ? e.playing
            ? 'Layers are playing with the project.'
            : e.preview
              ? 'Previewing layers. Press Play to hear the full mix.'
              : 'Enabled layers will play with the project.'
          : 'Select a landscape to hear it. Enabled layers are included in your mix.'}
      </div>
    </main>
  )
}
