import { useState } from 'react'
import { ChevronDown, Power, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import { studio as s } from '../studio.ts'
import { SCENES } from '../model.ts'
import type { EffectChannel, Effects, FxControl } from '../effects.ts'
import {
  controlChange,
  divisions,
  echoSeconds,
  effectPresets,
  fxControls,
  fxPreset,
  resolveEffects,
  rooms,
  settingsFor,
} from '../effects.ts'
import { Knob, IconButton, Popup, MenuItem, cx } from '../ui/controls.tsx'
import { mixerTarget } from '../midi/targets.ts'

function idFor(channel: EffectChannel) {
  return 'tracks' in channel ? null : channel.id
}
function labelFor(channel: EffectChannel) {
  if ('tracks' in channel) return 'Master'
  if ('patch' in channel) return channel.name
  return channel.sample?.name ?? SCENES.find(c => c.id === channel.id)?.name ?? 'Soundscape'
}
function tint(channel: EffectChannel) {
  return 'patch' in channel
    ? channel.color
    : 'tracks' in channel
      ? '#ecebe6'
      : (SCENES.find(c => c.id === channel.id)?.color ?? '#918cca')
}
export function EffectsButton() {
  const open = s.fxChannel !== undefined
  return (
    <button
      className={cx('secondary', 'effects-button', open && 'on')}
      data-midi-learn="showEffects"
      aria-expanded={open}
      aria-label="Channel effects"
      title="Channel effects (Shift F)"
      onClick={() => s.inspectFx(open ? undefined : s.selected)}
    >
      <SlidersHorizontal size={15} />
      <span>Effects</span>
    </button>
  )
}

export function StripFxButton({ channel }: { channel: EffectChannel }) {
  const fx = resolveEffects(settingsFor(channel, s.editingB))
  const on = fx.fx && ((fx.delayOn && fx.delay > 0) || (fx.reverbOn && fx.reverb > 0) || fx.chorus > 0)
  const open = s.fxId === idFor(channel)
  return (
    <button
      type="button"
      className={cx('fx-select', on && 'on', open && 'selected')}
      aria-label={'Edit ' + labelFor(channel) + ' effects'}
      title={'Edit ' + labelFor(channel) + ' effects'}
      aria-expanded={open}
      onClick={() => s.inspectFx(open ? undefined : idFor(channel))}
    >
      <i />
      FX
    </button>
  )
}
export function SendKnob({ channel, kind }: { channel: EffectChannel; kind: 'delay' | 'reverb' }) {
  const fx = resolveEffects(settingsFor(channel, s.editingB))
  const enabled = fx.fx && (kind === 'delay' ? fx.delayOn : fx.reverbOn)
  const name = labelFor(channel)
  return (
    <div className={cx('strip-send', kind, !enabled && 'bypassed')}>
      <Knob
        {...fxControls[kind]}
        caption={kind === 'delay' ? 'Delay' : 'Reverb'}
        label={name + ' ' + kind}
        value={fx[kind]}
        midiTarget={mixerTarget(s, channel.id, kind)}
        change={value => s.effects(channel, controlChange(kind, value), kind)}
      />
    </div>
  )
}
function FxKnob({
  channel,
  fx,
  field,
}: {
  channel: EffectChannel
  fx: Required<Effects>
  field: FxControl
}) {
  const spec = fxControls[field]
  const choices =
    field === 'division'
      ? divisions.map(d => d.label)
      : field === 'roomSize'
        ? rooms.map(n => n.toFixed(1) + ' s')
        : undefined
  return (
    <Knob
      {...spec}
      label={spec.label}
      caption={spec.name}
      units={field === 'preDelay' || field === 'milliseconds' ? 'ms' : undefined}
      choices={choices}
      value={fx[field]}
      midiTarget={'rack-' + field}
      change={v => s.effects(channel, controlChange(field, v), field)}
    />
  )
}

function Response({ fx, echo }: { fx: Required<Effects>; echo: boolean }) {
  const time = echoSeconds(fx, s.p.bpm)
  const tail = rooms[fx.roomSize]
  const lead = fx.preDelay / 10
  const colour = echo ? fx.echoTone : fx.roomTone
  const mix = (echo ? fx.delay : fx.reverb) / 100
  let path = ''
  const points = echo ? 12 : 132
  for (let i = 0; i < points; i++) {
    const x = echo ? 3 + i * (4 + time * 29) : lead + i
    if (x >= 138) break
    const roll = echo
      ? Math.pow(fx.feedback / 100, i * 0.51)
      : Math.pow(Math.max(0, 1 - i / (tail * 16)), 1.65)
    const amp =
      (0.58 + 0.42 * mix) *
      roll *
      (echo ? 14 : 4 + Math.abs(Math.sin(i * 119.48) * Math.cos(i * 36.2)) * 12)
    const b = echo && fx.pingPong && i % 2 === 0 ? 3 : 1
    path +=
      'M' +
      x +
      ' ' +
      (16 - amp / b) +
      'v' +
      (amp / b + amp * (echo && fx.pingPong && i % 2 === 1 ? 0.3 : 1)) +
      ' '
  }
  return (
    <div
      className="fx-response"
      title={echo ? 'Echo pattern at ' + s.p.bpm + ' BPM' : 'Room response and pre-delay'}
    >
      <svg viewBox="0 0 140 32" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 16H140" stroke="currentColor" opacity={0.3} />
        <path
          d={path}
          stroke="currentColor"
          strokeWidth={echo ? 2.4 : 1.3}
          opacity={0.63 + colour / 50000}
        />
      </svg>
      <span className="mono">{echo ? Math.round(time * 1000) + ' ms' : tail.toFixed(1) + ' s'}</span>
    </div>
  )
}
function EffectModule({
  channel,
  fx,
  echo,
}: {
  channel: EffectChannel
  fx: Required<Effects>
  echo: boolean
}) {
  const title = echo ? 'Delay' : 'Reverb'
  const flag = echo ? 'delayOn' : 'reverbOn'
  const enabled = fx[flag] && fx.fx
  const keys: FxControl[] = echo
    ? ['delay', fx.sync ? 'division' : 'milliseconds', 'feedback', 'echoTone']
    : ['reverb', 'roomSize', 'preDelay', 'roomTone']
  return (
    <section
      className={cx('fx-module', echo ? 'delay' : 'reverb', !enabled && 'inactive')}
      aria-label={title + ' controls'}
    >
      <div className="fx-module-head">
        <IconButton
          label={(enabled ? 'Bypass ' : 'Enable ') + title.toLowerCase()}
          className="compact fx-power"
          aria-pressed={enabled}
          data-midi-learn={echo ? 'rackDelay' : 'rackReverb'}
          onClick={() => s.effects(channel, { [flag]: !enabled, ...(!enabled && { fx: true }) })}
        >
          <Power />
        </IconButton>
        <h3>{title}</h3>
        {echo && (
          <div className="fx-switches">
            <button
              aria-pressed={fx.sync}
              aria-label="Tempo sync"
              title="Sync repeats to the project tempo"
              data-midi-learn="rackSync"
              onClick={() => s.effects(channel, { sync: !fx.sync })}
            >
              Sync
            </button>
            <button
              aria-pressed={fx.pingPong}
              title="Alternate left and right echoes"
              data-midi-learn="rackStereo"
              onClick={() => s.effects(channel, { pingPong: !fx.pingPong })}
            >
              Ping-pong
            </button>
          </div>
        )}
        <Response fx={fx} echo={echo} />
      </div>
      <div className="fx-knobs">
        {keys.map(field => (
          <FxKnob key={field} {...{ channel, fx, field }} />
        ))}
      </div>
    </section>
  )
}
export function EffectsRack() {
  const channel = s.fxChannel
  const [page, setPage] = useState<'delay' | 'reverb'>('delay')
  if (!channel) return null
  const pair = 'patch' in channel && channel.patch.layer?.enabled ? channel.patch.layer : undefined
  const side = s.editingB === channel.id ? 'b' : 'a'
  const fx = resolveEffects(settingsFor(channel, s.editingB))
  const chosen = Object.keys(effectPresets).find(name => {
    const preset = fxPreset(name)
    return (Object.keys(preset) as (keyof Effects)[]).every(
      k => k === 'fx' || k === 'chorus' || preset[k] === fx[k]
    )
  })
  const all = [...s.p.tracks, ...s.p.layers.filter(l => l.enabled), s.p]
  return (
    <section aria-label="Effects rack" className={cx('fx-rack', 'focus-' + page)}>
      <div className="fx-selection">
        <Popup
          label="Effects channel"
          className="fx-device"
          panelClass="rack-options"
          trigger={
            <>
              <i className="track-dot" style={{ background: tint(channel) }} />
              <strong>
                {pair ? side.toUpperCase() + ' · ' : ''}
                {labelFor(channel)}
              </strong>
              <ChevronDown size={14} />
            </>
          }
        >
          {close => (
            <>
              {pair && 'patch' in channel && (
                <>
                  <p className="menu-label">Edit sound</p>
                  {(['a', 'b'] as const).map(slot => (
                    <MenuItem
                      key={slot}
                      active={side === slot}
                      onClick={() => {
                        close()
                        s.focusSound(slot, channel)
                      }}
                    >
                      {slot.toUpperCase()} · {pair[slot].name}
                    </MenuItem>
                  ))}
                  <p className="menu-label">Channels</p>
                </>
              )}
              {all.map(c => (
                <MenuItem
                  key={idFor(c) ?? 'master'}
                  active={c === channel}
                  onClick={() => {
                    close()
                    s.inspectFx(idFor(c))
                  }}
                >
                  <i className="track-dot" style={{ background: tint(c) }} />
                  {labelFor(c)}
                </MenuItem>
              ))}
            </>
          )}
        </Popup>
        <Popup
          label="Effect presets"
          className="fx-presets"
          panelClass="rack-options"
          trigger={
            <>
              <span className="truncate">{chosen ?? 'FX presets'}</span>
              <ChevronDown size={14} />
            </>
          }
        >
          {close => (
            <>
              <p className="menu-label">Delay &amp; reverb</p>
              {Object.keys(effectPresets).map(name => (
                <MenuItem
                  key={name}
                  active={name === chosen}
                  onClick={() => {
                    close()
                    s.effects(channel, { ...fxPreset(name), chorus: fx.chorus })
                  }}
                >
                  {name}
                </MenuItem>
              ))}
            </>
          )}
        </Popup>
        <div className="rack-master-actions">
          <button
            className={cx('rack-bypass', !fx.fx && 'bypassed')}
            aria-label="Bypass channel effects"
            aria-pressed={!fx.fx}
            data-midi-learn="rackPower"
            onClick={() => s.effects(channel, { fx: !fx.fx })}
          >
            <Power size={13} />
            {fx.fx ? 'Bypass' : 'Bypassed'}
          </button>
          <IconButton
            label="Reset delay and reverb"
            className="compact rack-reset"
            onClick={() => s.effects(channel, { ...fxPreset('Dry'), chorus: fx.chorus })}
          >
            <RotateCcw />
          </IconButton>
        </div>
        <div className="fx-tabs">
          <button aria-pressed={page === 'delay'} onClick={() => setPage('delay')}>
            Delay
          </button>
          <button aria-pressed={page === 'reverb'} onClick={() => setPage('reverb')}>
            Reverb
          </button>
        </div>
      </div>
      <EffectModule channel={channel} fx={fx} echo />
      <EffectModule channel={channel} fx={fx} echo={false} />
      <IconButton
        label="Close effects rack"
        onClick={() => s.inspectFx(undefined)}
        className="compact close-rack"
      >
        <X />
      </IconButton>
    </section>
  )
}
