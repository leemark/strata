import { NOTES_BY_KEY, DRUM_KEYS, DRUMS, clamp } from './model.ts'
import { studio as s } from './studio.ts'

export function shortcuts() {
  const e = s.engine
  const down = new Set<string>()
  function onKeyDown(ev: KeyboardEvent) {
    if (ev.defaultPrevented || ev.isComposing || ev.altKey) return
    const target = ev.target as HTMLElement
    if (s.dialog && s.dialog !== 'visual') return
    if (target?.matches('input:not([type="range"]),textarea,select,[contenteditable="true"]')) return
    if (ev.ctrlKey || ev.metaKey) {
      if (ev.code === 'KeyZ') {
        ev.preventDefault()
        if (ev.shiftKey) s.redo()
        else s.undo()
      }
      if (ev.code === 'KeyY') {
        ev.preventDefault()
        s.redo()
      }
      if (ev.code === 'KeyS') {
        ev.preventDefault()
        s.save(true)
      }
      if (ev.code === 'KeyE') {
        ev.preventDefault()
        s.show('export')
      }
      return
    }
    if (ev.repeat) return
    if (ev.code === 'KeyF' && ev.shiftKey && !s.dialog) {
      ev.preventDefault()
      if (s.view !== 'Mixer' && s.view !== 'Session') s.switchTo('Mixer')
      s.inspectFx(s.fxChannel ? undefined : s.selected)
    } else if (ev.code === 'KeyV' && !s.dialog) {
      ev.preventDefault()
      s.switchTo('Session')
    } else if (ev.code === 'KeyM' && !s.dialog) {
      ev.preventDefault()
      if (ev.shiftKey) {
        if (s.midi.learning) s.midi.endLearn()
        else s.midi.beginLearn()
      } else s.show('midi')
    } else if (ev.code === 'Space') {
      if (target?.matches('button:focus-visible') && document.documentElement.dataset.keyboard === '1')
        return
      ev.preventDefault()
      s.launcher.toggle()
    } else if (ev.key === '?') {
      ev.preventDefault()
      s.show('shortcuts')
    } else if (ev.key === 'Escape' && !s.dialog) {
      if (ev.shiftKey) s.midi.panic()
      else if (s.midi.learning) s.midi.endLearn()
      else {
        e.releaseAll()
        e.stop()
      }
    } else if (ev.code === 'KeyR') {
      ev.preventDefault()
      s.launcher.toggleRecord()
    } else if (ev.code === 'KeyZ' || ev.code === 'KeyX') {
      s.pref({ octave: clamp(s.prefs.octave + (ev.code === 'KeyX' ? 1 : -1), -2, 2) })
    } else if (s.prefs.computer) {
      const drums = s.track.kind === 'drums'
      const pitch = drums
        ? DRUMS[DRUM_KEYS.indexOf(ev.code)]?.pitch
        : NOTES_BY_KEY[ev.code] !== undefined
          ? 60 + s.prefs.octave * 12 + NOTES_BY_KEY[ev.code]
          : undefined
      if (pitch !== undefined && !down.has(ev.code)) {
        ev.preventDefault()
        down.add(ev.code)
        e.noteOn(ev.code, s.selected, s.play.inputPitch(s.track, pitch))
      }
    }
  }
  function keyUp(ev: KeyboardEvent) {
    if (down.has(ev.code)) {
      e.noteOff(ev.code)
      down.delete(ev.code)
    }
  }
  function blur() {
    for (const code of down) e.noteOff(code, true)
    down.clear()
    if (s.dirty) s.save()
  }
  function leave() {
    if (s.launcher.busy) e.stop()
    blur()
  }
  function tab(ev: KeyboardEvent) {
    if (ev.key === 'Tab') document.documentElement.dataset.keyboard = '1'
  }
  function pointer() {
    document.documentElement.dataset.keyboard = '0'
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', blur)
  window.addEventListener('pagehide', leave)
  window.addEventListener('keydown', tab, true)
  window.addEventListener('pointerdown', pointer, true)
  return () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', keyUp)
    window.removeEventListener('blur', blur)
    window.removeEventListener('pagehide', leave)
    window.removeEventListener('keydown', tab, true)
    window.removeEventListener('pointerdown', pointer, true)
  }
}
