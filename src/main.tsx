import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { useStudio } from './studio.ts'
import { shortcuts } from './shortcuts.ts'
import { Header, Navigation, Footer, Toast } from './components/Chrome.tsx'
import { Synth } from './components/Synth.tsx'
import { Soundscapes } from './components/Soundscapes.tsx'
import { Sequencer } from './components/Sequencer.tsx'
import { Mixer } from './components/Mixer.tsx'
import { Dialogs } from './components/Dialogs.tsx'
import { Pads } from './components/Pads.tsx'
import { LearnBar } from './components/Midi.tsx'
import './ui/base.css'
import './ui/instrument.css'
import './ui/views.css'
import './ui/dialogs.css'
import './ui/pads.css'
import './ui/midi.css'

function App() {
  const s = useStudio()
  useEffect(shortcuts, [])
  useEffect(() => s.midi.mount(), [])
  return (
    <>
      <Header />
      <div className="workspace">
        <Navigation />
        {s.view === 'Pads' ? (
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
createRoot(document.getElementById('root')!).render(<App />)
