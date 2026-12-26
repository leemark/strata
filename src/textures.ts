// Amplitudes start at the fundamental. Sparse upper partials leave room for
// the main oscillator and for other notes in wide pad voicings.
export const harmonics = {
  Silk: [1, 0.51, 0.17, 0.07, 0.035, 0.018],
  Choir: [0.45, 0.68, 1, 0.49, 0.15, 0.07, 0.04, 0.08, 0.17, 0.23, 0.16, 0.06],
  Glass: [0.44, 1, 0, 0.54, 0, 0, 0, 0.25, 0, 0, 0, 0.09, 0, 0, 0, 0.04],
  Sub: [1, 0.41, 0.16, 0.12, 0.05],
  Strings: [1, 0.64, 0.47, 0.42, 0.31, 0.22, 0.27, 0.18, 0.13, 0.09, 0.16, 0.12, 0.07, 0.04, 0.06, 0.03],
  Reed: [1, 0.07, 0.69, 0.02, 0.33, 0.04, 0.2, 0, 0.08, 0, 0.03],
  Air: [0.26, 0.48, 0.11, 1, 0.09, 0.26, 0, 0.24, 0.05, 0.04, 0, 0.12],
  Bells: [0.72, 0.27, 0.78, 0.04, 0.19, 0.06, 0, 0.15, 0, 0.06, 0, 0.11, 0, 0, 0.03],
}
export type Texture = keyof typeof harmonics
export const textures = Object.keys(harmonics) as Texture[]
export const textureControls = ['blend', 'motion', 'rate'] as const
export type TextureControl = (typeof textureControls)[number]
export type TextureSettings = {
  texture?: Texture
  blend?: number
  motion?: number
  rate?: number
}
const percent = (n: number) => Math.round(n) + '%'
export const textureParams = {
  blend: { label: 'Blend', min: 0, max: 100, step: 1, initial: 45, format: percent },
  motion: { label: 'Motion', min: 0, max: 100, step: 1, initial: 30, format: percent },
  rate: {
    label: 'Rate',
    min: 0.02,
    max: 3,
    log: true,
    step: 0.01,
    initial: 0.12,
    format: (n: number) => n.toFixed(2) + ' Hz',
  },
}
export const textureValue = (patch: TextureSettings, key: TextureControl) =>
  patch[key] ?? textureParams[key].initial
