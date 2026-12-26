import {
  ChevronDown,
  Ellipsis,
  Layers,
  LayoutGrid,
  Play,
  Plus,
  Power,
  Save,
  Square,
  X,
} from 'lucide-react'
import { studio as s } from '../studio.ts'
import { MAX_TRACKS } from '../model.ts'
import { padBank, padBlend, pairs } from '../pad-layers.ts'
import type { Slot } from '../pad-layers.ts'
import { cx, IconButton, MenuItem, Popup, Range } from '../ui/controls.tsx'
import { targetValue } from '../midi/targets.ts'

function SoundChoice({ slot }: { slot: Slot }) {
  const layer = s.track.patch.layer
  const sound = layer?.[slot] ?? (slot === 'a' ? s.current : undefined)
  const selected = s.editingB === s.selected ? slot === 'b' : slot === 'a'
  const side = slot.toUpperCase()
  const other = slot === 'b' ? (layer?.a.id ?? s.track.preset) : layer?.b.id
  const custom = s.library.custom.filter(p => !p.patch.layer)
  const choices = [...padBank, ...custom]
  const title = sound?.name ?? 'Choose a pad'
  const option = (item: (typeof choices)[number]) => (
    <option key={item.id} value={item.id} disabled={other === item.id}>
      {item.name}
      {item.description ? ' · ' + item.description : ''}
    </option>
  )
  return (
    <div className={cx('sound-choice', 'sound-' + slot, layer && selected && 'editing')}>
      {layer ? (
        <button
          type="button"
          className="sound-label mono"
          aria-pressed={selected}
          title={'Edit sound ' + side + ' · ' + title}
          aria-label={'Edit sound ' + side}
          disabled={slot === 'b' && !layer.enabled}
          onClick={() => s.focusSound(slot)}
        >
          {side}
        </button>
      ) : (
        <span className="sound-label mono">{side}</span>
      )}
      <label className="sound-picker" title={'Choose sound ' + side}>
        <span className="truncate">{title}</span>
        <ChevronDown size={16} />
        <select
          aria-label={'Sound ' + side}
          value={sound?.id ?? ''}
          onChange={event => {
            const p = choices.find(item => item.id === event.currentTarget.value)
            if (p) s.setSound(slot, p)
            event.currentTarget.blur()
          }}
        >
          {!choices.some(p => p.id === sound?.id) && (
            <option value={sound?.id ?? ''} disabled>
              {title}
            </option>
          )}
          <optgroup label="Pads">{padBank.map(option)}</optgroup>
          {!!custom.length && <optgroup label="Custom sounds">{custom.map(option)}</optgroup>}
        </select>
      </label>
    </div>
  )
}

function LayerSetup() {
  const drums = s.track.kind === 'drums'
  const full = drums && s.p.tracks.length >= MAX_TRACKS
  return (
    <div className="pad-layer-display layer-setup" role="group" aria-label="Add a pad layer">
      <div className="layer-header">
        <h3>
          <Layers />
          Pad layers
        </h3>
        <IconButton label="Close pad layers" className="push" onClick={() => s.showLayers(false)}>
          <X />
        </IconButton>
      </div>
      {drums ? (
        <p>{full ? 'Select a synth track to layer sounds.' : 'Choose a pair to add a synth track.'}</p>
      ) : (
        <div className="pair-choices">
          <SoundChoice slot="a" />
          <Plus size={18} />
          <SoundChoice slot="b" />
        </div>
      )}
      {!full && (
        <div className="pair-ideas">
          <span>Try a pair</span>
          {pairs.map(pair => (
            <button type="button" className="browse-btn" key={pair.a.id} onClick={() => s.usePair(pair)}>
              {pair.a.name} + {pair.b.name}
            </button>
          ))}
          <Popup
            label="More pairs"
            className="browse-btn more-pairs"
            trigger={<Ellipsis />}
            align="right"
          >
            {close =>
              pairs.slice(1).map(pair => (
                <MenuItem
                  key={pair.a.id}
                  onClick={() => {
                    close()
                    s.usePair(pair)
                  }}
                >
                  {pair.a.name} + {pair.b.name}
                </MenuItem>
              ))
            }
          </Popup>
        </div>
      )}
    </div>
  )
}

export function PadLayers() {
  const layer = s.track.patch.layer
  if (!layer) return <LayerSetup />
  const playing = s.engine.previewingLayers === s.selected
  const blend = targetValue(s, 'padBlend', s.track)
  const name = s.current.patch.layer ? s.current.name + (s.modified ? ' •' : '') : 'Pad layers'
  return (
    <div
      role="group"
      className={cx('pad-layer-display', !layer.enabled && 'bypassed')}
      aria-label="Pad layers"
    >
      <div className="layer-header">
        <IconButton
          className="layer-power"
          data-midi-learn="padLayer"
          label={layer.enabled ? 'Bypass sound B' : 'Enable sound B'}
          aria-pressed={layer.enabled}
          onClick={() => s.togglePadLayer()}
        >
          <Power />
        </IconButton>
        <h3 title={name}>
          <span className="truncate">{name}</span>
        </h3>
        <button
          type="button"
          className="browse-btn layer-preview push"
          aria-pressed={playing}
          aria-label={playing ? 'Stop layer preview' : 'Preview layers'}
          title={playing ? 'Stop preview' : 'Preview a chord while adjusting the blend'}
          onClick={() =>
            playing
              ? s.engine.stopPresetPreview()
              : s.engine.previewPreset({ ...s.current, patch: s.track.patch }, 'synth', s.selected)
          }
        >
          {playing ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
          <span>{playing ? 'Stop' : 'Preview'}</span>
        </button>
        <button
          type="button"
          className="browse-btn"
          aria-label="Presets"
          title="Load another preset"
          onClick={() => s.show('presets')}
        >
          <LayoutGrid />
          <span>Presets</span>
        </button>
        <button
          type="button"
          className="browse-btn"
          aria-label="Save pair"
          title="Save both sounds as one preset"
          onClick={() => s.show('save-patch')}
        >
          <Save />
          <span>Save pair</span>
        </button>
        <IconButton label="Remove sound B" onClick={() => s.removePadLayer()}>
          <X />
        </IconButton>
      </div>
      <div className="pair-choices">
        <SoundChoice slot="a" />
        <div className="pad-blend">
          <div className="blend-values mono">
            <span>{blend ? 100 - layer.mix : 100}%</span>
            <span>{blend ? 'Blend' : 'B off'}</span>
            <span>{blend ? layer.mix : 0}%</span>
          </div>
          <Range
            {...padBlend}
            className="layer-range"
            midiTarget="padBlend"
            value={blend?.value ?? 0}
            disabled={!blend}
            change={value => blend?.write(value)}
          />
        </div>
        <SoundChoice slot="b" />
      </div>
      <div className="layer-hints">
        <span>Editing {s.editingB === s.selected ? 'B' : 'A'} · Select A or B to edit</span>
        <span>{blend ? 'Push 2 · Encoder 7' : 'Push 2 · Shift + Layout'}</span>
        <span>Shift + ← / → for B</span>
      </div>
    </div>
  )
}
