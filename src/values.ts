import { clamp } from './model.ts'
export type Normalized = { min: number; max: number; step: number; log?: boolean }
export function toUnit(value: number, info: Normalized) {
  const { min, max, log } = info
  return clamp(log ? Math.log(value / min) / Math.log(max / min) : (value - min) / (max - min), 0, 1)
}
export function fromUnit(v: number, info: Normalized) {
  const { min, max, step, log } = info
  v = clamp(v, 0, 1)
  const raw = log ? min * (max / min) ** v : min + (max - min) * v
  return clamp(Math.round((min + step * Math.round((raw - min) / step)) * 1e6) / 1e6, min, max)
}
