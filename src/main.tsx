import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { studio, useStudio } from './studio.ts'
import { measureFeedbackLatency } from './audio/effects.ts'
import { shortcuts } from './shortcuts.ts'
import { Header, Navigation, Footer, Toast } from './components/Chrome.tsx'
import { Synth } from './components/Synth.tsx'
import { Soundscapes } from './components/Soundscapes.tsx'
import { Sequencer } from './components/Sequencer.tsx'
import { Mixer } from './components/Mixer.tsx'
import { Dialogs } from './components/Dialogs.tsx'
import { Session, SessionStatus } from './components/Session.tsx'
import { Pads } from './components/Pads.tsx'
import { LearnBar } from './components/Midi.tsx'
import './ui/base.css'
import './ui/instrument.css'
import './ui/views.css'
import './ui/dialogs.css'
import './ui/pads.css'
import './ui/midi.css'
import './ui/session.css'
import './ui/effects.css'
import './ui/pad-layers.css'

function App() {
  const s = useStudio()
  useEffect(shortcuts, [])
  useEffect(() => s.midi.mount(), [])
  return (
    <>
      <Header />
      <div className="workspace">
        <Navigation />
        <SessionStatus />
        {s.view === 'Session' ? (
          <Session />
        ) : s.view === 'Pads' ? (
          <Pads />
        ) : s.view === 'Soundscapes' ? (
          <Soundscapes />
        ) : s.view === 'Sequencer' ? (
          <Sequencer />
        ) : s.view === 'Mixer' ? (
          <Mixer />
        ) : (
          <Synth />
        )}
        <Footer />
      </div>
      <LearnBar />
      <Dialogs />
      <Toast />
    </>
  )
}
void measureFeedbackLatency()
const openDirectView = () => {
  const route = location.hash.toLowerCase()
  if ((route === '#pad-sounds' || route === '#layers') && !studio.launcher.busy) {
    if (studio.dialog) studio.show(null)
    studio.switchTo('Synth')
    if (studio.track.kind === 'drums') {
      const synth = studio.p.tracks.find(t => t.kind === 'synth')
      if (synth) studio.select(synth.id)
    }
    studio.showLayers(route === '#layers' && !studio.track.patch.layer)
    if (route === '#pad-sounds') studio.show('presets', 'Pad')
  }
  if (route === '#session') studio.switchTo('Session')
  if (route === '#mixer' || route === '#effects') {
    studio.switchTo('Mixer')
    studio.inspectFx(route === '#effects' ? studio.selected : undefined)
  }
}
openDirectView()
window.addEventListener('hashchange', openDirectView)
createRoot(document.getElementById('root')!).render(<App />)
