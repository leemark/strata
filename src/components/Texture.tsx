import { Power, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { studio as s } from '../studio.ts'
import { harmonics, textureControls, textureParams, textures, textureValue } from '../textures.ts'
import type { Texture } from '../textures.ts'
import { cx, IconButton, Knob, Popup } from '../ui/controls.tsx'

function Spectrum({ name }: { name: Texture }) {
  return (
    <svg viewBox="0 0 31 16" width="31" height="16" fill="currentColor" aria-hidden="true">
      {harmonics[name].map((value, i) => (
        <rect
          key={i}
          x={16 - harmonics[name].length + i * 2}
          y={15 - 14 * value}
          width={1.4}
          height={14 * value + 1}
        />
      ))}
    </svg>
  )
}
export function TexturePanel() {
  const patch = s.track.patch
  const initial = s.current.patch
  return (
    <Popup
      label="Oscillator texture"
      className={cx('module-title', 'texture-button', !!patch.texture && 'on')}
      tooltip={'Oscillator texture · ' + (patch.texture ?? 'Off')}
      trigger={
        <>
          Oscillator <SlidersHorizontal size={12} />
        </>
      }
      panelClass="texture-editor"
    >
      {() => (
        <>
          <div className="texture-head">
            <h3>Oscillator texture</h3>
            <IconButton
              className="compact"
              label="Reset texture to preset"
              onClick={() =>
                s.patch({
                  texture: initial.texture,
                  blend: initial.blend,
                  motion: initial.motion,
                  rate: initial.rate,
                })
              }
            >
              <RotateCcw />
            </IconButton>
          </div>
          <div className="texture-choices" role="group" aria-label="Harmonic layer">
            {[undefined, ...textures].map(name => (
              <button
                type="button"
                key={name ?? 'Off'}
                aria-pressed={patch.texture === name}
                data-autofocus={patch.texture === name || undefined}
                onClick={() => s.patch({ texture: name })}
              >
                {name ? <Spectrum name={name} /> : <Power size={16} />}
                {name ?? 'Off'}
              </button>
            ))}
          </div>
          <div className="texture-knobs">
            {textureControls.map(key => (
              <Knob
                key={key}
                midiTarget={key}
                {...textureParams[key]}
                value={textureValue(patch, key)}
                initial={textureValue(initial, key)}
                disabled={!patch.texture}
                change={n => s.patch({ [key]: n }, key)}
              />
            ))}
          </div>
          <p>
            Blend harmonics into the main sound. Motion sweeps the filter and gently shifts the layer’s
            pitch.
          </p>
        </>
      )}
    </Popup>
  )
}
