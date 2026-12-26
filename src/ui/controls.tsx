import { fromUnit, toUnit } from '../values.ts'
import type { Normalized } from '../values.ts'
import { useEffect, useLayoutEffect, useRef, useState, useId, memo } from 'react'
import { createPortal } from 'react-dom'
import type { CSSProperties, ReactNode, ButtonHTMLAttributes, PointerEvent, KeyboardEvent } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'
import { clamp, db } from '../model.ts'
import type { Wave } from '../model.ts'
import { studio as s } from '../studio.ts'

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ')
export function IconButton({
  label,
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={cx('icon-button', className)}
      {...props}
    >
      {children}
    </button>
  )
}
export function Switch({
  midiTarget,
  label,
  on,
  change,
  children,
  disabled = false,
}: {
  label: string
  on: boolean
  midiTarget?: string
  change: (next: boolean) => void
  children?: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={cx('switch-btn', on && 'on')}
      role="switch"
      data-midi-learn={midiTarget}
      disabled={disabled}
      aria-checked={on}
      aria-label={label}
      onClick={() => change(!on)}
    >
      <span className="switch" aria-hidden="true">
        <i />
      </span>
      {children ?? label}
    </button>
  )
}
export function WaveIcon({ wave, width = 24 }: { wave: Wave; width?: number }) {
  const path = {
    sine: 'M1 10C4 -1 9 -1 12 10S20 21 23 10',
    triangle: 'M1 16 7 4l10 12 6-12',
    sawtooth: 'M1 16 11.8 4v12L23 4',
    square: 'M1 16V4h11v12h11V4',
  }
  return (
    <svg
      aria-hidden="true"
      width={width}
      height={width * 0.8}
      viewBox="0 0 24 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path[wave]} />
    </svg>
  )
}
export function Dialog({
  title,
  children,
  wide = false,
  className,
  close = () => s.show(null),
}: {
  title: string
  children: ReactNode
  wide?: boolean
  className?: string
  close?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => {
      dialog.close()
    }
  }, [])
  return (
    <dialog
      className={cx('dialog', wide && 'wide', className)}
      ref={ref}
      aria-labelledby={titleId}
      onCancel={e => {
        e.preventDefault()
        close()
      }}
      onPointerDown={e => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-content">
        <div className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <IconButton label="Close dialog" className="compact" onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}

type PopupOptions = {
  midiTarget?: string
  label: string
  trigger: ReactNode
  children: (close: () => void) => ReactNode
  className?: string
  panelClass?: string
  align?: 'left' | 'right' | 'center'
  disabled?: boolean
  tooltip?: string
}
export function Popup({
  midiTarget,
  label,
  trigger,
  children,
  className,
  align = 'left',
  panelClass,
  disabled = false,
  tooltip,
}: PopupOptions) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const id = useId()
  const close = () => setOpen(false)
  useLayoutEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])
  useLayoutEffect(() => {
    if (!open) return
    const a = anchor.current!,
      node = box.current!
    const outside = (e: Event) => {
      if (!a.contains(e.target as Node) && !node.contains(e.target as Node)) close()
    }
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close()
        a.focus()
        return
      }
      const active = document.activeElement as HTMLElement
      if (!active.matches('.menu-item')) return
      const options = Array.from(node.querySelectorAll<HTMLButtonElement>('.menu-item:not(:disabled)'))
      const index = options.findIndex(btn => btn === active)
      if (index < 0) return
      let next = index
      if (e.key === 'ArrowDown') next = (index + 1) % options.length
      else if (e.key === 'ArrowUp') next = (index + options.length - 1) % options.length
      else if (e.key === 'Home') next = 0
      else if (e.key === 'End') next = options.length - 1
      else return
      e.stopPropagation()
      e.preventDefault()
      options[next].focus()
    }
    const place = () => {
      const bounds = a.getBoundingClientRect()
      const w = node.offsetWidth,
        h = node.offsetHeight
      const target =
        align === 'right'
          ? bounds.right - w
          : align === 'center'
            ? bounds.left + (bounds.width - w) / 2
            : bounds.left
      const x = clamp(target, 10, innerWidth - w - 10)
      const y =
        bounds.bottom + h + 16 > innerHeight && bounds.top > h + 16
          ? bounds.top - h - 8
          : bounds.bottom + 8
      node.style.left = x + 'px'
      node.style.top = clamp(y, 8, innerHeight - h - 8) + 'px'
    }
    place()
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', key, true)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    const observer = new ResizeObserver(place)
    observer.observe(node)
    const focus =
      node.querySelector<HTMLElement>('[data-autofocus]') ??
      node.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled)')
    focus?.focus({ preventScroll: true })
    return () => {
      observer.disconnect()
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, align])
  return (
    <>
      <button
        className={cx(className, open && 'popup-open')}
        ref={anchor}
        data-midi-learn={midiTarget}
        title={tooltip ?? label}
        aria-label={label}
        disabled={disabled}
        type="button"
        onClick={() => setOpen(!open)}
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div id={id} ref={box} role="dialog" aria-label={label} className={cx('popup', panelClass)}>
            {children(close)}
          </div>,
          document.body
        )}
    </>
  )
}
export function MenuItem({
  children,
  onClick,
  shortcut,
  danger,
  disabled,
  active,
  title,
}: {
  children: ReactNode
  onClick: () => void
  shortcut?: string
  danger?: boolean
  disabled?: boolean
  active?: boolean
  title?: string
}) {
  return (
    <button
      className={cx('menu-item', danger && 'danger', active && 'menu-active')}
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
      {shortcut && <kbd>{shortcut}</kbd>}
      {active && <Check size={15} className="push" />}
    </button>
  )
}
export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className,
  disabled,
  format,
  align = 'left',
}: {
  label: string
  value: T
  options: readonly T[]
  onChange: (v: T) => void
  className?: string
  disabled?: boolean
  format?: (v: T) => ReactNode
  align?: PopupOptions['align']
}) {
  return (
    <Popup
      disabled={disabled}
      label={label}
      tooltip={label + ': ' + value}
      align={align}
      className={cx('select', className)}
      trigger={
        <>
          {format?.(value) ?? value}
          <ChevronDown size={13} strokeWidth={2.4} />
        </>
      }
      panelClass="option-list"
    >
      {close =>
        options.map(item => (
          <MenuItem
            key={item}
            onClick={() => {
              onChange(item)
              close()
            }}
            active={item === value}
          >
            {format?.(item) ?? item}
          </MenuItem>
        ))
      }
    </Popup>
  )
}

