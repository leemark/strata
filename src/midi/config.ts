import { isProfile, isSecondaryPort, detectProfile, velocityCurves } from './profiles.ts'
import type { Profile, Curve } from './profiles.ts'
import type { Target } from './targets.ts'
import { isTarget } from './targets.ts'
export type Assignment = {
  kind: 'note' | 'cc'
  number: number
  channel: number
  target: Target
  relative: boolean
}
export type DevicePrefs = {
  enabled: boolean
  profile: 'auto' | Profile
  channel: number
  target: number // 0 = active, -1 = channel 1–8, 1..8 = a fixed track slot
  transpose: number
  curve: Curve
  aftertouch: boolean
  defaults: boolean
  pickup: boolean
  padChannel: number
  padAction: 'Drums' | 'Grid' | 'Notes'
  straight: boolean
  assignments: Assignment[]
}
export function initialDevice(name: string): DevicePrefs {
  const type = detectProfile(name)
  return {
    profile: 'auto',
    enabled: !isSecondaryPort(name, type),
    channel: 0,
    target: 0,
    curve: 'Natural',
    transpose: 0,
    aftertouch: false,
    defaults: true,
    pickup: false,
    padChannel: 10,
    padAction: 'Drums',
    straight: false,
    assignments: [],
  }
}
function numberIn(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max
}
export function safeDevice(raw: unknown, name: string) {
  const p = initialDevice(name)
  if (!raw || typeof raw !== 'object') return p
  const candidate = raw as Partial<DevicePrefs>
  if (isProfile(candidate.profile)) p.profile = candidate.profile
  for (const k of ['enabled', 'defaults', 'aftertouch', 'pickup', 'straight'] as const)
    if (typeof candidate[k] === 'boolean') p[k] = candidate[k]
  if (numberIn(candidate.channel, 0, 16)) p.channel = candidate.channel
  if (numberIn(candidate.target, -1, 8)) p.target = candidate.target
  if (numberIn(candidate.padChannel, 1, 16)) p.padChannel = candidate.padChannel
  if (numberIn(candidate.transpose, -24, 24)) p.transpose = candidate.transpose
  if (candidate.curve && velocityCurves.includes(candidate.curve)) p.curve = candidate.curve
  if (candidate.padAction && ['Drums', 'Grid', 'Notes'].includes(candidate.padAction))
    p.padAction = candidate.padAction
  if (Array.isArray(candidate.assignments)) {
    for (const m of candidate.assignments.slice(0, 128)) {
      if (!m || !numberIn(m.number, 0, 127) || !numberIn(m.channel, 1, 16) || !isTarget(m.target))
        continue
      if (m.kind !== 'note' && m.kind !== 'cc') continue
      p.assignments.push({
        kind: m.kind,
        number: m.number,
        channel: m.channel,
        target: m.target,
        relative: m.relative === true,
      })
    }
  }
  return p
}
export const storageKey = 'strata:devices:v1'
export function savedDevices() {
  const result = new Map<string, DevicePrefs>()
  try {
    const entries = JSON.parse(localStorage.getItem(storageKey) || '[]')
    if (Array.isArray(entries))
      for (const tuple of entries.slice(0, 64)) {
        if (Array.isArray(tuple) && typeof tuple[0] === 'string')
          result.set(tuple[0], safeDevice(tuple[1], tuple[0]))
      }
  } catch {
    /* Missing local storage is harmless. */
  }
  return result
}
