import { MAX_NOTES, SCENE_COUNT, uid, modulo } from '../model.ts'
import type { Clip, Project, Track, Note } from '../model.ts'

export const sceneRows = Array.from({ length: SCENE_COUNT }, (_, row) => row)
export const sceneName = (p: Project, row: number) => p.sceneNames?.[row] || 'Scene ' + (row + 1)
export const clipAt = (t: Track, row: number) => t.clips?.find(c => c.scene === row)
export const hasScene = (p: Project, row: number) => p.tracks.some(t => clipAt(t, row))
export const loopTitle = (bars: number) => bars + (bars === 1 ? ' bar' : ' bars')
export const defaultClipName = (track: Track, row: number) => track.name.slice(0, 28) + ' ' + (row + 1)
export const copyNotes = (notes: Note[]) => notes.map(n => ({ ...n, id: uid() }))
export function cloneClip(c: Clip, row = c.scene): Clip {
  return { ...c, id: uid(), scene: row, notes: copyNotes(c.notes) }
}
export function putClip(track: Track, clip: Clip) {
  track.clips = [...(track.clips ?? []).filter(c => c.scene !== clip.scene), clip]
}
export function slicePattern(
  t: Track,
  scene: number,
  bars: number,
  from = 0,
  name = defaultClipName(t, scene)
) {
  const end = (from + bars) * 16
  const notes = t.notes
    .filter(n => n.start >= from * 16 && n.start < end)
    .map(n => ({
      ...n,
      id: uid(),
      start: n.start - from * 16,
      length: Math.min(n.length, end - n.start),
    }))
  return { id: uid(), scene, bars, name, notes }
}

// Only initialize a pre-Session project once. Keep its piano roll untouched.
export function initializeClips(p: Project) {
  if (p.sceneNames) return
  p.sceneNames = sceneRows.map(row => sceneName(p, row))
  if (p.tracks.some(t => t.clips?.length)) return
  const demo =
    p.name === 'First Light' &&
    p.bars === 4 &&
    p.tracks.length === 4 &&
    p.tracks.every((t, i) => t.notes.length === [16, 22, 8, 36][i])
  if (demo) {
    const names = ['First Light', 'Suspended', 'Low Tide', 'Afterglow']
    p.sceneNames.splice(0, names.length, ...names)
    const rows = [
      ['Daybreak', 'Ripples', 'Undertone', 'Pulse'],
      ['Still air', 'Glints', '', ''],
      ['', '', 'Deep water', 'Half light'],
      ['Horizon', 'Reflections', 'Return', ''],
    ]
    rows.forEach((row, scene) =>
      row.forEach((name, i) => {
        if (!name) return
        const clip = slicePattern(p.tracks[i], scene, [4, 2, 2, 2][scene], [0, 0, 2, 2][scene], name)
        if (clip.notes.length) putClip(p.tracks[i], clip)
      })
    )
  } else {
    for (const track of p.tracks) if (track.notes.length) putClip(track, slicePattern(track, 0, p.bars))
  }
}

export function nextEmpty(t: Track, start = 0) {
  return sceneRows.map(i => modulo(i + start, SCENE_COUNT)).find(row => !clipAt(t, row))
}
export function repeatNotes(clip: Clip, bars: number, offset = 0) {
  const events: Note[] = []
  const total = bars * 16,
    steps = clip.bars * 16
  for (let start = modulo(offset, steps) - steps; start < total; start += steps) {
    for (const n of clip.notes) {
      const at = start + n.start
      const end = Math.min(total, at + n.length)
      if (end <= 0 || at >= total) continue
      if (events.length >= MAX_NOTES) throw new Error('Too many notes. Choose a shorter section.')
      events.push({ ...n, id: uid(), start: Math.max(0, at), length: end - Math.max(0, at) })
    }
  }
  return events
}
export type ClipSet = Map<string, { clip: Clip; offset: number }>
export function renderClips(p: Project, clips: ClipSet, bars: number): Project {
  return {
    ...p,
    bars,
    tracks: p.tracks.map(t => {
      const c = clips.get(t.id)
      return { ...t, notes: c ? repeatNotes(c.clip, bars, c.offset) : [] }
    }),
  }
}