export type KnobProps = Normalized & {
  midiTarget?: string
  label: string
  value: number
  format: (v: number) => string
  change: (v: number) => void
  initial: number
  mode?: 'master' | 'mini' | 'normal'
  caption?: string
  choices?: string[]
  units?: string
  bipolar?: boolean
  disabled?: boolean
  hideLabel?: boolean
}
function point(angle: number, r = 43) {
  return [50 + Math.sin((angle * Math.PI) / 180) * r, 50 - Math.cos((angle * Math.PI) / 180) * r]
}
function arc(a: number, b: number) {
  const from = point(a),
    to = point(b)
  return (
    'M' +
    from.join(' ') +
    ' A43 43 0 ' +
    (Math.abs(b - a) > 180 ? '1' : '0') +
    ' ' +
    (b > a ? '1' : '0') +
    ' ' +
    to.join(' ')
  )
}
const ticks = Array.from({ length: 31 }, (_, i) => {
  const deg = i * 9 - 135
  const major = i % 5 === 0
  const [x, y] = point(deg, major ? 48.2 : 48)
  const [x2, y2] = point(deg, major ? 44.5 : 46.4)
  return <line key={i} x1={x} y1={y} x2={x2} y2={y2} strokeWidth={major ? 1.65 : 1.22} />
})
export const Knob = memo(function Knob(props: KnobProps) {
  const {
    label,
    value,
    format,
    change,
    initial,
    bipolar,
    mode = 'normal',
    disabled = false,
    hideLabel,
  } = props
  const [typing, setTyping] = useState(false)
  const [drag, setDrag] = useState(false)
  const dragData = useRef<{ x: number; y: number; v: number; id: number } | null>(null)
  const unit = toUnit(value, props)
  const angle = unit * 270 - 135
  const display = format(value)
  const units =
    props.units ??
    (mode === 'master'
      ? 'dB'
      : mode === 'mini'
        ? '%'
        : display.endsWith('Hz')
          ? 'Hz'
          : display.endsWith('s')
            ? 's'
            : display.endsWith('%')
              ? '%'
              : display.slice(-2))
  const typedValue =
    mode === 'master'
      ? value > 0
        ? Number((20 * Math.log10(value)).toFixed(2))
        : -80
      : mode === 'mini'
        ? Math.round(value * 100)
        : value
  function commit(v: number) {
    if (Number.isFinite(v) && v !== typedValue) {
      const native = mode === 'master' ? (v <= -80 ? 0 : 10 ** (v / 20)) : mode === 'mini' ? v / 100 : v
      change(fromUnit(toUnit(clamp(native, props.min, props.max), props), props))
      s.finishEdit()
    }
    setTyping(false)
  }
  const adjust = (u: number) => {
    change(fromUnit(u, props))
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (disabled || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    dragData.current = { x: e.clientX, y: e.clientY, v: unit, id: e.pointerId }
    setDrag(true)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const prev = dragData.current
    if (!prev || prev.id !== e.pointerId) return
    const delta = (prev.y - e.clientY + (e.clientX - prev.x) * 0.68) / (e.shiftKey ? 720 : 143)
    prev.x = e.clientX
    prev.y = e.clientY
    prev.v = clamp(prev.v + delta, 0, 1)
    adjust(prev.v)
  }
  function up() {
    if (!dragData.current) return
    dragData.current = null
    s.finishEdit()
    setDrag(false)
  }
  function key(e: KeyboardEvent) {
    if (disabled) return
    const inc = e.shiftKey ? 0.003 : 0.025
    const dir = ['ArrowUp', 'ArrowRight'].includes(e.key)
      ? 1
      : ['ArrowDown', 'ArrowLeft'].includes(e.key)
        ? -1
        : 0
    if (dir) {
      const next = fromUnit(unit + inc * dir, props)
      change(next === value ? clamp(value + dir * props.step, props.min, props.max) : next)
    } else if (e.key === 'Home') adjust(0)
    else if (e.key === 'End') adjust(1)
    else if (e.key === 'Enter') {
      if (props.choices) e.currentTarget.parentElement?.querySelector('select')?.focus()
      else setTyping(true)
    } else if (e.key === 'Backspace') change(initial)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  return (
    <div className={cx('knob', mode, drag && 'dragging', disabled && 'disabled')}>
      <div
        className="dial"
        data-midi-learn={props.midiTarget}
        role="slider"
        aria-label={label}
        aria-valuemin={props.min}
        aria-valuemax={props.max}
        aria-valuenow={value}
        aria-valuetext={display}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        title={label + ' · Drag to adjust · Double-click to reset'}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onLostPointerCapture={up}
        onPointerCancel={up}
        onDoubleClick={() => {
          if (!disabled) {
            change(initial)
            s.finishEdit()
          }
        }}
        onKeyDown={key}
      >
        <svg viewBox="-2 -2 104 104" aria-hidden="true" className="graduations">
          <g stroke="currentColor">{ticks}</g>
          <path d={arc(-135, 135)} className="arc-bg" />
          <path d={arc(bipolar ? 0 : -135, angle)} className="arc-fg" />
        </svg>
        <div className="dial-surface">
          <div className="dial-face">
            <div className="dial-needle" style={{ transform: 'rotate(' + angle + 'deg)' }} />
          </div>
        </div>
      </div>
      {!hideLabel && <span className="knob-label">{props.caption ?? label}</span>}
      {props.choices ? (
        <select
          aria-label={label + ' setting'}
          value={value}
          className="knob-choices"
          disabled={disabled}
          onChange={e => {
            change(Number(e.target.value))
            s.finishEdit()
          }}
        >
          {props.choices.map((name, i) => (
            <option key={name} value={i}>
              {name}
            </option>
          ))}
        </select>
      ) : typing ? (
        <label className="knob-edit mono">
          <input
            aria-label={label + ' value'}
            type="number"
            step="any"
            autoFocus
            defaultValue={typedValue}
            title={label + ' in ' + units}
            onFocus={e => e.currentTarget.select()}
            onKeyDown={e => {
              if (e.key === 'Escape') {
                e.currentTarget.value = String(typedValue)
                setTyping(false)
              } else if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={e => commit(e.currentTarget.valueAsNumber)}
          />
          <span>{units}</span>
        </label>
      ) : (
        <button
          type="button"
          className="knob-value mono"
          tabIndex={-1}
          title={'Enter ' + label.toLowerCase() + ' value'}
          disabled={disabled}
          onClick={() => setTyping(true)}
        >
          {display}
        </button>
      )}
    </div>
  )
})
export function MasterKnob() {
  return (
    <Knob
      label="Master volume"
      midiTarget="master"
      hideLabel
      mode="master"
      min={0}
      max={1.25}
      step={0.0001}
      initial={0.78}
      value={s.p.master}
      format={db}
      change={value =>
        s.edit(p => {
          p.master = value
        }, 'master')
      }
    />
  )
}

type RangeProps = Normalized & {
  midiTarget?: string
  label: string
  value: number
  change: (v: number) => void
  initial?: number
  className?: string
  format?: (v: number) => string
  disabled?: boolean
}
export function Range(props: RangeProps) {
  const { label, value, change, className, initial, disabled, format } = props
  const u = toUnit(value, props)
  return (
    <input
      type="range"
      className={cx('range', className)}
      data-midi-learn={props.midiTarget}
      aria-label={label}
      aria-valuetext={format?.(value)}
      title={label + ' · ' + (format?.(value) ?? value)}
      min={props.log ? 0 : props.min}
      max={props.log ? 1000 : props.max}
      step={props.log ? 1 : props.step}
      value={props.log ? Math.round(u * 1000) : value}
      style={{ '--fill': u * 100 + '%' } as CSSProperties}
      disabled={disabled}
      onDoubleClick={() => {
        if (initial !== undefined) change(initial)
      }}
      onChange={e => change(props.log ? fromUnit(+e.target.value / 1000, props) : +e.target.value)}
      onPointerUp={() => s.finishEdit()}
    />
  )
}
export function useAnimation(draw: (time: number) => void, rate = 60) {
  const fn = useRef(draw)
  fn.current = draw
  useEffect(() => {
    let id = 0,
      last = -Infinity
    function tick(now: number) {
      if (now - last >= 1000 / rate - 0.75) {
        fn.current(now)
        last = now
      }
      id = requestAnimationFrame(tick)
    }
    id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [rate])
}
