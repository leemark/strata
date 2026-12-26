import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import { Headphones, LoaderCircle, Square, Trash2 } from 'lucide-react'
import { studio as s } from '../studio.ts'
import { clamp, newLayer } from '../model.ts'
import type { Layer, Sample } from '../model.ts'
import {
  createSample,
  decodeFile,
  loopBuffer,
  newFileId,
  originalFile,
  storeSample,
  validateSize,
} from '../audio/samples.ts'
import { Dialog, Range, Switch, useAnimation } from '../ui/controls.tsx'

export function SampleWave({ sample }: { sample: Sample }) {
  const peaks = sample.peaks
  return (
    <svg className="sample-wave" viewBox="0 0 720 150" preserveAspectRatio="none" aria-hidden="true">
      {peaks.map((v, i) => (
        <rect
          key={i}
          x={3 * i}
          y={75 - Math.max(1, v * 0.7)}
          height={Math.max(2, v * 1.4)}
          width={2}
          rx={1}
        />
      ))}
    </svg>
  )
}
export type SampleTarget = { file?: File; layer?: Layer }
export function SampleEditor({ source, close }: { source: SampleTarget; close: () => void }) {
  const { file, layer } = source
  const [buffer, setBuffer] = useState<AudioBuffer>()
  const [clip, setClip] = useState<Sample>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const preview = useRef<AudioBufferSourceNode | null>(null)
  const head = useRef<HTMLSpanElement>(null)
  const timeline = useRef<HTMLDivElement>(null)
  const began = useRef(0)
  const drag = useRef<'start' | 'end' | null>(null)
  function halt() {
    if (preview.current) {
      preview.current.stop()
      preview.current.disconnect()
      preview.current = null
    }
    setPlaying(false)
  }
  useEffect(() => {
    let cancelled = false
    async function load() {
      if (file) validateSize(s.p, file.size)
      if (!s.engine.unlock()) throw new Error('Audio context unavailable')
      const audio = await decodeFile(s.engine.ctx!, file ?? (await originalFile(layer!.id)))
      if (cancelled) return
      setBuffer(audio)
      setClip(layer?.sample ?? createSample(file!, audio))
    }
    void load().catch(e => setError(e.message))
    return () => {
      cancelled = true
      halt()
    }
  }, [source])
  useAnimation(() => {
    const node = preview.current
    if (!node?.buffer || !clip || !head.current) return
    const pos =
      ((node.context.currentTime - began.current) * node.playbackRate.value) % node.buffer.duration
    const at = clip.reverse ? clip.end - clip.fade - pos : clip.start + clip.fade + pos
    head.current.style.left = (at / clip.duration) * 100 + '%'
  }, 30)
  function audition() {
    if (playing) {
      halt()
      return
    }
    if (!buffer || !clip) return
    if (!s.engine.unlock()) return
    const ctx = s.engine.ctx!
    const node = ctx.createBufferSource()
    node.buffer = loopBuffer(ctx, buffer, clip)
    node.loop = true
    node.playbackRate.value = layer?.rate ?? 1
    const vol = ctx.createGain()
    vol.gain.value = layer?.volume ?? 0.56
    node.connect(vol).connect(s.engine.graph!.master)
    began.current = ctx.currentTime
    node.start()
    preview.current = node
    setPlaying(true)
  }
  function setRegion(key: 'start' | 'end', v: number) {
    if (!clip) return
    halt()
    const start = key === 'start' ? clamp(v, 0, clip.end - 0.05) : clip.start
    const end = key === 'end' ? clamp(v, clip.start + 0.05, clip.duration) : clip.end
    setClip({ ...clip, start, end, fade: Math.min(clip.fade, (end - start) * 0.5) })
  }
  function dragTo(e: PointerEvent<HTMLDivElement>, startDrag = false) {
    if (!clip || !timeline.current) return
    const box = timeline.current.getBoundingClientRect()
    const time = ((e.clientX - box.left) / box.width) * clip.duration
    if (startDrag)
      drag.current = Math.abs(time - clip.start) < Math.abs(time - clip.end) ? 'start' : 'end'
    if (drag.current) setRegion(drag.current, Math.round(time * 1000) / 1000)
  }
  async function apply() {
    if (busy || !clip || !clip.name.trim()) return
    setBusy(true)
    halt()
    const sample = { ...clip, name: clip.name.trim() }
    if (layer) {
      s.layerEdit(layer.id, { sample })
      close()
      return
    }
    if (!file) return
    const id = newFileId()
    const persisted = await storeSample(id, file)
    s.edit(p => {
      p.layers.push({ ...newLayer(id), sample, enabled: true, volume: 0.55 })
    })
    close()
    if (!s.engine.preview && !s.engine.playing) s.engine.audition(true)
    s.notify(
      persisted
        ? 'Imported ' + sample.name
        : 'Local storage is unavailable. Export a project file to keep your recording.'
    )
  }
  function remove() {
    if (!layer) return
    halt()
    close()
    s.edit(p => {
      p.layers = p.layers.filter(l => l.id !== layer.id)
    })
    s.notify('Removed ' + layer.sample!.name, 'Undo', () => s.undo())
  }
  return (
    <Dialog
      title={layer ? 'Edit recording' : 'Import audio'}
      className="sample-dialog"
      close={() => {
        if (!busy) close()
      }}
      wide
    >
      <div className="dialog-body">
        {error ? (
          <div role="alert" className="warning-box">
            {error}
          </div>
        ) : !clip ? (
          <p className="fine">Loading recording…</p>
        ) : (
          <>
            <label className="field">
              Layer name
              <input
                type="text"
                value={clip.name}
                maxLength={40}
                onChange={ev => setClip({ ...clip, name: ev.target.value })}
              />
            </label>
            <div
              className="trim-view"
              ref={timeline}
              style={
                {
                  '--trim-start': (clip.start / clip.duration) * 100 + '%',
                  '--trim-end': (clip.end / clip.duration) * 100 + '%',
                } as CSSProperties
              }
              onPointerDown={e => {
                e.currentTarget.setPointerCapture(e.pointerId)
                dragTo(e, true)
              }}
              onPointerMove={e => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) dragTo(e)
              }}
              onLostPointerCapture={() => {
                drag.current = null
              }}
            >
              <SampleWave sample={clip} />
              <div className="trim-left" />
              <div className="trim-right" />
              {playing && <span className="trim-head" ref={head} />}
            </div>
            <div className="field-row">
              {(['start', 'end'] as const).map(k => (
                <div key={k} className="field sample-time">
                  <label>
                    {k === 'start' ? 'Start' : 'End'}{' '}
                    <span className="mono">{clip[k].toFixed(3)} s</span>
                  </label>
                  <Range
                    min={0}
                    max={clip.duration}
                    step={0.001}
                    label={'Loop ' + k}
                    value={clip[k]}
                    change={v => setRegion(k, v)}
                  />
                </div>
              ))}
            </div>
            <div className="field-row">
              <div className="field sample-time">
                <label>
                  Crossfade <span className="mono">{clip.fade.toFixed(3)} s</span>
                </label>
                <Range
                  label="Loop crossfade"
                  min={0}
                  max={Math.min(5, (clip.end - clip.start) * 0.5)}
                  step={0.001}
                  value={clip.fade}
                  change={v => {
                    halt()
                    setClip({ ...clip, fade: Math.min(v, (clip.end - clip.start) * 0.5) })
                  }}
                />
              </div>
              <Switch
                label="Reverse"
                on={clip.reverse}
                change={v => {
                  halt()
                  setClip({ ...clip, reverse: v })
                }}
              />
            </div>
            <p className="fine">
              Loop length {((clip.end - clip.start - clip.fade) / (layer?.rate ?? 1)).toFixed(2)} s. Drag
              the waveform edges to trim. The original recording stays in this browser and is included in
              project exports.
            </p>
          </>
        )}
      </div>
      <div className="dialog-actions">
        {layer && (
          <button type="button" className="secondary danger" onClick={remove}>
            <Trash2 size={15} />
            Remove
          </button>
        )}
        <button type="button" className="secondary push" disabled={!clip || busy} onClick={audition}>
          {playing ? <Square size={15} /> : <Headphones size={15} />}
          {playing ? 'Stop' : 'Preview'}
        </button>
        <button type="button" className="primary" onClick={apply} disabled={!clip?.name.trim() || busy}>
          {busy && <LoaderCircle size={15} className="spin" />}
          {layer ? 'Apply' : 'Add layer'}
        </button>
      </div>
    </Dialog>
  )
}
