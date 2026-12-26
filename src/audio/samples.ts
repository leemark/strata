import { clamp, uid } from '../model.ts'
import type { ClipAudio, Sample, Layer, LayerId, Project } from '../model.ts'

// Project metadata stays small and synchronous. Only user-selected audio is
// persisted here. IndexedDB stores the original bytes for non-destructive edits.
export const MAX_FILES = 6
export const MAX_SAMPLE_SECONDS = 120
export const MAX_SAMPLE_BYTES = 24 * 1024 * 1024
export const MAX_SESSION_BYTES = 48 * 1024 * 1024
export const MAX_FILE_BYTES = 74 * 1024 * 1024
const temporary = new Map<string, Blob>()
let opening: Promise<IDBDatabase> | null = null
function database() {
  if (!opening)
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open('strata-audio', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('files')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  return opening
}
export async function storeSample(id: LayerId, file: Blob) {
  temporary.set(id, file)
  try {
    const db = await database()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
      tx.onerror = () => reject(tx.error)
      tx.objectStore('files').put(file, id)
    })
    temporary.delete(id)
    return true
  } catch {
    temporary.set(id, file)
    return false
  }
}
export function hasTemporary(project: Project) {
  return projectAudio(project).some(l => temporary.has(l.id))
}
export async function originalFile(id: LayerId): Promise<Blob> {
  if (temporary.has(id)) return temporary.get(id)!
  const db = await database()
  return new Promise((resolve, reject) => {
    const read = db.transaction('files', 'readonly').objectStore('files').get(id)
    read.onsuccess = () => {
      if (read.result instanceof Blob) resolve(read.result)
      else reject(new Error('Imported audio is missing. Import the project file that includes it.'))
    }
    read.onerror = () => reject(read.error)
  })
}
export async function decodeFile(ctx: BaseAudioContext, file: Blob) {
  if (file.size > MAX_SAMPLE_BYTES) throw new Error('Choose a recording up to 24 MB.')
  let decoded: AudioBuffer
  try {
    decoded = await ctx.decodeAudioData(await file.arrayBuffer())
  } catch {
    throw new Error('This browser can’t decode that file. Try WAV or MP3 audio.')
  }
  if (decoded.duration > MAX_SAMPLE_SECONDS + 0.01)
    throw new Error('Choose a recording up to two minutes long.')
  if (decoded.duration < 0.15) throw new Error('Choose at least 150 ms of audio.')
  return decoded
}
export function peaksOf(b: AudioBuffer) {
  const data = b.getChannelData(0)
  const samples = 240
  const stride = Math.max(1, Math.floor(data.length / samples))
  const peaks = Array.from({ length: samples }, (_, i) => {
    let value = 0
    for (let j = i * stride; j < (i + 1) * stride; j += Math.max(1, Math.floor(stride / 380)))
      value = Math.max(value, Math.abs(data[j]))
    return value
  })
  const maximum = Math.max(0.000001, ...peaks)
  return peaks.map(v => Math.round((v / maximum) * 100))
}
export function createSample(file: File, buf: AudioBuffer): Sample {
  return {
    name: (file.name.replace(/\.[a-zA-Z0-9]{1,8}$/, '').trim() || 'My recording').slice(0, 40),
    duration: buf.duration,
    size: file.size,
    peaks: peaksOf(buf),
    start: 0,
    end: buf.duration,
    fade: Math.min(0.15, Math.round(buf.duration * 100) / 1000),
    reverse: false,
  }
}
export const newFileId = () => ('file-' + uid()) as ClipAudio['id']
export function loopBuffer(ctx: BaseAudioContext, input: AudioBuffer, clip: Sample) {
  const rate = input.sampleRate
  const from = clamp(Math.round(clip.start * rate), 0, input.length - 2)
  const to = clamp(Math.round(clip.end * rate), from + 2, input.length)
  const count = to - from
  const fade = clamp(Math.round(clip.fade * rate), 0, Math.floor(count / 2))
  if (!clip.reverse && !from && to === input.length && !fade && input.numberOfChannels <= 2) return input
  const output = ctx.createBuffer(Math.min(input.numberOfChannels, 2), count - fade, rate)
  for (let c = 0; c < output.numberOfChannels; c++) {
    const source = input.getChannelData(c)
    const data = output.getChannelData(c)
    const read = (index: number) => (clip.reverse ? source[to - 1 - index] : source[from + index])
    for (let i = 0; i < data.length; i++) data[i] = read(fade + i)
    const offset = data.length - fade
    for (let i = 0; i < fade; i++) {
      const angle = (i / (fade - 1 || 1)) * Math.PI * 0.5
      data[offset + i] = data[offset + i] * Math.cos(angle) + read(i) * Math.sin(angle)
    }
  }
  return output
}
export function userFiles(p: Project) {
  return p.layers.filter((v): v is Layer & { sample: Sample } => !!v.sample)
}
export function clipFiles(p: Project) {
  const assets = new Map<string, ClipAudio>()
  for (const track of p.tracks ?? []) {
    for (const clip of track.clips ?? []) if (clip.audio) assets.set(clip.audio.id, clip.audio)
  }
  return [...assets.values()]
}
export function projectAudio(p: Project) {
  return [...userFiles(p), ...clipFiles(p).map(sample => ({ id: sample.id, sample }))]
}
export function validateSize(p: Project, adding = 0, isClip = false) {
  if (isClip && adding > MAX_SAMPLE_BYTES)
    throw new Error('Choose a shorter audio loop. One clip can hold up to 24 MB.')
  const items = userFiles(p)
  if (items.length + (adding && !isClip ? 1 : 0) > MAX_FILES)
    throw new Error('Up to six imported layers fit in a project.')
  if (projectAudio(p).reduce((n, item) => n + item.sample.size, 0) + adding > MAX_SESSION_BYTES)
    throw new Error('Keep audio under 48 MB per project.')
}
function encode(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1])
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}
export async function projectBlob(p: Project) {
  const originals: Record<string, string> = Object.create(null)
  for (const layer of projectAudio(p)) {
    originals[layer.id] = await encode(await originalFile(layer.id))
  }
  return new Blob([JSON.stringify({ ...p, originals })], { type: 'application/json' })
}
export async function loadOriginals(p: Project, embedded: unknown, ctx: BaseAudioContext) {
  validateSize(p)
  for (const item of projectAudio(p)) {
    const content = (embedded as Record<string, string>)?.[item.id]
    if (typeof content !== 'string' || content.length > MAX_SAMPLE_BYTES * 1.34)
      throw new Error('A recording is missing from the project file.')
    const binary = atob(content)
    if (binary.length !== item.sample.size) throw new Error('Incomplete audio in this project.')
    const data = new Uint8Array(binary.length)
    for (let i = 0; i < data.length; i++) data[i] = binary.charCodeAt(i)
    const file = new Blob([data])
    const audio = await decodeFile(ctx, file)
    if (Math.abs(audio.duration - item.sample.duration) > 0.1)
      throw new Error('Audio duration does not match the project.')
    item.sample.peaks = peaksOf(audio)
    // Assign a new ID on import. An external file cannot refer to or overwrite
    // an existing local recording.
    const replacement = newFileId() as ClipAudio['id']
    if ('id' in item.sample) {
      for (const track of p.tracks)
        for (const c of track.clips ?? [])
          if (c.audio?.id === item.id) c.audio = { ...item.sample, id: replacement }
    } else item.id = replacement
    await storeSample(replacement, file)
  }
}
